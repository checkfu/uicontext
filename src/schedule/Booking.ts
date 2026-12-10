import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { touchArea } from "../touch.stylex.ts"
import { Effect, Schema } from "effect"
import { Avatar } from "../Avatar.ts"
import { buttonStyle } from "../Button.ts"
import { addDays, addMonths, endOfMonth, epochDay, firstDayOfWeek, IsoDate, startOfMonth, startOfWeek, wallTime, zoneCity, zoneName } from "../dates/DateMath.ts"
import { Outcome } from "../domain/Outcome.ts"
import { FormField, Input, Textarea } from "../FormControls.ts"
import { direction, inlineKey } from "../Direction.ts"
import { makeRequestNonce } from "../RequestNonce.ts"
import { sx, liveRegion } from "../Sx.ts"
import { TagInput } from "../TagInput.ts"
import { localZoneOf, TimeZonePicker } from "../TimeZonePicker.ts"
import { tint } from "../tints.stylex.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, tracking, weight } from "../tokens.stylex.ts"
import { Availability, computeSlots, Slot, slotsByDay } from "./Availability.ts"
import { millis } from "./Events.ts"
import { BookingDetails, BookingHost, BookingType } from "./BookingType.ts"
import { icsFileName, toIcs } from "./Ics.ts"
import { countLabel, given, labels, localeOf, localeSource, timeZoneOf, withLocale, withNotes } from "../Locale.ts"
import { bookingLabels } from "../locale/en/booking.ts"

const { t, tParts } = labels(bookingLabels)

// BookingPage: the public page people book a time on. The host's card says who, what and how long
// (with a choice of lengths); a month shows the days that have a time left, in the visitor's zone,
// which they can change; a day lists its times, in 12- or 24-hour clocks. A time leads to a short
// form, then a confirmation with "Add to calendar" (an .ics file every calendar app opens) and links
// to reschedule or cancel. The slots come from `computeSlots`: the host's hours, minus what's busy
// with its buffers, after the minimum notice and within the booking window. The page asks with
// `RequestedBooking` and waits for the app's `outcome`; a refusal ("Someone just took that time")
// brings the visitor back to the times with the reason. With `rescheduling`, the same page moves a
// booking instead: the form becomes a reason, and the old time stays in view.
//
// BookingCancel is the page a cancel link opens: the booking, an optional reason, and a button.

export { BookingDetails, BookingHost, BookingType } from "./BookingType.ts"

export const BookingPageProps = /* @__PURE__ */ Schema.Struct({
	host: BookingHost,
	eventType: BookingType,
	availability: Availability,
	/** the host's busy times: ISO instants */
	busy: Schema.Array(Slot),
	/** the app's current instant (ISO) */
	now: Schema.String,
	/** the visitor's zone as the page opens; the browser's when left out */
	initialTimeZone: Schema.optional(Schema.String),
	/** the app's answer to the last `RequestedBooking` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** moving this booking instead of making one: its times and who booked it */
	rescheduling: Schema.optional(Schema.Struct({ start: Schema.String, end: Schema.String, name: Schema.String, email: Schema.String })),
	/** links the confirmation offers */
	manage: Schema.optional(Schema.Struct({ reschedule: Schema.String, cancel: Schema.String })),
	locale: Schema.optional(Schema.String),
})
export type BookingPageProps = typeof BookingPageProps.Type

const Step = /* @__PURE__ */ Schema.Literals(["pick", "details"])

const BookingPageModel = /* @__PURE__ */ Schema.Struct({
	step: Step,
	month: Schema.String,
	day: Schema.NullOr(IsoDate),
	/** the day the calendar's one tab stop is on */
	focusDay: Schema.NullOr(IsoDate),
	slot: Schema.NullOr(Slot),
	duration: Schema.Int,
	zone: Schema.String,
	hour12: Schema.NullOr(Schema.Boolean),
	details: BookingDetails,
	tried: Schema.Boolean,
	nonce: Schema.String,
	seq: Schema.Number,
	request: Schema.NullOr(Schema.String),
})
type BookingPageModel = typeof BookingPageModel.Type

const BookingPageMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedMonth: { month: Schema.String },
	ClickedDay: { day: IsoDate },
	PressedDayKey: { day: IsoDate, key: Schema.String },
	ClickedSlot: { start: Schema.String, end: Schema.String },
	PickedDuration: { minutes: Schema.Number },
	PickedZone: { value: Schema.String },
	ToggledClock: { hour12: Schema.Boolean },
	ChangedDetail: { field: Schema.Literals(["name", "email", "notes"]), value: Schema.String },
	RequestedGuests: { tags: Schema.Array(Schema.String) },
	SubmittedDetails: {},
	ClickedBack: {},
	ClickedAddToCalendar: {},
	ClickedPickAnother: {},
})
type BookingPageMessage = typeof BookingPageMessage.Type

export const BookingPageEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** book this time: answer through `outcome` with the same `request` */
	RequestedBooking: {
		request: Schema.String,
		start: Schema.String,
		end: Schema.String,
		duration: Schema.Int,
		timeZone: Schema.String,
		details: BookingDetails,
	},
})

/** Hands the browser a calendar file to save or open. */
const DownloadIcs = /* @__PURE__ */ Command.make("Booking.DownloadIcs", { args: { name: Schema.String, ics: Schema.String } }, ({ name, ics }) =>
	HtmlFiles.download(new File([ics], name, { type: "text/calendar" })).pipe(Effect.as(Component.noop)))

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

const detailProblems = (details: BookingDetails, rescheduling: boolean): Partial<Record<"name" | "email", string>> => {
	if (rescheduling) return {}
	const problems: Partial<Record<"name" | "email", string>> = {}
	if (details.name.trim() === "") problems.name = "Add your name."
	if (details.email.trim() === "") problems.email = "Add your email, for the invitation."
	else if (!EMAIL.test(details.email.trim())) problems.email = "Check the email address."
	return problems
}

/** The times on offer in `month` for a visitor in `zone`. */
export const monthSlots = (props: BookingPageProps, month: string, duration: number, zone: string) => {
	const today = wallTime(millis(props.now), zone).date
	const first = `${month}-01`
	const from = first < today ? today : first
	const to = endOfMonth(first)
	if (from > to) return new Map<IsoDate, ReadonlyArray<Slot>>()
	// a booking being moved frees its own time
	const busy = props.rescheduling === undefined ? props.busy : props.busy.filter((b) => !(millis(b.start) === millis(props.rescheduling!.start) && millis(b.end) === millis(props.rescheduling!.end)))
	const slots = computeSlots({ availability: props.availability, duration, busy, now: props.now, from, to, zone, ...(props.eventType.step === undefined ? {} : { step: props.eventType.step }) })
	return slotsByDay(slots, zone)
}

/** The first month, from this one, with a time on offer; this month when none in the next six. */
const firstOpenMonth = (props: BookingPageProps, duration: number, zone: string) => {
	const here = wallTime(millis(props.now), zone).date.slice(0, 7)
	for (let i = 0; i < 6; i++) {
		const month = addMonths(`${here}-01`, i).slice(0, 7)
		if (monthSlots(props, month, duration, zone).size > 0) return month
	}
	return here
}

const zoneOf = (props: BookingPageProps) => props.initialTimeZone ?? localZoneOf({})

const Day = /* @__PURE__ */ Html.ref("Booking.day", "button")
const SlotsHeading = /* @__PURE__ */ Html.ref("Booking.slots", "h3")

const NARROW = "@container booking (max-width: 759px)"
const COARSE = "@media (pointer: coarse)"
const HOVER = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	root: { containerType: "inline-size", containerName: "booking", inlineSize: "100%", color: color.fg },
	card: {
		display: "grid", gridTemplateColumns: { default: "minmax(220px, 280px) minmax(0, 1fr)", [NARROW]: "minmax(0, 1fr)" },
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: `calc(${corner.card} + 4px)`, backgroundColor: color.panel, boxShadow: elevation.card, overflow: "hidden",
	},
	host: {
		display: "grid", alignContent: "start", gap: space.md, padding: space.xxl,
		borderInlineEndWidth: { default: 1, [NARROW]: 0 }, borderInlineEndStyle: "solid", borderInlineEndColor: color.line,
		borderBlockEndWidth: { default: 0, [NARROW]: 1 }, borderBlockEndStyle: "solid", borderBlockEndColor: color.line,
	},
	hostName: { margin: 0, fontSize: font.sm, color: color.muted, fontWeight: weight.medium },
	typeTitle: { margin: 0, fontSize: font.xl, lineHeight: leading.title, fontWeight: weight.semibold, letterSpacing: tracking.title, overflowWrap: "anywhere" },
	facts: { display: "grid", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	fact: { display: "grid", gridTemplateColumns: "16px minmax(0, 1fr)", gap: space.sm, alignItems: "start", fontSize: font.sm, color: color.muted, lineHeight: leading.body },
	factStrong: { color: color.fg, fontWeight: weight.medium },
	icon: { inlineSize: 16, blockSize: 16, marginBlockStart: space.xxs, flexShrink: 0 },
	description: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted, whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxInlineSize: "65ch" },
	durations: { display: "flex", flexWrap: "wrap", gap: space.xs },
	duration: {
		minBlockSize: { default: 30, [COARSE]: density.control }, paddingInline: space.md, borderRadius: corner.pill, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		backgroundColor: { default: color.panel, [HOVER]: { default: color.panel, ":hover": color.hover } }, color: color.fg, fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium,
		fontVariantNumeric: "tabular-nums", cursor: "pointer", transform: { default: "none", ":active": `scale(${motion.press})` }, transitionProperty: "transform, background-color", transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
	},
	durationOn: { backgroundColor: { default: color.fg, [HOVER]: color.fg }, color: color.panel, borderColor: color.fg },
	was: { margin: 0, padding: space.md, borderRadius: corner.control, backgroundColor: color.raised, fontSize: font.sm, color: color.muted },
	wasTime: { textDecoration: "line-through" },
	pick: {
		display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) 220px", [NARROW]: "minmax(0, 1fr)" }, gap: space.xxl, padding: { default: space.xxl, [NARROW]: space.lg },
		alignItems: "start", minWidth: 0,
	},
	pickOne: { gridTemplateColumns: "minmax(0, 1fr)" },
	calendar: { display: "grid", gap: space.md, minWidth: 0 },
	monthHead: { display: "flex", alignItems: "center", gap: space.sm },
	monthTitle: { margin: 0, marginInlineEnd: "auto", fontSize: font.base, fontWeight: weight.semibold },
	nav: {
		display: "inline-grid", placeItems: "center", inlineSize: { default: 32, [COARSE]: density.control }, blockSize: { default: 32, [COARSE]: density.control }, borderRadius: corner.pill, borderWidth: 0,
		backgroundColor: { default: "transparent", [HOVER]: { default: "transparent", ":hover:not(:disabled)": color.hover } }, color: { default: color.fg, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "default" }, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	flip: { transform: { default: "none", ":dir(rtl)": "scaleX(-1)" } },
	grid: {
		inlineSize: { default: "100%", [COARSE]: { default: "100%", [NARROW]: "calc(100% + 18px)" } }, borderCollapse: "collapse", tableLayout: "fixed",
		// on a narrow touch screen the month reaches into the padding, so each day gets 44px
		marginInline: { default: null, [COARSE]: { default: null, [NARROW]: -9 } },
	},
	weekday: { paddingBlock: space.xs, fontSize: font.xs, fontWeight: weight.medium, color: color.muted, textAlign: "center" },
	cell: { padding: space.xxs, textAlign: "center" },
	day: {
		position: "relative", inlineSize: "100%", maxInlineSize: 48, aspectRatio: "1", marginInline: "auto", display: "grid", placeItems: "center", borderRadius: corner.pill, borderWidth: 0,
		fontFamily: "inherit", fontSize: font.sm, fontVariantNumeric: "tabular-nums", cursor: "pointer", color: color.fg,
		backgroundColor: { default: tint.infoWash, [HOVER]: { default: tint.infoWash, ":hover": tint.infoStrong } },
		fontWeight: weight.semibold, transform: { default: "none", ":active": `scale(${motion.press})` }, transitionProperty: "transform, background-color", transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		// a tap anywhere in the day's cell picks it
		"::after": { content: touchArea.content, position: "absolute", inset: -2 },
	},
	dayNone: { backgroundColor: { default: "transparent", [HOVER]: "transparent" }, color: color.faint, fontWeight: weight.regular, cursor: "default", transform: "none" },
	dayOn: { backgroundColor: { default: color.fg, [HOVER]: color.fg }, color: color.panel },
	todayDot: { position: "absolute", insetBlockEnd: "18%", inlineSize: 4, blockSize: 4, borderRadius: corner.pill, backgroundColor: "currentColor" },
	zone: { maxInlineSize: 320 },
	slots: { display: "grid", gap: space.sm, alignContent: "start", minWidth: 0 },
	slotsHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, minBlockSize: 32 },
	slotsTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, outline: "none" },
	clock: { display: "inline-flex", padding: space.xxs, borderRadius: corner.control, backgroundColor: color.raised, gap: space.xxs },
	clockButton: {
		minBlockSize: { default: `calc(${density.control} - 8px)`, [COARSE]: density.control }, paddingInline: space.sm, borderWidth: 0, borderRadius: `calc(${corner.control} - 2px)`, backgroundColor: "transparent", color: color.muted,
		fontFamily: "inherit", fontSize: font.xs, fontWeight: weight.medium, cursor: "pointer", outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	clockOn: { backgroundColor: color.panel, color: color.fg, boxShadow: elevation.control },
	slotList: {
		margin: 0, padding: 0, listStyle: "none", display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", [NARROW]: "repeat(auto-fill, minmax(96px, 1fr))" }, gap: space.sm,
		maxBlockSize: { default: 420, [NARROW]: "none" }, overflowY: "auto", overscrollBehavior: "contain", paddingInlineEnd: space.xxs,
	},
	slot: {
		inlineSize: "100%", minBlockSize: { default: 40, [COARSE]: 44 }, borderRadius: corner.control, borderWidth: stroke.hairline, borderStyle: "solid",
		borderColor: { default: tint.infoEdge, [HOVER]: { default: tint.infoEdge, ":hover": color.info } },
		backgroundColor: color.panel, color: color.info, fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums", cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` }, transitionProperty: "transform, border-color", transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
	},
	noDay: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body },
	form: { display: "grid", gap: space.lg, padding: { default: space.xxl, [NARROW]: space.lg }, maxInlineSize: 520 },
	formTitle: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold },
	actions: { display: "flex", flexWrap: "wrap", gap: space.sm, alignItems: "center" },
	refusal: { margin: 0, padding: space.md, borderRadius: corner.control, backgroundColor: tint.dangerWash, color: color.danger, fontSize: font.sm },
	done: { display: "grid", justifyItems: "center", gap: space.lg, padding: { default: space.xxl, [NARROW]: space.lg }, textAlign: "center" },
	check: {
		display: "grid", placeItems: "center", inlineSize: 48, blockSize: 48, borderRadius: corner.pill, color: color.accentFg, backgroundColor: color.success,
		opacity: { default: 1, "@starting-style": 0 }, transform: { default: "none", "@starting-style": `scale(${motion.pop})` },
		transitionProperty: "opacity, transform", transitionDuration: motion.slow, transitionTimingFunction: motion.easeOut,
	},
	doneTitle: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: tracking.title },
	summary: {
		display: "grid", gap: space.sm, inlineSize: "min(100%, 26rem)", margin: 0, padding: space.lg, borderRadius: corner.card, backgroundColor: color.raised, textAlign: "start",
	},
	summaryRow: { display: "grid", gridTemplateColumns: "6rem minmax(0, 1fr)", gap: space.md, fontSize: font.sm },
	summaryLabel: { color: color.muted },
	summaryValue: { margin: 0, overflowWrap: "anywhere" },
	links: { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: space.lg, fontSize: font.sm },
	link: { color: color.muted, textDecoration: "underline", textUnderlineOffset: 3 },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
})

const paths = {
	clock: "M8 4.5V8l2.5 1.5M14.5 8a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z",
	place: "M8 14s4.5-4 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 10 8 14 8 14Zm0-6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
	calendar: "M2.5 3.5h11v10h-11zm0 3h11M5.5 2v3m5-3v3",
	globe: "M14.5 8a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM1.5 8h13M8 1.5a10 10 0 0 1 0 13 10 10 0 0 1 0-13Z",
	check: "m3.5 8.5 3 3 6-7",
	previous: "M10 3.5 5.5 8l4.5 4.5",
	next: "M6 3.5 10.5 8 6 12.5",
} as const

const Icon = <M>(h: Html.H<M>, name: keyof typeof paths, size = 16) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: String(size), height: String(size), fill: "none", stroke: "currentColor", "stroke-width": name === "check" ? "2" : "1.4", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(styles.icon) })
		.children(h.path.attrs({ d: paths[name] }))

const minutesText = (n: number, locale?: string) =>
	n < 60 ? `${n} min` : n % 60 === 0 ? `${n / 60} ${n === 60 ? "hour" : "hours"}` : new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n / 60) + " hours"

/** "Wednesday, December 9 · 3:00 – 3:30 PM" in `zone`. */
const whenText = (slot: { readonly start: string; readonly end: string }, zone: string, locale?: string, hour12?: boolean) => {
	const a = millis(slot.start)
	const day = new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric", timeZone: zone }).format(a)
	const times = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: zone, ...(hour12 === undefined ? {} : { hour12 }) }).formatRange(a, millis(slot.end))
	return `${day} · ${times}`
}

const zoneLabel = (zone: string, at: number, locale?: string) => `${zoneName(zone, at, locale, "long")} (${zoneCity(zone).city})`

const HostCard = (h: Html.H<BookingPageMessage>, props: BookingPageProps, model: BookingPageModel, durationPicker: boolean, slot: Slot | null) => {
	const type = props.eventType
	return h.aside.attrs({ "aria-label": t(h, "booking.aboutThisMeeting"), ...sx(styles.host) }).children(
		Avatar(h, { id: props.host.id, name: props.host.name, size: "lg", decorative: true, ...(props.host.image === undefined ? {} : { image: props.host.image, key: "host" }) }),
		h.p.attrs(sx(styles.hostName)).children(props.host.name),
		h.h1.attrs(sx(styles.typeTitle)).children(type.title),
		h.ul.attrs(sx(styles.facts)).children(
			h.li.attrs(sx(styles.fact)).children(Icon(h, "clock"), h.span.attrs(sx(styles.factStrong)).children(minutesText(model.duration, props.locale))),
			h.li.attrs(sx(styles.fact)).children(Icon(h, "place"), h.span.children(type.location)),
			slot !== null && h.li.attrs(sx(styles.fact)).children(Icon(h, "calendar"), h.span.attrs(sx(styles.factStrong)).children(whenText(slot, model.zone, props.locale, model.hour12 ?? undefined))),
			slot !== null && h.li.attrs(sx(styles.fact)).children(Icon(h, "globe"), h.span.children(zoneLabel(model.zone, millis(slot.start), props.locale))),
		),
		durationPicker && type.durations.length > 1 && h.div.attrs({ role: "group", "aria-label": t(h, "booking.length"), ...sx(styles.durations) }).children(
			type.durations.map((n) => h.button.key(String(n)).attrs({ type: "button", "aria-pressed": n === model.duration ? "true" : "false", ...sx(styles.duration, n === model.duration && styles.durationOn) })
				.on("click", BookingPageMessage.PickedDuration({ minutes: n })).children(minutesText(n, props.locale))),
		),
		props.rescheduling !== undefined && h.p.attrs(sx(styles.was)).children(...tParts(h, "booking.wasTime", { time: h.span.attrs(sx(styles.wasTime)).children(whenText(props.rescheduling, model.zone, props.locale, model.hour12 ?? undefined)) })),
		type.description !== undefined && type.description !== "" && h.p.attrs(sx(styles.description)).children(type.description),
	)
}

/** The public page for booking a time with someone. */
export const BookingPage = /* @__PURE__ */ Html.component({
	name: "BookingPage",
	props: BookingPageProps,
	model: BookingPageModel,
	message: BookingPageMessage,
	events: BookingPageEvents,
	reads: { locale: localeSource, direction },
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), request: null }),
}).make({
	init: ($) => {
		const zone = zoneOf($.props)
		const duration = $.props.eventType.durations[0] ?? 30
		const r = $.props.rescheduling
		return {
			step: "pick",
			month: firstOpenMonth($.props, duration, zone),
			day: null,
			focusDay: null,
			slot: null,
			duration,
			zone,
			hour12: null,
			details: { name: r?.name ?? "", email: r?.email ?? "", notes: "", guests: [] },
			tried: false,
			nonce: makeRequestNonce(),
			seq: 0,
			request: null,
		}
	},
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const today = wallTime(millis(props.now), model.zone).date
		const slots = (month = model.month, duration = model.duration, zone = model.zone) => monthSlots(props, month, duration, zone)
		const focusDay = (day: IsoDate) => HtmlCommand.focus(Day.at(day), () => Component.noop)
		const submit = () => {
			if (model.slot === null) return $.model
			if (Object.keys(detailProblems(model.details, props.rescheduling !== undefined)).length > 0) return $.evolve({ tried: true })
			const request = `${model.nonce}.${model.seq}`
			return $.evolve({ tried: true, seq: model.seq + 1, request }).emit(BookingPageEvents.RequestedBooking({
				request, start: model.slot.start, end: model.slot.end, duration: model.duration, timeZone: model.zone,
				details: { ...model.details, name: model.details.name.trim(), email: model.details.email.trim() },
			}))
		}
		return BookingPageMessage.match(message, {
			ClickedMonth: ({ month }) => (month < today.slice(0, 7) ? $.model : $.evolve({ month, day: null, focusDay: null })),
			// the times come next: on a phone they sit below the month, so the picked day takes the reader there
			ClickedDay: ({ day }) => (slots().has(day) ? $.evolve({ day, focusDay: day }).run(HtmlCommand.focus(SlotsHeading, () => Component.noop)) : $.model),
			PressedDayKey: ({ day, key }) => {
				const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[inlineKey(key, $.reads.direction)]
				if (by === undefined) return key === "Enter" || key === " " ? (slots().has(day) ? $.evolve({ day, focusDay: day }) : $.model) : $.model
				const next = addDays(day, by)
				if (next < today) return $.model
				const month = next.slice(0, 7)
				return $.evolve({ focusDay: next, month, ...(month === model.month ? {} : { day: null }) }).run(focusDay(next))
			},
			ClickedSlot: ({ start, end }) => $.evolve({ slot: { start, end }, step: "details", tried: false, request: null }),
			PickedDuration: ({ minutes }) => {
				if (!props.eventType.durations.includes(minutes)) return $.model
				// the day stays picked while it still has a time of the new length
				const still = model.day !== null && slots(model.month, minutes).has(model.day)
				return $.evolve({ duration: minutes, day: still ? model.day : null, slot: null })
			},
			PickedZone: ({ value }) => {
				// the same instant can be another day in the new zone
				const month = firstOpenMonth(props, model.duration, value) > model.month ? firstOpenMonth(props, model.duration, value) : model.month
				return $.evolve({ zone: value, month, day: model.day !== null && slots(month, model.duration, value).has(model.day) ? model.day : null })
			},
			ToggledClock: ({ hour12 }) => $.evolve({ hour12 }),
			ChangedDetail: ({ field, value }) => $.evolve({ details: { ...model.details, [field]: value } }),
			RequestedGuests: ({ tags }) => $.evolve({ details: { ...model.details, guests: tags } }),
			SubmittedDetails: () => submit(),
			ClickedBack: () => $.evolve({ step: "pick", request: null, tried: false }),
			ClickedPickAnother: () => $.evolve({ step: "pick", request: null, slot: null, tried: false }),
			ClickedAddToCalendar: () => {
				if (model.slot === null) return $.model
				const location = props.eventType.location
				const ics = toIcs({
					uid: `${model.request ?? model.slot.start}@${props.host.id}`,
					title: t($, "booking.titleWithName", { title: props.eventType.title, name: props.host.name }),
					start: model.slot.start,
					end: model.slot.end,
					location,
					...(props.eventType.description === undefined ? {} : { description: props.eventType.description }),
					...(props.host.email === undefined ? {} : { organizer: { name: props.host.name, email: props.host.email } }),
					attendees: [{ name: model.details.name, email: model.details.email }],
				}, props.now)
				return $.run(DownloadIcs.make({ name: icsFileName(`${props.eventType.title} with ${props.host.name}`), ics }))
			},
		})
	},
	view: (h, model) => {
		const props = h.props
		const zone = model.zone
		const now = millis(props.now)
		const today = wallTime(now, zone).date
		const outcome = props.outcome !== undefined && props.outcome !== null && props.outcome.request === model.request ? props.outcome : null
		const booked = outcome?._tag === "Accepted"
		const pending = outcome?._tag === "Pending"
		const refused = outcome?._tag === "Refused" ? outcome.reason : null
		const hour12 = model.hour12 ?? undefined
		const rescheduling = props.rescheduling !== undefined

		if (booked && model.slot !== null) {
			const slot = model.slot
			const hostZone = props.availability.timeZone
			const sameClock = new Intl.DateTimeFormat("en", { timeZone: zone, hour: "numeric", minute: "numeric", day: "numeric" }).format(millis(slot.start)) ===
				new Intl.DateTimeFormat("en", { timeZone: hostZone, hour: "numeric", minute: "numeric", day: "numeric" }).format(millis(slot.start))
			return h.section.attrs({ "aria-labelledby": "booking-done", ...sx(styles.root) }).children(h.div.attrs(sx(styles.card, styles.pickOne)).children(
				h.div.attrs({ role: "status", ...sx(styles.done) }).children(
					h.span.attrs(sx(styles.check)).children(Icon(h, "check", 24)),
					h.h1.attrs({ id: "booking-done", ...sx(styles.doneTitle) }).children(rescheduling ? t(h, "booking.rescheduled") : t(h, "booking.youReBooked")),
					h.p.attrs(sx(styles.hint)).children(t(h, "booking.anInvitationIsOn", { email: model.details.email })),
					h.dl.attrs(sx(styles.summary)).children(
						h.div.attrs(sx(styles.summaryRow)).children(h.dt.attrs(sx(styles.summaryLabel)).children(t(h, "booking.what")), h.dd.attrs(sx(styles.summaryValue)).children(t(h, "booking.titleWithName", { title: props.eventType.title, name: props.host.name }))),
						h.div.attrs(sx(styles.summaryRow)).children(h.dt.attrs(sx(styles.summaryLabel)).children(t(h, "booking.when")), h.dd.attrs(sx(styles.summaryValue)).children(whenText(slot, zone, localeOf(h, props.locale), hour12))),
						h.div.attrs(sx(styles.summaryRow)).children(h.dt.attrs(sx(styles.summaryLabel)).children(t(h, "booking.timeZone")), h.dd.attrs(sx(styles.summaryValue)).children(zoneLabel(zone, millis(slot.start), localeOf(h, props.locale)))),
						!sameClock && h.div.attrs(sx(styles.summaryRow)).children(h.dt.attrs(sx(styles.summaryLabel)).children(t(h, "booking.forValue", { value: props.host.name.split(" ")[0] })), h.dd.attrs(sx(styles.summaryValue)).children(whenText(slot, hostZone, localeOf(h, props.locale), hour12))),
						h.div.attrs(sx(styles.summaryRow)).children(h.dt.attrs(sx(styles.summaryLabel)).children(t(h, "booking.where")), h.dd.attrs(sx(styles.summaryValue)).children(props.eventType.location)),
					),
					h.button.attrs({ type: "button", ...sx(...buttonStyle({ tone: "primary" })) }).on("click", BookingPageMessage.ClickedAddToCalendar()).children(Icon(h, "calendar"), t(h, "booking.addToCalendar")),
					props.manage !== undefined && h.div.attrs(sx(styles.links)).children(
						h.a.attrs({ href: props.manage.reschedule, ...sx(styles.link) }).children(t(h, "booking.reschedule")),
						h.a.attrs({ href: props.manage.cancel, ...sx(styles.link) }).children(t(h, "booking.cancel")),
					),
				),
			))
		}

		if (model.step === "details" && model.slot !== null) {
			const problems = model.tried ? detailProblems(model.details, rescheduling) : {}
			return h.section.attrs({ "aria-label": t(h, "booking.bookTitle", { title: props.eventType.title }), ...sx(styles.root) }).children(h.div.attrs(sx(styles.card)).children(
				HostCard(h, withLocale(h, props), model, false, model.slot),
				h.form.attrs({ novalidate: "", "aria-labelledby": "booking-details", "aria-busy": pending ? "true" : undefined, ...sx(styles.form) })
					.on("submit", BookingPageMessage.SubmittedDetails(), { preventDefault: true })
					.children(
						h.h2.attrs({ id: "booking-details", ...sx(styles.formTitle) }).children(rescheduling ? t(h, "booking.moveItToThis") : t(h, "booking.yourDetails")),
						refused !== null && h.div.attrs({ role: "alert", ...sx(styles.refusal) }).children(
							refused, " ",
							h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) }).on("click", BookingPageMessage.ClickedPickAnother()).children(t(h, "booking.pickAnotherTime")),
						),
						!rescheduling && [
							FormField(h, { id: "booking-name", label: t(h, "booking.name"), required: true, ...(problems.name === undefined ? {} : { error: problems.name }) }, (attrs) =>
								Input(h, { invalid: problems.name !== undefined }).attrs({ ...attrs, value: model.details.name, autocomplete: "name", autofocus: "" }).on("input", ({ value }) => BookingPageMessage.ChangedDetail({ field: "name", value }))),
							FormField(h, { id: "booking-email", label: t(h, "booking.email"), required: true, ...(problems.email === undefined ? {} : { error: problems.email }) }, (attrs) =>
								Input(h, { invalid: problems.email !== undefined }).attrs({ ...attrs, type: "email", inputmode: "email", value: model.details.email, autocomplete: "email", spellcheck: "false" }).on("input", ({ value }) => BookingPageMessage.ChangedDetail({ field: "email", value }))),
						],
						FormField(h, { id: "booking-notes", label: rescheduling ? t(h, "booking.reason") : t(h, "booking.anythingToShareFirst"), optional: true }, (attrs) =>
							Textarea(h).attrs({ ...attrs, rows: "3", value: model.details.notes, placeholder: rescheduling ? t(h, "booking.somethingCameUp") : t(h, "booking.whatYouDLike") }).on("input", ({ value }) => BookingPageMessage.ChangedDetail({ field: "notes", value }))),
						!rescheduling && TagInput(h, { key: "guests", props: { label: t(h, "booking.addGuests"), tags: model.details.guests, kind: "email", placeholder: t(h, "booking.nameExampleCom"), max: 10 }, onEmit: { RequestedChange: ({ tags }) => BookingPageMessage.RequestedGuests({ tags }) } }),
						h.div.attrs(sx(styles.actions)).children(
							h.button.attrs({ type: "button", ...sx(...buttonStyle()) }).on("click", BookingPageMessage.ClickedBack()).children(t(h, "booking.back")),
							h.button.attrs({ type: "submit", disabled: pending ? "" : undefined, "aria-disabled": pending ? "true" : undefined, ...sx(...buttonStyle({ tone: "primary" })) })
								.children(pending ? (rescheduling ? t(h, "booking.moving") : t(h, "booking.booking")) : (rescheduling ? t(h, "booking.reschedule") : t(h, "booking.bookIt"))),
						),
					),
			))
		}

		const byDay = monthSlots(props, model.month, model.duration, zone)
		const weekStart = firstDayOfWeek(localeOf(h, props.locale))
		const first = startOfMonth(`${model.month}-01`)
		const gridStart = startOfWeek(first, weekStart)
		const last = endOfMonth(first)
		const weeks = Array.from({ length: Math.ceil((epochDay(last) - epochDay(gridStart) + 1) / 7) }, (_, w) => Array.from({ length: 7 }, (__, d) => addDays(gridStart, w * 7 + d)))
		const tabDay = [model.focusDay, model.day, [...byDay.keys()][0], today < first ? first : today].find((d): d is string => d !== null && d !== undefined && d.startsWith(model.month)) ?? first
		const monthTitle = new Intl.DateTimeFormat(localeOf(h, props.locale), { month: "long", year: "numeric", timeZone: "UTC" }).format(epochDay(first) * 86_400_000)
		const dayLabel = new Intl.DateTimeFormat(localeOf(h, props.locale), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })
		const horizon = props.availability.horizonDays === undefined ? null : wallTime(now + props.availability.horizonDays * 86_400_000, zone).date
		const canPrevious = model.month > today.slice(0, 7)
		const canNext = horizon === null || addMonths(first, 1) <= horizon
		const daySlots = model.day === null ? [] : (byDay.get(model.day) ?? [])
		const time = new Intl.DateTimeFormat(localeOf(h, props.locale), { hour: "numeric", minute: "2-digit", timeZone: zone, ...(hour12 === undefined ? {} : { hour12 }) })
		const uses12 = new Intl.DateTimeFormat(localeOf(h, props.locale), { hour: "numeric", timeZone: zone, ...(hour12 === undefined ? {} : { hour12 }) }).resolvedOptions().hour12 ?? true
		const nextOpen = [...monthSlots(props, addMonths(first, 1).slice(0, 7), model.duration, zone).keys()][0]

		return h.section.attrs({ "aria-label": t(h, "booking.bookTitle", { title: props.eventType.title }), ...sx(styles.root) }).children(h.div.attrs(sx(styles.card)).children(
			HostCard(h, withLocale(h, props), model, true, null),
			h.div.attrs(sx(styles.pick, model.day === null && styles.pickOne)).children(
				h.div.attrs(sx(styles.calendar)).children(
					h.div.attrs(sx(styles.monthHead)).children(
						h.h2.attrs({ id: "booking-month", "aria-live": "polite", ...sx(styles.monthTitle) }).children(monthTitle),
						h.button.attrs({ type: "button", "aria-label": t(h, "booking.previousMonth"), disabled: canPrevious ? undefined : "", ...sx(styles.nav) }).on("click", BookingPageMessage.ClickedMonth({ month: addMonths(first, -1).slice(0, 7) })).children(h.span.attrs(sx(styles.flip)).children(Icon(h, "previous"))),
						h.button.attrs({ type: "button", "aria-label": t(h, "booking.nextMonth"), disabled: canNext ? undefined : "", ...sx(styles.nav) }).on("click", BookingPageMessage.ClickedMonth({ month: addMonths(first, 1).slice(0, 7) })).children(h.span.attrs(sx(styles.flip)).children(Icon(h, "next"))),
					),
					h.table.attrs({ role: "grid", "aria-labelledby": "booking-month", ...sx(styles.grid) }).children(
						h.thead.children(h.tr.children(weeks[0]!.map((d) => h.th.key(d).attrs({ scope: "col", abbr: new Intl.DateTimeFormat(localeOf(h, props.locale), { weekday: "long", timeZone: "UTC" }).format(epochDay(d) * 86_400_000), ...sx(styles.weekday) })
							.children(new Intl.DateTimeFormat(localeOf(h, props.locale), { weekday: "short", timeZone: "UTC" }).format(epochDay(d) * 86_400_000))))),
						h.tbody.children(weeks.map((week) => h.tr.key(week[0]!).children(week.map((day) => {
							const inMonth = day.startsWith(model.month)
							const open = inMonth && byDay.has(day)
							const count = byDay.get(day)?.length ?? 0
							return h.td.key(day).attrs(sx(styles.cell)).children(inMonth && h.button.ref(Day.at(day)).attrs({
								type: "button",
								tabindex: day === tabDay ? "0" : "-1",
								"aria-disabled": open ? undefined : "true",
								"aria-pressed": open ? (model.day === day ? "true" : "false") : undefined,
								"aria-current": day === today ? "date" : undefined,
								"aria-label": withNotes(h, dayLabel.format(epochDay(day) * 86_400_000), [open ? countLabel(h, count, "time") : t(h, "booking.noTimes")]),
								...sx(styles.day, !open && styles.dayNone, model.day === day && styles.dayOn),
							}).on("click", BookingPageMessage.ClickedDay({ day }))
								.on("keydown", ({ key }) => (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter", " "].includes(key) ? BookingPageMessage.PressedDayKey({ day, key }) : undefined), { preventDefault: true })
								.children(String(Number(day.slice(8))), day === today && h.span.attrs({ "aria-hidden": "true", ...sx(styles.todayDot) })))
						})))),
					),
					byDay.size === 0 && h.p.attrs(sx(styles.noDay)).children(
						t(h, "booking.noTimesLeftIn", { value: monthTitle.split(" ")[0] }),
						nextOpen !== undefined && canNext && [" ", h.button.key("next").attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", BookingPageMessage.ClickedMonth({ month: addMonths(first, 1).slice(0, 7) })).children(t(h, "booking.showNextMonth"))],
					),
					h.div.attrs(sx(styles.zone)).children(TimeZonePicker(h, {
						key: "zone",
						props: { label: t(h, "booking.timeZone"), value: zone, now: props.now, ...given("locale", localeOf(h, props.locale)), localZone: zoneOf(props) },
						onEmit: { RequestedChange: ({ value }) => BookingPageMessage.PickedZone({ value }) },
					})),
				),
				model.day !== null && h.div.attrs({ role: "region", "aria-labelledby": "booking-slots", ...sx(styles.slots) }).children(
					h.div.attrs(sx(styles.slotsHead)).children(
						h.h3.ref(SlotsHeading).attrs({ id: "booking-slots", tabindex: "-1", ...sx(styles.slotsTitle) }).children(new Intl.DateTimeFormat(localeOf(h, props.locale), { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(epochDay(model.day) * 86_400_000)),
						h.div.attrs({ role: "group", "aria-label": t(h, "booking.clock"), ...sx(styles.clock) }).children(
							h.button.attrs({ type: "button", "aria-pressed": uses12 ? "true" : "false", ...sx(styles.clockButton, uses12 && styles.clockOn) }).on("click", BookingPageMessage.ToggledClock({ hour12: true })).children("12h"),
							h.button.attrs({ type: "button", "aria-pressed": uses12 ? "false" : "true", ...sx(styles.clockButton, !uses12 && styles.clockOn) }).on("click", BookingPageMessage.ToggledClock({ hour12: false })).children("24h"),
						),
					),
					h.ul.attrs(sx(styles.slotList)).children(daySlots.map((slot) => h.li.key(slot.start).children(
						h.button.attrs({ type: "button", "aria-label": `${time.format(millis(slot.start))}, ${minutesText(model.duration, localeOf(h, props.locale))}`, ...sx(styles.slot) })
							.on("click", BookingPageMessage.ClickedSlot({ start: slot.start, end: slot.end }))
							.children(time.format(millis(slot.start))),
					))),
				),
			),
		))
	},
})

// ── Cancel ───────────────────────────────────────────────────────────────────────────────────────

export const BookingCancelProps = /* @__PURE__ */ Schema.Struct({
	host: BookingHost,
	title: Schema.String,
	start: Schema.String,
	end: Schema.String,
	/** the zone the visitor booked in */
	timeZone: Schema.String,
	/** the answer to `RequestedCancel` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** where "Book another time" goes once it's cancelled */
	bookAgain: Schema.optional(Schema.String),
	/** it's already cancelled, or already over: say so instead of offering the button */
	closed: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})

const BookingCancelMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ChangedReason: { value: Schema.String }, SubmittedCancel: {} })

export const BookingCancelEvents = /* @__PURE__ */ UiSchema.TaggedEnum({ RequestedCancel: { request: Schema.String, reason: Schema.String } })

/** The page a booking's cancel link opens. */
export const BookingCancel = /* @__PURE__ */ Html.component({
	name: "BookingCancel",
	props: BookingCancelProps,
	model: Schema.Struct({ reason: Schema.String, nonce: Schema.String, request: Schema.NullOr(Schema.String) }),
	message: BookingCancelMessage,
	events: BookingCancelEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), request: null }),
}).make({
	init: () => ({ reason: "", nonce: makeRequestNonce(), request: null }),
	update: {
		ChangedReason: ($, { value }) => $.evolve({ reason: value }),
		SubmittedCancel: ($) => {
			if ($.props.closed !== undefined || ($.props.outcome?._tag === "Pending" && $.props.outcome.request === $.model.request)) return $.model
			const request = `${$.model.nonce}.cancel`
			return $.evolve({ request }).emit(BookingCancelEvents.RequestedCancel({ request, reason: $.model.reason.trim() }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const outcome = props.outcome !== undefined && props.outcome !== null && props.outcome.request === model.request ? props.outcome : null
		const done = outcome?._tag === "Accepted"
		const when = whenText(props, timeZoneOf(h, props.timeZone), localeOf(h, props.locale))
		return h.section.attrs({ "aria-labelledby": "booking-cancel", ...sx(styles.root) }).children(h.div.attrs(sx(styles.card, styles.pickOne)).children(
			h.form.attrs({ novalidate: "", ...sx(styles.done) }).on("submit", BookingCancelMessage.SubmittedCancel(), { preventDefault: true }).children(
				h.h1.attrs({ id: "booking-cancel", ...sx(styles.doneTitle) }).children(done ? t(h, "booking.cancelled") : (props.closed !== undefined ? t(h, "booking.nothingToCancel") : t(h, "booking.cancelThisBooking"))),
				h.dl.attrs(sx(styles.summary)).children(
					h.div.attrs(sx(styles.summaryRow)).children(h.dt.attrs(sx(styles.summaryLabel)).children(t(h, "booking.what")), h.dd.attrs(sx(styles.summaryValue)).children(t(h, "booking.titleWithName", { title: props.title, name: props.host.name }))),
					h.div.attrs(sx(styles.summaryRow)).children(h.dt.attrs(sx(styles.summaryLabel)).children(t(h, "booking.when")), h.dd.attrs(sx(styles.summaryValue, done && styles.wasTime)).children(when)),
				),
				props.closed !== undefined && h.p.attrs(sx(styles.hint)).children(props.closed),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.hint) }).children(done ? t(h, "booking.valueHasBeenTold", { value: props.host.name.split(" ")[0] }) : null),
				outcome?._tag === "Refused" && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(outcome.reason),
				!done && props.closed === undefined && [
					h.div.key("reason").attrs(sx(styles.summary)).children(
						FormField(h, { id: "cancel-reason", label: t(h, "booking.reason"), optional: true, description: `${props.host.name.split(" ")[0]} sees this.` }, (attrs) =>
							Textarea(h).attrs({ ...attrs, rows: "3", value: model.reason }).on("input", ({ value }) => BookingCancelMessage.ChangedReason({ value }))),
					),
					h.button.key("go").attrs({ type: "submit", disabled: outcome?._tag === "Pending" ? "" : undefined, ...sx(...buttonStyle({ tone: "danger" })) }).children(outcome?._tag === "Pending" ? t(h, "booking.cancelling") : t(h, "booking.cancelBooking")),
				],
				(done || props.closed !== undefined) && props.bookAgain !== undefined && h.a.attrs({ href: props.bookAgain, ...sx(...buttonStyle()) }).children(t(h, "booking.bookAnotherTime")),
			),
		))
	},
})
