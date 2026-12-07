import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { addDays, type IsoDate, type IsoTime, wallTime, zonedInstant } from "../../../../dates/DateMath.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import type { Item, Property } from "../../../../domain/Record.ts"
import { Calendar } from "../../../../native/Calendar.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { expandEvents, millis, type Occurrence, type ScheduleEvent } from "../../../../schedule/Events.ts"
import { me, timeZone } from "../../domain/Scheduling.ts"
import { ListEvents } from "../../queries/ListEvents.ts"
import { reasonOf } from "../commands.ts"
import { dateOf, dayOf, spanOf } from "../time.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { MoveEvent } from "../../writes.ts"

// Your calendar on a phone: the month with a dot for each event, and the picked day's events under
// it. Tap an event for its details; hold it, then tap a day to move it there at the same time, and
// Undo puts it back.

const AgendaMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedMonth: { month: Schema.String },
	OpenedEvent: { item: Schema.NullOr(Schema.String) },
	RequestedMove: { request: Schema.String, item: Schema.String, value: Schema.String },
	SucceededMove: { request: Schema.String, key: Schema.String, title: Schema.String },
	FailedMove: { request: Schema.String, reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingTop: t.space.md, paddingBottom: t.space.xxl },
	details: { gap: t.space.md },
	line: { gap: 2 },
	label: { ...t.type.meta, color: t.color.muted },
	value: { ...t.type.body, color: t.color.fg },
} as const))

/** The fields an event shows on the calendar: when it starts, in the team's zone, and where. */
export const eventFields: ReadonlyArray<Property> = [
	{ key: "start", label: "Starts", kind: "date" },
	{ key: "where", label: "Where", kind: "text" },
]

/** A calendar date for an instant in the team's zone: "2026-12-03T09:30", or the day for all-day events. */
const wall = (o: Occurrence) => {
	if (o.allDay === true) return o.start.slice(0, 10)
	const at = wallTime(millis(o.start), timeZone)
	return `${at.date}T${at.time.slice(0, 5)}`
}

const recordOf = (o: Occurrence): Item => ({
	id: o.id,
	title: o.title,
	values: { start: wall(o), where: o.location ?? (o.video === undefined ? "" : "Video call") },
	...(o.locked !== undefined ? { locked: o.locked } : o.allDay === true ? { locked: "All-day events move on the web." } : {}),
})

const monthOf = (now: string) => wallTime(millis(now), timeZone).date.slice(0, 7)

/** The new times for an occurrence moved to `value` ("2026-12-09T09:30"): the same length, in the team's zone. */
const movedTimes = (o: Occurrence, value: string) => {
	const [date = "", time = "00:00"] = value.split("T")
	const start = zonedInstant(date as IsoDate, time as IsoTime, timeZone).epochMillis
	return { start: new Date(start).toISOString(), end: new Date(start + millis(o.end) - millis(o.start)).toISOString() }
}

export const Agenda = Native.component({
	name: "SchedulingAgenda",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ month: Schema.NullOr(Schema.String), outcomes: Schema.Array(Outcome), opened: Schema.NullOr(Schema.String) }),
	message: AgendaMessage,
	reads: { theme: themeSource },
	queries: { events: { query: ListEvents, args: () => ({}) } },
}).make({
	init: () => ({ month: null, outcomes: [], opened: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadScheduling.make()),
		PickedMonth: ($, { month }) => $.evolve({ month }),
		OpenedEvent: ($, { item }) => $.evolve({ opened: item }),
		RequestedMove: ($, { request, item, value }) => {
			const events = AsyncResult.getOrElse($.queries.events, () => [])
			const month = $.model.month ?? monthOf($.props.now)
			const o = occurrencesIn(events, month).find((x) => x.id === item)
			if (o === undefined) return $.evolve({ outcomes: (list) => [...list.slice(-40), refused(request, "This event is gone.")] })
			const { start, end } = movedTimes(o, value)
			return $.evolve({ outcomes: (list) => [...list.slice(-40), pending(request)] }).run(
				MoveEvent.make({ occurrence: o.id, start, end, scope: "this" }).pipe(Command.match({
					onSuccess: (key) => AgendaMessage.SucceededMove({ request, key, title: o.title }),
					onFailure: (e) => AgendaMessage.FailedMove({ request, reason: reasonOf(e) }),
				})),
			)
		},
		SucceededMove: ($, { request, key, title }) =>
			$.evolve({ outcomes: (list) => [...list.filter((x) => x.request !== request), accepted(request)] })
				.send(ToastProvider, showToast({ id: `moved:${key}`, title: `Moved ${title}`, variant: "success" })),
		FailedMove: ($, { request, reason }) => $.evolve({ outcomes: (list) => [...list.filter((x) => x.request !== request), refused(request, reason)] }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.events)) return h.view.style(s.screen).children(QueryView(h, h.queries.events, { label: "Loading your calendar", fill: true, retry: AgendaMessage.PressedRetry(), ready: () => null }))
		const now = h.props.now
		const month = model.month ?? monthOf(now)
		const occurrences = occurrencesIn(AsyncResult.getOrElse(h.queries.events, () => []), month)
		const records = occurrences.map(recordOf)
		const opened = model.opened === null ? undefined : occurrences.find((o) => o.id === model.opened)
		const line = (label: string, value: string) =>
			h.view.key(label).style(s.line).prop("accessible", true).prop("accessibilityLabel", `${label}: ${value}`).children(
				h.text.style(s.label).children(label),
				h.text.style(s.value).children(value),
			)
		return h.view.style(s.screen).prop("testID", "calendar-screen").children(
			h.scroll.style(s.screen).contentContainerStyle(s.content).children(
			Calendar(h, {
				key: "calendar",
				props: { label: "Your calendar", records, fields: eventFields, chip: ["where"], month, today: wallTime(millis(now), timeZone).date, weekStart: 1, outcomes: model.outcomes },
				onEmit: {
					RequestedMonth: ({ month }) => AgendaMessage.PickedMonth({ month }),
					RequestedEdit: ({ request, item, value }) => AgendaMessage.RequestedMove({ request, item, value: typeof value === "string" ? value : "" }),
					RequestedOpen: ({ item }) => AgendaMessage.OpenedEvent({ item }),
					RequestedCreate: () => undefined,
				},
			}),
			),
			h.view.children(Sheet(h, {
				open: opened !== undefined,
				title: opened?.title ?? "",
				onOpenChange: (open) => (open ? undefined : AgendaMessage.OpenedEvent({ item: null })),
				children: opened === undefined ? h.view : h.view.style(s.details).prop("testID", "event-details").children(
					line("When", opened.allDay === true ? `${dateOf(opened.start.slice(0, 10))}, all day` : `${dayOf(opened.start)}, ${spanOf(opened.start, opened.end)}`),
					opened.location !== undefined && line("Where", opened.location),
					opened.video !== undefined && line("Video", opened.video),
					opened.repeats === true && line("Repeats", "Yes"),
				),
			})),
		)
	},
})

/** Your events in the weeks a month shows, a week either side. */
const occurrencesIn = (events: ReadonlyArray<ScheduleEvent>, month: string) => {
	const first = `${month}-01` as IsoDate
	return expandEvents(events.filter((e) => e.calendar === me), `${addDays(first, -7)}T00:00:00Z`, `${addDays(first, 42)}T00:00:00Z`)
}
