import { UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AvatarGroup } from "../Avatar.ts"
import { buttonStyle } from "../Button.ts"
import { DatePicker } from "../DatePicker.ts"
import { addDays, epochDay, IsoDate, isoInstant, wallTime, weekdayOf, zonedInstant } from "../dates/DateMath.ts"
import { DateTimePicker } from "../DateTimePicker.ts"
import { Dialog } from "../Dialog.ts"
import { FormField, Input, Select, Textarea } from "../FormControls.ts"
import { Switch } from "../Switch.ts"
import { sx } from "../Sx.ts"
import { TagInput } from "../TagInput.ts"
import { choice, color, corner, density, elevation, font, motion, space, stroke, weight } from "../tokens.stylex.ts"
import { describeRecurrence, EventColor, eventAnchor, eventColors, Guest, millis, type Occurrence, Recurrence, ScheduleEvent, Weekday } from "./Events.ts"
import { iconStroke } from "../IconStroke.ts"
import { anchoredTo, followAnchor, withAttr } from "../Anchor.ts"
import { given, labels, localeOf, localeSource, timeZoneOf } from "../Locale.ts"
import { eventDetailsLabels } from "../locale/en/eventDetails.ts"

const { t } = labels(eventDetailsLabels)

// An event's details beside it, and the form that writes one. EventPopover opens next to the event
// a TimeGrid marks as `selected` (on a phone, from the bottom): the title, when it is in the reader's
// zone, how it repeats, where, the video link, who's coming and the notes, with Edit, Delete and
// Close. EventEditor is the whole event in a dialog: title, all day or times with their zone, a
// repeat (daily, weekly on chosen days, monthly, with an end), guests, place, video link, color and
// notes. It keeps a draft and hands the finished event back with `RequestedSave`; the app writes it.

// ── The popover ──────────────────────────────────────────────────────────────────────────────────

const PHONE = "@media (max-width: 599px)"

const below = stylex.positionTry({ top: "anchor(bottom)", bottom: "auto", left: "anchor(left)", right: "auto", marginTop: space.xs, marginLeft: 0 })

// the corner it really grows from once placed, flipped or not (Anchor.ts marks it)
const placed = {
	":is([data-origin=top-left])": "top left",
	":is([data-origin=top-right])": "top right",
	":is([data-origin=bottom-left])": "bottom left",
	":is([data-origin=bottom-right])": "bottom right",
} as const

const pop = stylex.create({
	popover: {
		boxSizing: "border-box",
		margin: 0,
		inset: "auto",
		top: { default: "anchor(top)", [PHONE]: "auto" },
		insetInlineStart: { default: "anchor(self-end)", [PHONE]: 0 },
		bottom: { default: "auto", [PHONE]: 0 },
		insetInlineEnd: { default: "auto", [PHONE]: 0 },
		marginInlineStart: { default: space.sm, [PHONE]: 0 },
		inlineSize: { default: "min(92vw, 340px)", [PHONE]: "100%" },
		maxBlockSize: { default: "min(80dvh, 560px)", [PHONE]: "80dvh" },
		overflowY: "auto",
		overscrollBehavior: "contain",
		padding: 0,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: { default: corner.popover, [PHONE]: `calc(${corner.modal} + 4px) calc(${corner.modal} + 4px) 0 0` },
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		positionTryFallbacks: `flip-inline, ${below}`,
		outline: "none",
		transformOrigin: { default: "top left", ...placed },
		opacity: { default: 0, ":popover-open": { default: 1, "@starting-style": 0 } },
		transform: {
			default: `scale(${motion.pop})`,
			":popover-open": { default: "none", "@starting-style": { default: `scale(${motion.pop})`, [PHONE]: "translateY(24px)" } },
		},
		transitionProperty: "opacity, transform, display, overlay",
		transitionDuration: { default: motion.exit, ":popover-open": motion.enter },
		transitionTimingFunction: motion.easeOut,
		transitionBehavior: "allow-discrete",
	},
	head: { display: "flex", alignItems: "start", gap: space.md, paddingBlock: space.lg, paddingInline: space.lg, paddingBlockEnd: space.sm },
	swatch: { flexShrink: 0, inlineSize: 12, blockSize: 12, marginBlockStart: 5, borderRadius: corner.tag },
	title: { flexGrow: 1, minWidth: 0, margin: 0, fontSize: font.lg, lineHeight: 1.3, fontWeight: weight.semibold, letterSpacing: "-0.01em", overflowWrap: "anywhere" },
	close: { flexShrink: 0, marginBlockStart: -4, marginInlineEnd: -6 },
	body: { display: "grid", gap: space.md, paddingInline: space.lg, paddingBlockEnd: space.lg },
	row: { display: "grid", gridTemplateColumns: "16px minmax(0, 1fr)", alignItems: "start", gap: space.md, fontSize: font.sm, color: color.fg, lineHeight: 1.45 },
	icon: { inlineSize: 16, blockSize: 16, marginBlockStart: 2, color: color.muted },
	muted: { color: color.muted },
	wrap: { overflowWrap: "anywhere", minWidth: 0 },
	link: { color: color.fg, textDecoration: "underline", textUnderlineOffset: 3, overflowWrap: "anywhere" },
	notes: { margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxBlockSize: 160, overflowY: "auto", overscrollBehavior: "contain" },
	guests: { display: "grid", gap: space.xs },
	actions: {
		display: "flex", flexWrap: "wrap", gap: space.sm, justifyContent: "end", paddingBlock: space.md, paddingInline: space.lg,
		borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line,
	},
	join: { marginInlineEnd: "auto" },
	locked: { fontSize: font.sm, color: color.muted, alignSelf: "center", marginInlineEnd: "auto" },
})

const swatches = stylex.create({
	gray: { backgroundColor: choice.gray },
	red: { backgroundColor: choice.red },
	orange: { backgroundColor: choice.orange },
	yellow: { backgroundColor: choice.yellow },
	green: { backgroundColor: choice.green },
	blue: { backgroundColor: choice.blue },
	indigo: { backgroundColor: choice.indigo },
	purple: { backgroundColor: choice.purple },
})

const icons = {
	clock: "M8 4.5V8l2.5 1.5M14.5 8a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z",
	repeat: "M2.5 7V6a2.5 2.5 0 0 1 2.5-2.5h8m-2-2 2 2-2 2M13.5 9v1a2.5 2.5 0 0 1-2.5 2.5H3m2 2-2-2 2-2",
	place: "M8 14s4.5-4 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 10 8 14 8 14Zm0-6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
	video: "M1.5 4.5h9v7h-9zm9 2.5 4-2.5v7l-4-2.5",
	people: "M11 13.5v-1a3 3 0 0 0-3-3H4a3 3 0 0 0-3 3v1M6 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm9 6.5v-1a3 3 0 0 0-2-2.8M10.5 2.1a2.5 2.5 0 0 1 0 4.8",
	notes: "M3 2.5h10v11H3zM5.5 5.5h5m-5 2.5h5m-5 2.5h3",
	close: "M4 4l8 8M12 4l-8 8",
} as const

const Icon = <M>(h: Html.H<M>, name: keyof typeof icons) =>
	h.svg.attrs({ viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.4", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w140, pop.icon) })
		.children(h.path.attrs({ d: icons[name] }))

const isUrl = (text: string) => /^https?:\/\/\S+$/u.test(text.trim())

/** "Tuesday, December 8 · 10:00 – 11:30 AM", or the days of an all-day event, in `timeZone`. */
export const formatWhen = (o: { readonly start: string; readonly end: string; readonly allDay?: boolean | undefined }, timeZone: string, locale?: string, hour12?: boolean): string => {
	const day = (date: string) => new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(epochDay(date) * 86_400_000)
	if (o.allDay === true) {
		return o.start === o.end
			? `${day(o.start)} · all day`
			: new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).formatRange(epochDay(o.start) * 86_400_000, epochDay(o.end) * 86_400_000)
	}
	const a = millis(o.start)
	const b = Math.max(a, millis(o.end))
	const hours = { hour: "numeric", minute: "2-digit", timeZone, ...(hour12 === undefined ? {} : { hour12 }) } as const
	const startDay = wallTime(a, timeZone).date
	const endDay = wallTime(Math.max(a, b - 1), timeZone).date
	if (startDay === endDay) return `${day(startDay)} · ${new Intl.DateTimeFormat(locale, hours).formatRange(a, b)}`
	const f = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric", ...hours })
	return `${f.format(a)} – ${f.format(b)}`
}

export interface EventPopoverOptions<M, X extends View.Input<M, unknown>> {
	/** whether it shows; the caller keeps it */
	readonly open: boolean
	/** the occurrence shown: the popover sits beside its block on the TimeGrid */
	readonly occurrence: Occurrence
	/** the event it belongs to, for its repeat, guests and notes */
	readonly event: ScheduleEvent
	/** the zone times read in: the reader's */
	readonly timeZone: string
	readonly locale?: string
	readonly hour12?: boolean
	/** Escape, a press outside, or the close button */
	readonly onClose: M
	readonly onEdit?: M
	readonly onDelete?: M
	/** more actions before Edit: "Duplicate", "Copy link" */
	readonly extra?: X
}

/** An event's details, opened beside its block (on a phone, from the bottom). */
export const EventPopover = <M, X extends View.Input<M, unknown> = []>(h: Html.H<M>, options: EventPopoverOptions<M, X>) => {
	const { occurrence: o, event } = options
	const titleId = `event-popover-title-${o.id.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}`
	const guests = event.guests ?? []
	const going = guests.filter((g) => g.response === "accepted").length
	const maybe = guests.filter((g) => g.response === "tentative").length
	const declined = guests.filter((g) => g.response === "declined").length
	const waiting = guests.length - going - maybe - declined
	const plural = new Intl.PluralRules(localeOf(h, options.locale))
	const answered = [going > 0 && `${going} yes`, maybe > 0 && `${maybe} maybe`, declined > 0 && `${declined} no`, waiting > 0 && `${waiting} awaiting`].filter((x) => x !== false).join(", ")
	const locked = event.locked
	return h.div
		.key(`event-popover-${o.id}`)
		.attrs({ role: "dialog", "aria-labelledby": titleId, tabindex: "-1", autofocus: "", ...sx(pop.popover, anchoredTo(eventAnchor)) })
		.popover("auto", options.open)
		.on("toggle", ({ open }) => (open ? undefined : options.onClose))
		.onMount(followAnchor(`${withAttr("data-tg-occurrence", o.id)}:not([aria-hidden])`, { side: "right", align: "start", sideOffset: 8, collisionPadding: 8 }))
		.children(
			h.div.attrs(sx(pop.head)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(pop.swatch, swatches[o.color ?? "blue"]) }),
				h.h2.attrs({ id: titleId, ...sx(pop.title) }).children(o.title === "" ? t(h, "eventDetails.untitledEvent") : o.title),
				h.button.attrs({ type: "button", "aria-label": t(h, "eventDetails.close"), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true, style: pop.close })) })
					.on("click", options.onClose)
					.children(Icon(h, "close")),
			),
			h.div.attrs(sx(pop.body)).children(
				h.div.attrs(sx(pop.row)).children(Icon(h, "clock"), h.span.children(formatWhen(o, timeZoneOf(h, options.timeZone), localeOf(h, options.locale), options.hour12))),
				event.repeat !== undefined && h.div.attrs(sx(pop.row)).children(Icon(h, "repeat"), h.span.children(describeRecurrence(event.repeat, wallTime(millis(event.start), event.timeZone).date, localeOf(h, options.locale)))),
				o.location !== undefined && o.location !== "" && h.div.attrs(sx(pop.row)).children(
					Icon(h, "place"),
					isUrl(o.location) ? h.a.attrs({ href: o.location, target: "_blank", rel: "noreferrer", ...sx(pop.link) }).children(o.location) : h.span.attrs(sx(pop.wrap)).children(o.location),
				),
				o.video !== undefined && o.video !== "" && h.div.attrs(sx(pop.row)).children(
					Icon(h, "video"),
					h.a.attrs({ href: o.video, target: "_blank", rel: "noreferrer", ...sx(pop.link) }).children(o.video.replace(/^https?:\/\//u, "")),
				),
				guests.length > 0 && h.div.attrs(sx(pop.row)).children(
					Icon(h, "people"),
					h.div.attrs(sx(pop.guests)).children(
						h.span.children(`${guests.length} ${(plural.select(guests.length) === "one" ? t(h, "eventDetails.guest") : t(h, "eventDetails.guests"))}`, answered === "" ? "" : h.span.attrs(sx(pop.muted)).children(` · ${answered}`)),
						AvatarGroup(h, { key: `guests-${o.id}`, props: { label: t(h, "eventDetails.guests2"), people: guests.map((g) => ({ id: g.id, name: g.name })), max: 6, size: "sm" } }),
					),
				),
				event.description !== undefined && event.description !== "" && h.div.attrs(sx(pop.row)).children(Icon(h, "notes"), h.p.attrs(sx(pop.notes)).children(event.description)),
			),
			(options.onEdit !== undefined || options.onDelete !== undefined || options.extra !== undefined || o.video !== undefined) && h.div.attrs(sx(pop.actions)).children(
				o.video !== undefined && o.video !== "" && h.a.attrs({ href: o.video, target: "_blank", rel: "noreferrer", ...sx(...buttonStyle({ size: "sm", tone: "primary", style: pop.join })) }).children(t(h, "eventDetails.joinCall")),
				locked !== undefined && h.span.attrs(sx(pop.locked)).children(locked),
				options.extra,
				locked === undefined && options.onDelete !== undefined && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", tone: "danger" })) }).on("click", options.onDelete).children(t(h, "eventDetails.delete")),
				locked === undefined && options.onEdit !== undefined && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) }).on("click", options.onEdit).children(t(h, "eventDetails.edit")),
			),
		)
}

// ── The editor ───────────────────────────────────────────────────────────────────────────────────

export const RepeatChoice = /* @__PURE__ */ Schema.Literals(["none", "daily", "weekdays", "weekly", "monthly", "custom"])
export type RepeatChoice = typeof RepeatChoice.Type

const EndsChoice = /* @__PURE__ */ Schema.Literals(["never", "on", "after"])

export const EventDraft = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	allDay: Schema.Boolean,
	/** wall times in `timeZone`, YYYY-MM-DDTHH:mm; all-day uses the dates */
	start: Schema.String,
	end: Schema.String,
	timeZone: Schema.String,
	repeat: RepeatChoice,
	interval: Schema.Int,
	byDay: Schema.Array(Weekday),
	freq: Schema.Literals(["daily", "weekly", "monthly"]),
	ends: EndsChoice,
	until: Schema.NullOr(IsoDate),
	count: Schema.Int,
	guests: Schema.Array(Schema.String),
	location: Schema.String,
	video: Schema.String,
	color: EventColor,
	description: Schema.String,
})
export type EventDraft = typeof EventDraft.Type

const wall = (iso: string, zone: string) => {
	const w = wallTime(millis(iso), zone)
	return `${w.date}T${w.time}`
}

/** A draft from an event, its times as clocks in its zone. */
export const draftOf = (event: ScheduleEvent): EventDraft => {
	const allDay = event.allDay === true
	const start = allDay ? `${event.start}T09:00` : wall(event.start, event.timeZone)
	const end = allDay ? `${event.end}T10:00` : wall(event.end, event.timeZone)
	const day = start.slice(0, 10)
	const r = event.repeat
	const weekdays = r?.freq === "weekly" && (r.byDay ?? []).slice().sort().join(",") === "1,2,3,4,5" && (r.interval ?? 1) === 1
	const repeat: RepeatChoice = r === undefined
		? "none"
		: r.until !== undefined || r.count !== undefined || (r.interval ?? 1) > 1
			? "custom"
			: r.freq === "daily" ? "daily" : weekdays ? "weekdays" : r.freq === "monthly" ? "monthly" : (r.byDay ?? []).length <= 1 ? "weekly" : "custom"
	return {
		title: event.title,
		allDay,
		start,
		end,
		timeZone: event.timeZone,
		repeat,
		interval: r?.interval ?? 1,
		byDay: r?.byDay ?? [weekdayOf(day)],
		freq: r?.freq ?? "weekly",
		ends: r?.until !== undefined ? "on" : r?.count !== undefined ? "after" : "never",
		until: r?.until ?? null,
		count: r?.count ?? 10,
		guests: (event.guests ?? []).flatMap((g) => (g.organizer === true ? [] : [g.email ?? g.name])),
		location: event.location ?? "",
		video: event.video ?? "",
		color: event.color ?? "blue",
		description: event.description ?? "",
	}
}

/** What's wrong with a draft, field by field; empty when it can be saved. */
export const draftProblems = (draft: EventDraft): Partial<Record<"title" | "end" | "video" | "until", string>> => {
	const problems: Partial<Record<"title" | "end" | "video" | "until", string>> = {}
	if (draft.title.trim() === "") problems.title = "Add a title."
	if (draft.allDay ? draft.end.slice(0, 10) < draft.start.slice(0, 10) : draft.end <= draft.start) problems.end = "End after the start."
	if (draft.video.trim() !== "" && !isUrl(draft.video)) problems.video = "Use a link that starts with https://."
	if (draft.repeat === "custom" && draft.ends === "on" && (draft.until === null || draft.until < draft.start.slice(0, 10))) problems.until = "Pick a last day after the first."
	return problems
}

/** The repeat a draft asks for. */
export const recurrenceOf = (draft: EventDraft): Recurrence | undefined => {
	const day = draft.start.slice(0, 10)
	switch (draft.repeat) {
		case "none": return undefined
		case "daily": return { freq: "daily" }
		case "weekdays": return { freq: "weekly", byDay: [1, 2, 3, 4, 5] }
		case "weekly": return { freq: "weekly", byDay: [weekdayOf(day)] }
		case "monthly": return { freq: "monthly" }
		case "custom": return {
			freq: draft.freq,
			...(draft.interval > 1 ? { interval: draft.interval } : {}),
			...(draft.freq === "weekly" ? { byDay: draft.byDay.length === 0 ? [weekdayOf(day)] : draft.byDay } : {}),
			...(draft.ends === "on" && draft.until !== null ? { until: draft.until } : {}),
			...(draft.ends === "after" ? { count: Math.max(1, draft.count) } : {}),
		}
	}
}

/** The event a draft makes, keeping what the draft doesn't touch (its id, calendar, guests' answers). */
export const eventFromDraft = (draft: EventDraft, base: ScheduleEvent, people: ReadonlyArray<Guest>): ScheduleEvent => {
	const zone = draft.timeZone
	const instant = (value: string) => isoInstant(zonedInstant(value.slice(0, 10), value.slice(11, 16), zone).epochMillis)
	const known = new Map([...(base.guests ?? []), ...people].map((g) => [g.email ?? g.name, g]))
	const repeat = recurrenceOf(draft)
	const { repeat: _r, location: _l, video: _v, description: _d, guests: _g, allDay: _a, ...rest } = base
	const organizer = (base.guests ?? []).filter((g) => g.organizer === true)
	const guests: ReadonlyArray<Guest> = [...organizer, ...draft.guests.map((email) => known.get(email) ?? { id: email, name: email.split("@")[0] ?? email, email, response: "pending" as const })]
	return {
		...rest,
		title: draft.title.trim(),
		start: draft.allDay ? draft.start.slice(0, 10) : instant(draft.start),
		end: draft.allDay ? draft.end.slice(0, 10) : instant(draft.end),
		timeZone: zone,
		color: draft.color,
		...(draft.allDay ? { allDay: true } : {}),
		...(repeat === undefined ? {} : { repeat }),
		...(draft.location.trim() === "" ? {} : { location: draft.location.trim() }),
		...(draft.video.trim() === "" ? {} : { video: draft.video.trim() }),
		...(draft.description.trim() === "" ? {} : { description: draft.description }),
		...(guests.length === 0 ? {} : { guests }),
	}
}

const EventEditorModel = /* @__PURE__ */ Schema.Struct({ draft: EventDraft, tried: Schema.Boolean })

const EventEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ChangedTitle: { value: Schema.String },
	ToggledAllDay: { checked: Schema.Boolean },
	PickedStart: { value: Schema.NullOr(Schema.String), timeZone: Schema.String },
	PickedEnd: { value: Schema.NullOr(Schema.String) },
	PickedStartDay: { value: Schema.NullOr(Schema.String) },
	PickedEndDay: { value: Schema.NullOr(Schema.String) },
	PickedRepeat: { value: Schema.String },
	PickedFrequency: { value: Schema.String },
	ChangedInterval: { value: Schema.String },
	ToggledWeekday: { day: Schema.Number },
	PickedEnds: { value: Schema.String },
	PickedUntil: { value: Schema.NullOr(Schema.String) },
	ChangedCount: { value: Schema.String },
	RequestedGuests: { tags: Schema.Array(Schema.String) },
	ChangedLocation: { value: Schema.String },
	ChangedVideo: { value: Schema.String },
	ClickedAddVideo: {},
	PickedColor: { value: EventColor },
	ChangedDescription: { value: Schema.String },
	SubmittedForm: {},
	RequestedCloseDialog: {},
	ClickedDelete: {},
})

export const EventEditorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the finished event: write it, then stop rendering the editor */
	RequestedSave: { event: ScheduleEvent },
	RequestedClose: {},
	RequestedDelete: { event: Schema.String },
})

export const EventEditorProps = /* @__PURE__ */ Schema.Struct({
	/** the event as it starts; a new one has the times that were dragged or picked */
	initial: ScheduleEvent,
	/** a new event says Add; an existing one Save, and can be deleted */
	isNew: Schema.Boolean,
	/** whether the dialog shows */
	open: Schema.Boolean,
	/** the app's current instant (ISO) */
	now: Schema.String,
	/** people to offer as guests */
	people: Schema.optional(Schema.Array(Guest)),
	/** a link a new video call gets, such as your meeting service's; a placeholder when left out */
	videoLink: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
	/** the app's message when saving failed */
	error: Schema.optional(Schema.NullOr(Schema.String)),
})

const ed = stylex.create({
	form: { display: "grid", gap: space.lg, paddingInline: space.xxl, paddingBlockStart: space.md, paddingBlockEnd: space.lg, maxBlockSize: "min(70dvh, 640px)", overflowY: "auto", overscrollBehavior: "contain" },
	titleInput: { fontSize: font.lg, fontWeight: weight.semibold, blockSize: `calc(${density.control} + 8px)` },
	when: { display: "grid", gap: space.md },
	pair: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (max-width: 420px)": "minmax(0, 1fr)" }, gap: space.md },
	frame: { containerType: "inline-size" },
	custom: { display: "grid", gap: space.md, padding: space.md, borderRadius: corner.control, backgroundColor: color.raised },
	inline: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, fontSize: font.sm },
	small: { inlineSize: 72 },
	days: { display: "flex", flexWrap: "wrap", gap: space.xs },
	day: {
		display: "inline-grid", placeItems: "center", inlineSize: { default: 32, "@media (pointer: coarse)": density.control }, blockSize: { default: 32, "@media (pointer: coarse)": density.control },
		borderRadius: corner.pill, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, color: color.fg,
		fontFamily: "inherit", fontSize: font.xs, fontWeight: weight.semibold, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 1,
	},
	dayOn: { backgroundColor: color.fg, color: color.panel, borderColor: color.fg },
	colors: { display: "flex", flexWrap: "wrap", gap: space.sm },
	color: {
		inlineSize: { default: 24, "@media (pointer: coarse)": 36 }, blockSize: { default: 24, "@media (pointer: coarse)": 36 }, borderRadius: corner.pill, borderWidth: 2, borderStyle: "solid",
		position: "relative", borderColor: "transparent", padding: 0, cursor: "pointer", boxShadow: `inset 0 0 0 2px ${color.panel}`,
		outline: { default: "none", ":has(input:focus-visible)": `2px solid ${color.focusRing}` }, outlineOffset: 2,
	},
	colorInput: { position: "absolute", inset: 0, margin: 0, opacity: 0, cursor: "pointer" },
	colorOn: { borderColor: color.fg },
	videoRow: { display: "flex", gap: space.sm, alignItems: "center" },
	grow: { flexGrow: 1, minWidth: 0 },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	deleteButton: { marginInlineEnd: "auto" },
})

const weekdayLetters = (locale?: string) =>
	[0, 1, 2, 3, 4, 5, 6].map((d) => ({ day: d, short: new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" }).format(Date.UTC(2026, 10, 1 + d)), long: new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2026, 10, 1 + d)) }))

const shiftWall = (value: string, minutes: number) => {
	const ms = Date.parse(`${value}:00Z`) + minutes * 60_000
	return new Date(ms).toISOString().slice(0, 16)
}

/** The whole event in a dialog: its title, times, repeat, guests, place, link, color and notes. */
export const EventEditor = /* @__PURE__ */ Html.component({
	name: "EventEditor",
	props: EventEditorProps,
	model: EventEditorModel,
	message: EventEditorMessage,
	events: EventEditorEvents,
	reads: { locale: localeSource },
}).make({
	init: ($) => ({ draft: draftOf($.props.initial), tried: false }),
	update: ($, message) => {
		const d = $.model.draft
		const set = (patch: Partial<EventDraft>) => $.evolve({ draft: { ...d, ...patch } })
		const length = Math.max(15, Math.round((Date.parse(`${d.end}:00Z`) - Date.parse(`${d.start}:00Z`)) / 60_000))
		return EventEditorMessage.match(message, {
			ChangedTitle: ({ value }) => set({ title: value }),
			ToggledAllDay: ({ checked }) => set({ allDay: checked }),
			// a new start keeps the length, as a person moving a meeting expects
			PickedStart: ({ value, timeZone }) => (value === null ? $.model : set({ start: value, end: shiftWall(value, length), timeZone })),
			PickedEnd: ({ value }) => (value === null ? $.model : set({ end: value })),
			PickedStartDay: ({ value }) => {
				if (value === null) return $.model
				const days = epochDay(d.end.slice(0, 10)) - epochDay(d.start.slice(0, 10))
				return set({ start: `${value}${d.start.slice(10)}`, end: `${addDays(value, Math.max(0, days))}${d.end.slice(10)}` })
			},
			PickedEndDay: ({ value }) => (value === null ? $.model : set({ end: `${value}${d.end.slice(10)}` })),
			PickedRepeat: ({ value }) => (Schema.is(RepeatChoice)(value) ? set({ repeat: value }) : $.model),
			PickedFrequency: ({ value }) => (value === "daily" || value === "weekly" || value === "monthly" ? set({ freq: value }) : $.model),
			ChangedInterval: ({ value }) => set({ interval: Math.max(1, Math.min(99, Math.trunc(Number(value) || 1))) }),
			ToggledWeekday: ({ day }) => set({ byDay: d.byDay.includes(day) ? d.byDay.filter((x) => x !== day) : [...d.byDay, day].sort() }),
			PickedEnds: ({ value }) => (Schema.is(EndsChoice)(value) ? set({ ends: value, until: value === "on" && d.until === null ? addDays(d.start.slice(0, 10), 28) : d.until }) : $.model),
			PickedUntil: ({ value }) => set({ until: value }),
			ChangedCount: ({ value }) => set({ count: Math.max(1, Math.min(999, Math.trunc(Number(value) || 1))) }),
			RequestedGuests: ({ tags }) => set({ guests: tags }),
			ChangedLocation: ({ value }) => set({ location: value }),
			ChangedVideo: ({ value }) => set({ video: value }),
			ClickedAddVideo: () => set({ video: $.props.videoLink ?? `https://meet.example.com/${$.props.initial.id.replaceAll(/[^a-z0-9]/giu, "").slice(0, 12).toLowerCase() || "call"}` }),
			PickedColor: ({ value }) => set({ color: value }),
			ChangedDescription: ({ value }) => set({ description: value }),
			SubmittedForm: () => {
				const problems = draftProblems(d)
				if (Object.keys(problems).length > 0) return $.evolve({ tried: true })
				return $.evolve({ tried: true }).emit(EventEditorEvents.RequestedSave({ event: eventFromDraft(d, $.props.initial, $.props.people ?? []) }))
			},
			RequestedCloseDialog: () => $.emit(EventEditorEvents.RequestedClose()),
			ClickedDelete: () => $.emit(EventEditorEvents.RequestedDelete({ event: $.props.initial.id })),
		})
	},
	view: (h, { draft, tried }) => {
		const props = h.props
		const problems = tried ? draftProblems(draft) : {}
		const today = wallTime(millis(props.now), draft.timeZone).date
		const day = draft.start.slice(0, 10)
		const dayLong = new Intl.DateTimeFormat(localeOf(h, props.locale), { weekday: "long", timeZone: "UTC" }).format(epochDay(day) * 86_400_000)
		const dayOfMonth = Number(day.slice(8, 10))
		const id = h.id("event-editor")
		const letters = weekdayLetters(localeOf(h, props.locale))
		const repeatLabels: Record<RepeatChoice, string> = {
			none: "Doesn't repeat",
			daily: "Every day",
			weekdays: "Every weekday",
			weekly: `Every week on ${dayLong}`,
			monthly: `Every month on day ${dayOfMonth}`,
			custom: "Custom…",
		}
		const preview = recurrenceOf(draft)
		return Dialog(h, {
			key: "event-editor",
			open: props.open,
			onOpenChange: () => EventEditorMessage.RequestedCloseDialog(),
			title: props.isNew ? t(h, "eventDetails.newEvent") : t(h, "eventDetails.editEvent"),
			size: "md",
			children: [
				h.form.attrs({ novalidate: "", id: `${id}-form`, ...sx(ed.frame) })
					.on("submit", EventEditorMessage.SubmittedForm(), { preventDefault: true })
					.children(h.div.attrs(sx(ed.form)).children(
						FormField(h, { id: `${id}-name`, label: t(h, "eventDetails.title"), ...(problems.title === undefined ? {} : { error: problems.title }) }, (attrs) =>
							Input(h, { invalid: problems.title !== undefined, style: ed.titleInput }).attrs({ ...attrs, value: draft.title, placeholder: t(h, "eventDetails.designReview"), autocomplete: "off", autofocus: props.isNew ? "" : undefined })
								.on("input", ({ value }) => EventEditorMessage.ChangedTitle({ value }))),
						h.div.attrs(sx(ed.when)).children(
							Switch(h, { checked: draft.allDay, label: t(h, "eventDetails.allDay"), size: "sm", onToggle: (checked) => EventEditorMessage.ToggledAllDay({ checked }) }),
							draft.allDay
								? h.div.attrs(sx(ed.pair)).children(
									DatePicker(h, { key: "start-day", props: { label: t(h, "eventDetails.starts"), value: day, today, ...given("locale", localeOf(h, props.locale)), clearable: false, id: `${id}-start-day` }, onEmit: { RequestedChange: ({ value }) => EventEditorMessage.PickedStartDay({ value }) } }),
									DatePicker(h, { key: "end-day", props: { label: t(h, "eventDetails.ends"), value: draft.end.slice(0, 10), today, min: day, ...given("locale", localeOf(h, props.locale)), clearable: false, id: `${id}-end-day`, error: problems.end ?? null }, onEmit: { RequestedChange: ({ value }) => EventEditorMessage.PickedEndDay({ value }) } }),
								)
								: h.div.attrs(sx(ed.pair)).children(
									DateTimePicker(h, { key: "start", props: { label: t(h, "eventDetails.starts"), value: draft.start, timeZone: draft.timeZone, now: props.now, zonePicker: true, step: 15, id: `${id}-start`, ...given("locale", localeOf(h, props.locale)) }, onEmit: { RequestedChange: ({ value, timeZone }) => EventEditorMessage.PickedStart({ value, timeZone }) } }),
									DateTimePicker(h, { key: "end", props: { label: t(h, "eventDetails.ends"), value: draft.end, timeZone: draft.timeZone, now: props.now, step: 15, min: day, id: `${id}-end`, error: problems.end ?? null, localZone: draft.timeZone, ...given("locale", localeOf(h, props.locale)) }, onEmit: { RequestedChange: ({ value }) => EventEditorMessage.PickedEnd({ value }) } }),
								),
						),
						FormField(h, { id: `${id}-repeat`, label: t(h, "eventDetails.repeat"), ...(preview !== undefined && draft.repeat === "custom" ? { description: describeRecurrence(preview, day, localeOf(h, props.locale)) } : {}) }, (attrs) =>
							Select(h).attrs({ ...attrs, value: draft.repeat }).on("change", ({ value }) => EventEditorMessage.PickedRepeat({ value })).children(
								RepeatChoice.literals.map((value) => h.option.key(value).attrs({ value, selected: draft.repeat === value ? "" : undefined }).children(repeatLabels[value])),
							)),
						draft.repeat === "custom" && h.div.attrs({ role: "group", "aria-label": t(h, "eventDetails.customRepeat"), ...sx(ed.custom) }).children(
							h.div.attrs(sx(ed.inline)).children(
								h.label.attrs({ for: `${id}-interval` }).children(t(h, "eventDetails.every")),
								Input(h, { style: ed.small }).attrs({ id: `${id}-interval`, type: "number", min: "1", max: "99", inputmode: "numeric", value: String(draft.interval) }).on("input", ({ value }) => EventEditorMessage.ChangedInterval({ value })),
								Select(h).attrs({ "aria-label": t(h, "eventDetails.unit"), value: draft.freq }).on("change", ({ value }) => EventEditorMessage.PickedFrequency({ value })).children(
									(["daily", "weekly", "monthly"] as const).map((f) => h.option.key(f).attrs({ value: f, selected: draft.freq === f ? "" : undefined }).children(
										{ daily: draft.interval === 1 ? "day" : "days", weekly: draft.interval === 1 ? "week" : "weeks", monthly: draft.interval === 1 ? "month" : "months" }[f],
									)),
								),
							),
							draft.freq === "weekly" && h.div.attrs({ role: "group", "aria-label": t(h, "eventDetails.on"), ...sx(ed.days) }).children(
								// weeks read from Monday here, as the rule counts them
								[1, 2, 3, 4, 5, 6, 0].map((d) => {
									const on = draft.byDay.includes(d)
									return h.button.key(String(d)).attrs({ type: "button", "aria-pressed": on ? "true" : "false", "aria-label": letters[d]!.long, ...sx(ed.day, on && ed.dayOn) })
										.on("click", EventEditorMessage.ToggledWeekday({ day: d })).children(letters[d]!.short)
								}),
							),
							h.div.attrs(sx(ed.inline)).children(
								h.label.attrs({ for: `${id}-ends` }).children(t(h, "eventDetails.ends")),
								Select(h).attrs({ id: `${id}-ends`, value: draft.ends }).on("change", ({ value }) => EventEditorMessage.PickedEnds({ value })).children(
									h.option.attrs({ value: "never", selected: draft.ends === "never" ? "" : undefined }).children(t(h, "eventDetails.never")),
									h.option.attrs({ value: "on", selected: draft.ends === "on" ? "" : undefined }).children(t(h, "eventDetails.onADay")),
									h.option.attrs({ value: "after", selected: draft.ends === "after" ? "" : undefined }).children(t(h, "eventDetails.afterANumberOf")),
								),
								draft.ends === "after" && [
									Input(h, { style: ed.small }).key("count").attrs({ type: "number", min: "1", inputmode: "numeric", "aria-label": t(h, "eventDetails.times"), value: String(draft.count) }).on("input", ({ value }) => EventEditorMessage.ChangedCount({ value })),
									h.span.key("times").children(draft.count === 1 ? t(h, "eventDetails.time") : t(h, "eventDetails.times2")),
								],
							),
							draft.ends === "on" && DatePicker(h, { key: "until", props: { label: t(h, "eventDetails.lastDay"), value: draft.until, today, min: day, clearable: false, id: `${id}-until`, error: problems.until ?? null, ...given("locale", localeOf(h, props.locale)) }, onEmit: { RequestedChange: ({ value }) => EventEditorMessage.PickedUntil({ value }) } }),
						),
						TagInput(h, {
							key: "guests",
							props: { label: t(h, "eventDetails.guests2"), tags: draft.guests, kind: "email", placeholder: t(h, "eventDetails.addPeopleByEmail"), suggestions: (props.people ?? []).flatMap((p) => (p.email === undefined ? [] : [p.email])) },
							onEmit: { RequestedChange: ({ tags }) => EventEditorMessage.RequestedGuests({ tags }) },
						}),
						FormField(h, { id: `${id}-location`, label: t(h, "eventDetails.location"), optional: true }, (attrs) =>
							Input(h).attrs({ ...attrs, value: draft.location, placeholder: t(h, "eventDetails.roomOrAnAddress"), autocomplete: "off" }).on("input", ({ value }) => EventEditorMessage.ChangedLocation({ value }))),
						FormField(h, { id: `${id}-video`, label: t(h, "eventDetails.videoCall"), optional: true, ...(problems.video === undefined ? {} : { error: problems.video }) }, (attrs) =>
							h.div.attrs(sx(ed.videoRow)).children(
								Input(h, { invalid: problems.video !== undefined, style: ed.grow }).attrs({ ...attrs, type: "url", inputmode: "url", value: draft.video, placeholder: t(h, "eventDetails.https"), autocomplete: "off" }).on("input", ({ value }) => EventEditorMessage.ChangedVideo({ value })),
								draft.video === "" && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) }).on("click", EventEditorMessage.ClickedAddVideo()).children(t(h, "eventDetails.addLink")),
							)),
						FormField(h, { id: `${id}-color`, label: t(h, "eventDetails.color"), group: true }, (field) =>
							// real radios: one Tab stop, and the arrow keys move and choose
							h.div.attrs({ role: "radiogroup", "aria-labelledby": field["aria-labelledby"], ...sx(ed.colors) }).children(
								eventColors.map((c) => h.label.key(c).attrs({ title: c, ...sx(ed.color, swatches[c], draft.color === c && ed.colorOn) }).children(
									h.input.attrs({ type: "radio", name: `${id}-color`, value: c, "aria-label": c, ...sx(ed.colorInput) })
										.checked(draft.color === c)
										.on("change", EventEditorMessage.PickedColor({ value: c })),
								)),
							)),
						FormField(h, { id: `${id}-notes`, label: t(h, "eventDetails.notes"), optional: true }, (attrs) =>
							Textarea(h).attrs({ ...attrs, value: draft.description, rows: "3", placeholder: t(h, "eventDetails.agendaLinksWhatTo") }).on("input", ({ value }) => EventEditorMessage.ChangedDescription({ value }))),
						props.error !== undefined && props.error !== null && h.p.attrs({ role: "alert", ...sx(ed.error) }).children(props.error),
					)),
			],
			footer: [
				!props.isNew && h.button.key("delete").attrs({ type: "button", ...sx(...buttonStyle({ emphasis: "ghost", tone: "danger", style: ed.deleteButton })) }).on("click", EventEditorMessage.ClickedDelete()).children(t(h, "eventDetails.delete")),
				h.button.key("cancel").attrs({ type: "button", ...sx(...buttonStyle()) }).on("click", EventEditorMessage.RequestedCloseDialog()).children(t(h, "eventDetails.cancel")),
				h.button.key("save").attrs({ type: "submit", form: `${id}-form`, ...sx(...buttonStyle({ tone: "primary" })) }).children(props.isNew ? t(h, "eventDetails.addEvent") : t(h, "eventDetails.save")),
			],
		})
	},
})

