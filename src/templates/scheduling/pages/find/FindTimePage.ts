import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Avatar } from "../../../../Avatar.ts"
import { Button } from "../../../../Button.ts"
import { Checkbox } from "../../../../Checkbox.ts"
import { addDays, epochDay, IsoDate, startOfWeek, wallTime } from "../../../../dates/DateMath.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { type Availability, availableIntervals, commonFreeTimes, type Interval, subtractIntervals } from "../../../../schedule/Availability.ts"
import { EventEditor } from "../../../../schedule/EventDetails.ts"
import { expandEvents, millis, ScheduleEvent } from "../../../../schedule/Events.ts"
import { dayStart } from "../../../../schedule/Layout.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { sx } from "../../../../Sx.ts"
import { showToast, ToastProvider } from "../../../../Toast.ts"
import { color, corner, font, space, stroke } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { CalendarTag, me, type Person, timeZone } from "../../domain/Scheduling.ts"
import { ListAvailability } from "../../queries/ListAvailability.ts"
import { ListEvents } from "../../queries/ListEvents.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { SchedulingRoute, SIDEBAR } from "../../routes.ts"
import { Scheduling, SchedulingLive } from "../../services/Scheduling.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { formatTime, formatTimeRange } from "../../../../domain/Time.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/find-a-time`: when can these people meet? Pick who, for how long and which week; each day shows
// everyone's hours and busy time side by side, with the stretches they're all free marked, and lists
// the times that work, each with the hour it is for everyone (a 7 AM start in San Francisco is a
// 4 PM in Berlin). Schedule opens the event with the times and the guests filled in.

export const FindTimePageMessage = UiSchema.TaggedEnum({
	ToggledPerson: { person: Schema.String, checked: Schema.Boolean },
	PickedDuration: { minutes: Schema.String },
	PickedWeek: { week: Schema.String },
	ClickedDay: { day: IsoDate },
	ClickedSchedule: { start: Schema.String, end: Schema.String },
	SavedEvent: { event: ScheduleEvent },
	ClosedEditor: {},
	SucceededScheduleMeeting: { title: Schema.String },
	FailedScheduleMeeting: { reason: Schema.String },
	ClickedRetry: {},
})

export class ScheduleMeeting extends Command.Service<ScheduleMeeting>()("scheduling/ScheduleMeeting", {
	args: { event: ScheduleEvent },
	success: FindTimePageMessage,
	invalidates: () => [CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ event }) =>
		s.saveEvent(event).pipe(Effect.match({
			onSuccess: (saved) => FindTimePageMessage.SucceededScheduleMeeting({ title: saved.title }),
			onFailure: ({ reason }) => FindTimePageMessage.FailedScheduleMeeting({ reason }),
		}))))
}

const FindTimePageModel = Schema.Struct({
	people: Schema.Array(Schema.String),
	duration: Schema.Int,
	/** 0 for this week, 1 for next */
	week: Schema.Int,
	day: Schema.NullOr(IsoDate),
	editing: Schema.NullOr(Schema.Struct({ initial: ScheduleEvent, key: Schema.Number, error: Schema.NullOr(Schema.String) })),
	opened: Schema.Number,
})
type FindTimePageModel = typeof FindTimePageModel.Type

const FindTimeAgent = Agent.contract({
	component: "FindTimePage",
	message: FindTimePageMessage,
	id: () => "scheduling-find-time",
	label: () => "Find a time",
	snapshot: {
		schema: Schema.Struct({ people: Schema.Array(Schema.String), duration: Schema.Number, week: Schema.Number, day: Schema.NullOr(Schema.String) }),
		from: (model: FindTimePageModel) => ({ people: model.people, duration: model.duration, week: model.week, day: model.day }),
	},
	actions: {
		ToggledPerson: { description: "Add or remove someone by id: esther, priya, sofia, kenji or diego" },
		PickedDuration: { description: "How long the meeting is: 30, 45 or 60 minutes" },
		PickedWeek: { description: "This week (0) or next (1)" },
		ClickedSchedule: { description: "Open a new event at a time everyone is free: two ISO instants" },
	},
})

const narrow = "@container (max-width: 640px)"
const styles = stylex.create({
	body: { display: "grid", gap: space.xl, paddingInline: { default: space.xl, [narrow]: space.md }, paddingBlock: space.xl, overflowY: "auto", overscrollBehavior: "contain", minBlockSize: 0, flexGrow: 1, alignContent: "start" },
	controls: { display: "flex", flexWrap: "wrap", gap: space.lg, alignItems: "end" },
	group: { display: "grid", gap: space.xs, minWidth: 0 },
	groupLabel: { fontSize: font.xs, fontWeight: 600, color: color.muted },
	people: { display: "flex", flexWrap: "wrap", gap: space.md },
	days: { display: "flex", gap: space.xs, overflowX: "auto", paddingBlockEnd: space.xxs },
	day: {
		display: "grid", justifyItems: "center", gap: 2, minInlineSize: 72, paddingBlock: space.sm, paddingInline: space.md, borderRadius: corner.control, borderWidth: stroke.hairline, borderStyle: "solid",
		borderColor: color.line, backgroundColor: color.panel, color: color.fg, fontFamily: "inherit", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	dayOn: { borderColor: color.fg, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.fg}` },
	dayName: { fontSize: font.xs, color: color.muted },
	dayCount: { fontSize: font.sm, fontWeight: 600, fontVariantNumeric: "tabular-nums" },
	dayNone: { color: color.faint },
	tracks: { display: "grid", gap: space.sm, minWidth: 0 },
	trackRow: { display: "grid", gridTemplateColumns: { default: "11rem minmax(0, 1fr)", [narrow]: "minmax(0, 1fr)" }, alignItems: "center", gap: space.md },
	who: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, fontSize: font.sm },
	whoName: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	whoZone: { fontSize: font.xs, color: color.faint, whiteSpace: "nowrap" },
	track: { position: "relative", blockSize: 20, borderRadius: corner.tag, overflow: "hidden",
		backgroundImage: `repeating-linear-gradient(135deg, ${color.raised} 0 4px, ${color.hover} 4px 8px)` },
	hours: { position: "absolute", insetBlock: 0, backgroundColor: color.panel, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}` },
	busy: { position: "absolute", insetBlock: 3, borderRadius: `calc(${corner.tag} - 3px)`, backgroundColor: color.neutral, opacity: 0.55 },
	free: { position: "absolute", insetBlock: 0, backgroundColor: `color-mix(in srgb, ${color.success} 22%, transparent)`, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.success}` },
	scale: { display: "grid", gridTemplateColumns: { default: "11rem minmax(0, 1fr)", [narrow]: "minmax(0, 1fr)" }, gap: space.md },
	ticks: { position: "relative", blockSize: 14, fontSize: 10, color: color.faint, fontVariantNumeric: "tabular-nums" },
	tick: { position: "absolute", transform: "translateX(-50%)" },
	slots: { margin: 0, padding: 0, listStyle: "none", display: "grid", gap: space.sm },
	slot: {
		display: "grid", gridTemplateColumns: { default: "8rem minmax(0, 1fr) auto", [narrow]: "minmax(0, 1fr) auto" }, alignItems: "center", gap: space.md,
		paddingBlock: space.sm, paddingInline: space.md, borderRadius: corner.control, backgroundColor: color.raised,
	},
	slotTime: { fontSize: font.sm, fontWeight: 600, fontVariantNumeric: "tabular-nums" },
	slotPeople: { display: "flex", flexWrap: "wrap", gap: space.sm, fontSize: font.xs, color: color.muted, gridColumn: { default: "auto", [narrow]: "1 / -1" }, gridRow: { default: "auto", [narrow]: "2" } },
	odd: { color: color.warning },
	heading: { margin: 0, fontSize: font.base, fontWeight: 600 },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
})

const place = stylex.create({ span: (start: string, size: string) => ({ insetInlineStart: start, inlineSize: size }), at: (start: string) => ({ insetInlineStart: start }) })

/** Clock hours where a person's day reads as early or late. */
const odd = (minute: number) => minute < 8 * 60 || minute >= 19 * 60

export const FindTimePageNoDeps = Html.component({
	name: "FindTimePage",
	props: Schema.Struct({ now: Schema.String }),
	model: FindTimePageModel,
	message: FindTimePageMessage,
	queries: {
		events: { query: ListEvents, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
		availability: { query: ListAvailability, args: () => ({}) },
	},
	restore: (model) => ({ ...model, editing: null }),
	reads: { locale: localeSource, toast: { owner: ToastProvider, optional: true } },
}).make({
	init: () => ({ people: [me, "priya", "sofia"], duration: 30, week: 0, day: null, editing: null, opened: 0 }),
	subscriptions: ($) => [FindTimeAgent($)],
	update: ($, message) => {
		const model = $.model
		const people = AsyncResult.getOrElse($.queries.people, () => [])
		return FindTimePageMessage.match(message, {
			ToggledPerson: ({ person, checked }) => (person === me && !checked ? $.model : $.evolve({ people: checked ? [...new Set([...model.people, person])] : model.people.filter((p) => p !== person) })),
			PickedDuration: ({ minutes }) => $.evolve({ duration: Math.max(15, Math.min(240, Number(minutes) || 30)) }),
			PickedWeek: ({ week }) => $.evolve({ week: week === "1" ? 1 : 0, day: null }),
			ClickedDay: ({ day }) => $.evolve({ day }),
			ClickedSchedule: ({ start, end }) => {
				const owner = people.find((p) => p.id === me)
				const guests = model.people.flatMap((id) => {
					const p = people.find((x) => x.id === id)
					return p === undefined ? [] : [{ id: p.id, name: p.name, email: p.email, response: id === me ? "accepted" as const : "pending" as const, ...(id === me ? { organizer: true } : {}) }]
				})
				const initial: ScheduleEvent = { id: `draft-find-${model.opened + 1}`, title: "", start, end, timeZone: owner?.timeZone ?? timeZone, calendar: me, color: owner?.color ?? "blue", guests }
				return $.evolve({ editing: { initial, key: model.opened + 1, error: null }, opened: (n) => n + 1 })
			},
			SavedEvent: ({ event }) => (model.editing === null ? $.model : $.run(ScheduleMeeting.make({ event }).pipe(Command.afterRefetch("3 seconds")))),
			ClosedEditor: () => $.evolve({ editing: null }),
			SucceededScheduleMeeting: ({ title }) => $.evolve({ editing: null }).send(ToastProvider, showToast({ id: `scheduled|${title}`, title: `Scheduled “${title}”`, variant: "success" })),
			FailedScheduleMeeting: ({ reason }) => $.evolve({ editing: model.editing === null ? null : { ...model.editing, error: reason } }),
			ClickedRetry: () => $.run(ReloadScheduling.make()),
		})
	},
	view: (h, model) => {
		const now = h.props.now
		const events = AsyncResult.getOrElse(h.queries.events, () => [])
		const people = AsyncResult.getOrElse(h.queries.people, () => [])
		const availability: Readonly<Record<string, Availability | undefined>> = AsyncResult.getOrElse(h.queries.availability, () => ({}))
		const today = wallTime(millis(now), timeZone).date
		const monday = addDays(startOfWeek(today, 1), model.week * 7)
		const days = Array.from({ length: 5 }, (_, i) => addDays(monday, i)).filter((d) => d >= today)
		const chosen = people.filter((p) => model.people.includes(p.id))
		const lo = `${addDays(monday, -1)}T00:00:00Z`
		const hi = `${addDays(monday, 8)}T00:00:00Z`
		const busyOf = (p: Person) => expandEvents(events.filter((e) => e.calendar === p.id && e.free !== true), lo, hi).filter((o) => o.allDay !== true)
		const everyone = chosen.flatMap((p) => {
			const a = availability[p.id]
			return a === undefined ? [] : [{ person: p, availability: a, busy: busyOf(p) }]
		})
		const slotsOn = (day: IsoDate) => commonFreeTimes(everyone, { duration: model.duration, step: 30, from: day, to: day, zone: timeZone, now })
		const counts = new Map(days.map((d) => [d, slotsOn(d).length]))
		const day = model.day !== null && days.includes(model.day) ? model.day : (days.find((d) => (counts.get(d) ?? 0) > 0) ?? days[0] ?? null)
		const dayFrom = day === null ? 0 : dayStart(day, timeZone)
		const dayTo = day === null ? 0 : dayStart(addDays(day, 1), timeZone)
		const pct = (ms: number) => `${Math.max(0, Math.min(100, ((ms - dayFrom) / (dayTo - dayFrom)) * 100))}%`
		const width = (i: Interval) => `${Math.max(0, ((Math.min(i.end, dayTo) - Math.max(i.start, dayFrom)) / (dayTo - dayFrom)) * 100)}%`
		const slots = day === null ? [] : slotsOn(day)
		const common = day === null ? [] : everyone.reduce<ReadonlyArray<Interval> | null>((acc, p) => {
			const free = subtractIntervals(availableIntervals(p.availability, dayFrom, dayTo), p.busy.map((b) => ({ start: millis(b.start), end: millis(b.end) })))
			if (acc === null) return free
			return acc.flatMap((a) => free.flatMap((b) => (Math.max(a.start, b.start) < Math.min(a.end, b.end) ? [{ start: Math.max(a.start, b.start), end: Math.min(a.end, b.end) }] : [])))
		}, null) ?? []
		const time = (zone: string) => (value: string | number | Date) => formatTime(value, { locale: localeOf(h, undefined) ?? "en-US" }, { hour: "numeric", minute: "2-digit", timeZone: zone })
		const span = (zone: string, start: number, end: number) => formatTimeRange(start, end, { locale: localeOf(h, undefined) ?? "en-US", timeZone: zone }, { hour: "numeric", minute: "2-digit" })
		const dayName = (value: string | number | Date) => formatTime(value, { locale: localeOf(h, undefined) ?? "en-US" }, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Calendar", href: SchedulingRoute.print(SchedulingRoute.Calendar()) }, { label: "Find a time" }] }),
			h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.controls)).children(
					h.div.attrs({ role: "group", "aria-labelledby": "find-who", ...sx(styles.group) }).children(
						h.span.attrs({ id: "find-who", ...sx(styles.groupLabel) }).children("Who"),
						h.div.attrs(sx(styles.people)).children(people.map((p) => Checkbox(h, {
							key: p.id, checked: model.people.includes(p.id), disabled: p.id === me, label: p.id === me ? "You" : p.name.split(" ")[0]!,
							onToggle: (checked) => FindTimePageMessage.ToggledPerson({ person: p.id, checked }),
						}))),
					),
					h.div.attrs(sx(styles.group)).children(
						h.span.attrs(sx(styles.groupLabel)).children("How long"),
						SegmentedControl(h, { key: "duration", label: "How long", size: "sm", value: String(model.duration), options: [{ value: "30", label: "30 min" }, { value: "45", label: "45 min" }, { value: "60", label: "1 hour" }], onChange: (minutes) => FindTimePageMessage.PickedDuration({ minutes }) }),
					),
					h.div.attrs(sx(styles.group)).children(
						h.span.attrs(sx(styles.groupLabel)).children("When"),
						SegmentedControl(h, { key: "week", label: "When", size: "sm", value: String(model.week), options: [{ value: "0", label: "This week" }, { value: "1", label: "Next week" }], onChange: (week) => FindTimePageMessage.PickedWeek({ week }) }),
					),
				),
				QueryView(h, AsyncResult.all({ events: h.queries.events, people: h.queries.people, availability: h.queries.availability }), {
					label: "Loading calendars",
					fill: true,
					loading: () => h.p.attrs({ role: "status", ...sx(styles.hint) }).children("Loading calendars…"),
					copy: { Unreachable: "Couldn’t load the team’s calendars." },
					retry: FindTimePageMessage.ClickedRetry(),
					ready: () => days.length === 0
						? EmptyState(h, { heading: "h2", title: "This week is over", hint: "Look at next week instead.", actions: [Button(h, { size: "sm" }).on("click", FindTimePageMessage.PickedWeek({ week: "1" })).children("Next week")] })
						: [
							h.div.key("days").attrs({ role: "group", "aria-label": "Day", ...sx(styles.days) }).children(days.map((d) => {
								const n = counts.get(d) ?? 0
								return h.button.key(d).attrs({ type: "button", "aria-pressed": d === day ? "true" : "false", "aria-label": `${dayName(epochDay(d) * 86_400_000)}, ${formatCount(n, "time")}`, ...sx(styles.day, d === day && styles.dayOn) })
									.on("click", FindTimePageMessage.ClickedDay({ day: d }))
									.children(h.span.attrs(sx(styles.dayName)).children(dayName(epochDay(d) * 86_400_000)), h.span.attrs(sx(styles.dayCount, n === 0 && styles.dayNone)).children(n === 0 ? "None" : `${formatCount(n, "time")}`))
							})),
							day !== null && h.section.key("tracks").attrs({ "aria-label": "Everyone's day", ...sx(styles.tracks) }).children(
								h.div.attrs({ "aria-hidden": "true", ...sx(styles.scale) }).children(h.span, h.div.attrs(sx(styles.ticks)).children(
									[6, 9, 12, 15, 18, 21].map((hour) => h.span.key(String(hour)).attrs(sx(styles.tick, place.at(`${(hour / 24) * 100}%`))).children(time(timeZone)(dayFrom + hour * 3_600_000).replace(":00", ""))),
								)),
								everyone.map(({ person, availability: a, busy }) => h.div.key(person.id).attrs(sx(styles.trackRow)).children(
									h.div.attrs(sx(styles.who)).children(
										Avatar(h, { id: person.id, name: person.name, size: "xs", decorative: true }),
										h.span.attrs(sx(styles.whoName)).children(person.id === me ? "You" : person.name.split(" ")[0]),
										h.span.attrs(sx(styles.whoZone)).children(time(person.timeZone)(millis(now))),
									),
									h.div.attrs({ role: "img", "aria-label": `${person.name}: free ${subtractIntervals(availableIntervals(a, dayFrom, dayTo), busy.map((b) => ({ start: millis(b.start), end: millis(b.end) }))).map((i) => span(timeZone, i.start, i.end)).join(", ") || "no time this day"}`, ...sx(styles.track) }).children(
										availableIntervals(a, dayFrom, dayTo).map((i) => h.span.key(`h${i.start}`).attrs(sx(styles.hours, place.span(pct(i.start), width(i))))),
										common.map((i) => h.span.key(`f${i.start}`).attrs(sx(styles.free, place.span(pct(i.start), width(i))))),
										busy.filter((b) => millis(b.end) > dayFrom && millis(b.start) < dayTo).map((b) => h.span.key(`b${b.id}`).attrs(sx(styles.busy, place.span(pct(millis(b.start)), width({ start: millis(b.start), end: millis(b.end) }))))),
									),
								)),
							),
							h.section.key("slots").attrs({ "aria-labelledby": "find-slots", ...sx(styles.tracks) }).children(
								h.h2.attrs({ id: "find-slots", ...sx(styles.heading) }).children(slots.length === 0 ? "No time works for everyone" : `Times that work for everyone`),
								slots.length === 0
									? h.p.attrs(sx(styles.hint)).children(model.duration > 30 ? "Try a shorter meeting, another day, or fewer people." : "Try another day, or fewer people.")
									: h.ul.attrs(sx(styles.slots)).children(slots.map((slot) => h.li.key(slot.start).attrs(sx(styles.slot)).children(
										h.span.attrs(sx(styles.slotTime)).children(time(timeZone)(millis(slot.start))),
										h.span.attrs(sx(styles.slotPeople)).children(everyone.filter((p) => p.person.timeZone !== timeZone).map(({ person }) => {
											const local = wallTime(millis(slot.start), person.timeZone)
											const minute = Number(local.time.slice(0, 2)) * 60 + Number(local.time.slice(3))
											return h.span.key(person.id).attrs(sx(odd(minute) && styles.odd)).children(`${person.name.split(" ")[0]} ${time(person.timeZone)(millis(slot.start))}`)
										})),
										Button(h, { size: "sm" }).attrs({ "aria-label": `Schedule at ${time(timeZone)(millis(slot.start))}` }).on("click", FindTimePageMessage.ClickedSchedule({ start: slot.start, end: slot.end })).children("Schedule"),
									))),
							),
						],
				}),
			),
			model.editing !== null && EventEditor(h, {
				key: `find-editor-${model.editing.key}`,
				props: { initial: model.editing.initial, isNew: true, open: true, now, locale: localeOf(h, undefined) ?? "en-US", error: model.editing.error, people: people.map((p) => ({ id: p.id, name: p.name, email: p.email })) },
				onEmit: only({ RequestedSave: ({ event }) => FindTimePageMessage.SavedEvent({ event }), RequestedClose: () => FindTimePageMessage.ClosedEditor() }),
			}),
		)
	},
})

export const FindTimePage = FindTimePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListEvents.layer, ListPeople.layer, ListAvailability.layer, ScheduleMeeting.layer).pipe(Layer.provide(SchedulingLive)),
))
