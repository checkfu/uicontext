import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { addDays, IsoDate, IsoTime, wallTime, zonedInstant } from "../../../../dates/DateMath.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import type { Item, Property } from "../../../../domain/Record.ts"
import { Button } from "../../../../native/Button.ts"
import { Calendar } from "../../../../native/Calendar.ts"
import { Menu } from "../../../../native/Menu.ts"
import { only } from "../../../../Emit.ts"
import { TimeGrid } from "../../../../native/TimeGrid.ts"
import { Dialog } from "../../../../native/Dialog.ts"
import { DatePicker } from "../../../../native/DatePicker.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { TimePicker } from "../../../../native/TimePicker.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { GroupedRow, GroupedSection } from "../../../../native/GroupedList.ts"
import type { IconName } from "../../../../native/Icon.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { draftOf, draftProblems, EventDraft, eventFromDraft, RepeatChoice } from "../../../../schedule/EventDraft.ts"
import { eventOf, expandEvents, millis, type Occurrence, ScheduleEvent, SeriesScope } from "../../../../schedule/Events.ts"
import { me, timeZone } from "../../domain/Scheduling.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { Chip } from "../../../../native/Chip.ts"
import { ListEvents } from "../../queries/ListEvents.ts"
import { reasonOf } from "../commands.ts"
import { dateOf, dayOf, spanOf } from "../time.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { MoveEvent, RemoveOccurrence, SaveOccurrence, ScheduleMeeting } from "../../writes.ts"

// Your calendar on a phone: the month with a dot for each event and the picked day's events under
// it, or a day or a week of hours, with a second time zone beside them if you pick one. Tap an
// event for its details, where you can edit or delete it; in the month, hold it, then tap a day to
// move it there at the same time. New event, a tap on an empty day's add or on an empty hour opens
// the editor. A change to a repeating event asks which days it's for, and Undo puts any change back.

const AgendaMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedMonth: { month: Schema.String },
	PickedView: { view: Schema.String },
	PickedDate: { date: IsoDate },
	PickedSecondZone: { zone: Schema.String },
	ToggledPerson: { person: Schema.String },
	OpenedEvent: { item: Schema.NullOr(Schema.String) },
	RequestedMove: { request: Schema.String, item: Schema.String, value: Schema.String },
	SucceededMove: { request: Schema.String, key: Schema.String, title: Schema.String },
	FailedMove: { request: Schema.String, reason: Schema.String },
	/** a new event on this day ("2026-12-09") or at this time ("2026-12-09T14:00"), or the next free half hour today */
	RequestedNew: { day: Schema.NullOr(Schema.String) },
	PressedEdit: {},
	PressedDelete: {},
	ChangedDraft: { patch: Schema.Struct({ title: Schema.optional(Schema.String), allDay: Schema.optional(Schema.Boolean), location: Schema.optional(Schema.String), repeat: Schema.optional(RepeatChoice) }) },
	PickedDay: { value: Schema.NullOr(IsoDate) },
	PickedTime: { edge: Schema.Literals(["start", "end"]), value: Schema.NullOr(IsoTime) },
	PressedSave: {},
	ClosedEditor: {},
	PickedScope: { scope: SeriesScope },
	ClosedScope: {},
	SucceededSave: { key: Schema.NullOr(Schema.String), title: Schema.String, isNew: Schema.Boolean },
	SucceededRemove: { key: Schema.String, title: Schema.String },
	FailedChange: { reason: Schema.String },
})

const Editing = Schema.Struct({
	draft: EventDraft,
	base: ScheduleEvent,
	/** one time of a repeating event; saving asks which days */
	occurrence: Schema.NullOr(Schema.String),
	isNew: Schema.Boolean,
	tried: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
})

/** A change to a repeating event, waiting on "this one, following, or all?". */
const Asking = Schema.Struct({ _tag: Schema.Literals(["Save", "Remove"]), occurrence: Schema.String, title: Schema.String, event: Schema.NullOr(ScheduleEvent) })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingTop: t.space.md, paddingBottom: t.space.xxl },
	details: { gap: t.space.lg },
	form: { gap: t.space.md },
	times: { flexDirection: "row", gap: t.space.sm },
	half: { flex: 1, minWidth: 0 },
	error: { ...t.type.meta, color: t.color.danger },
	bar: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingStart: t.space.lg, paddingEnd: t.space.lg, paddingTop: t.space.sm },
	people: { flex: 1, minWidth: 0 },
	peopleRow: { flexDirection: "row", gap: t.space.xs },
	views: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingStart: t.space.lg, paddingEnd: t.space.sm, paddingTop: t.space.sm },
	viewSwitch: { flex: 1, minWidth: 0 },
} as const))

/** The next half hour from now, in the team's zone: "2026-12-03T10:30". */
const nextHalfHour = (now: string) => {
	const at = wallTime(millis(now) + 30 * 60_000, timeZone)
	const minutes = Number(at.time.slice(3, 5)) < 30 ? "00" : "30"
	return `${at.date}T${at.time.slice(0, 2)}:${minutes}`
}

/** A new event: half an hour from `start`, a wall time in the team's zone, on your calendar. */
const blank = (start: string, seq: number): ScheduleEvent => {
	const at = zonedInstant(start.slice(0, 10) as IsoDate, start.slice(11, 16) as IsoTime, timeZone).epochMillis
	return { id: `draft-agenda-${seq}`, title: "", start: new Date(at).toISOString(), end: new Date(at + 30 * 60_000).toISOString(), timeZone, calendar: me }
}

const scopeWords: ReadonlyArray<{ readonly scope: SeriesScope; readonly label: string }> = [
	{ scope: "this", label: "This event" },
	{ scope: "following", label: "This and following events" },
	{ scope: "all", label: "All events" },
]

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

/** The day the hours show: the picked one, else today in the team's zone. */
const dateShown = (model: { readonly date: IsoDate | null }, now: string): IsoDate => model.date ?? wallTime(millis(now), timeZone).date

/** The month whose events are loaded: the month view's, or the one the hours are in. */
const monthShown = (model: { readonly view: string; readonly month: string | null; readonly date: IsoDate | null }, now: string) =>
	model.view === "month" ? (model.month ?? monthOf(now)) : dateShown(model, now).slice(0, 7)

/** "London" for Europe/London. */
const cityOf = (zone: string) => zone.split("/").at(-1)!.replaceAll("_", " ")

/** The new times for an occurrence moved to `value` ("2026-12-09T09:30"): the same length, in the team's zone. */
const movedTimes = (o: Occurrence, value: string) => {
	const [date = "", time = "00:00"] = value.split("T")
	const start = zonedInstant(date as IsoDate, time as IsoTime, timeZone).epochMillis
	return { start: new Date(start).toISOString(), end: new Date(start + millis(o.end) - millis(o.start)).toISOString() }
}

export const Agenda = Native.component({
	name: "SchedulingAgenda",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({
		/** the month view's month; the hours follow `date` */
		month: Schema.NullOr(Schema.String),
		view: Schema.Literals(["day", "week", "month"]),
		/** a day the hours show; today until one is picked */
		date: Schema.NullOr(IsoDate),
		/** a second zone beside the hours */
		secondZone: Schema.NullOr(Schema.String),
		outcomes: Schema.Array(Outcome),
		opened: Schema.NullOr(Schema.String),
		editing: Schema.NullOr(Editing),
		asking: Schema.NullOr(Asking),
		seq: Schema.Number,
		/** whose calendars show: yours, and anyone added */
		people: Schema.Array(Schema.String),
	}),
	message: AgendaMessage,
	reads: { theme: themeSource },
	queries: { events: { query: ListEvents, args: () => ({}) }, people: { query: ListPeople, args: () => ({}) } },
}).make({
	init: () => ({ month: null, view: "month", date: null, secondZone: null, outcomes: [], opened: null, editing: null, asking: null, seq: 0, people: [me] }),
	update: {
		PressedRetry: ($) => $.run(ReloadScheduling.make()),
		PickedMonth: ($, { month }) => $.evolve({ month }),
		// the hours open on the month's picked day, and the month on the hours' day
		PickedView: ($, { view }) =>
			view === "day" || view === "week" || view === "month"
				? $.evolve({ view, opened: null, ...(view === "month" && $.model.date !== null ? { month: $.model.date.slice(0, 7) } : {}) })
				: $.model,
		PickedDate: ($, { date }) => $.evolve({ date }),
		PickedSecondZone: ($, { zone }) => $.evolve({ secondZone: zone === "none" ? null : zone }),
		// your own calendar always shows
		ToggledPerson: ($, { person }) => (person === me ? $.model : $.evolve({ people: (list) => (list.includes(person) ? list.filter((p) => p !== person) : [...list, person]) })),
		OpenedEvent: ($, { item }) => $.evolve({ opened: item }),
		RequestedMove: ($, { request, item, value }) => {
			const events = AsyncResult.getOrElse($.queries.events, () => [])
			const o = occurrencesIn(events, monthShown($.model, $.props.now), $.model.people).find((x) => x.id === item)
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
		RequestedNew: ($, { day }) => {
			const start = day === null ? nextHalfHour($.props.now) : day.length > 10 ? day.slice(0, 16) : `${day.slice(0, 10)}T09:00`
			const base = blank(start, $.model.seq)
			return $.evolve({ seq: (n) => n + 1, opened: null, editing: { draft: draftOf(base), base, occurrence: null, isNew: true, tried: false, error: null } })
		},
		// a repeat's editor shows this day's times; saving asks which days
		PressedEdit: ($) => {
			const events = AsyncResult.getOrElse($.queries.events, () => [])
			const o = occurrencesIn(events, monthShown($.model, $.props.now), $.model.people).find((x) => x.id === $.model.opened)
			const event = o === undefined ? undefined : eventOf(events, o.id)
			if (o === undefined || event === undefined) return $.model
			const repeats = o.repeats === true && o.date !== undefined
			const base = repeats ? { ...event, start: o.start, end: o.end } : event
			return $.evolve({ opened: null, editing: { draft: draftOf(base), base, occurrence: repeats ? o.id : null, isNew: false, tried: false, error: null } })
		},
		PressedDelete: ($) => {
			const events = AsyncResult.getOrElse($.queries.events, () => [])
			const o = occurrencesIn(events, monthShown($.model, $.props.now), $.model.people).find((x) => x.id === $.model.opened)
			if (o === undefined) return $.model
			if (o.repeats === true && o.date !== undefined) return $.evolve({ opened: null, asking: { _tag: "Remove", occurrence: o.id, title: o.title, event: null } })
			return $.evolve({ opened: null }).run(removeOf(o.id, "this", o.title))
		},
		ChangedDraft: ($, { patch }) => {
			const e = $.model.editing
			if (e === null) return $.model
			const draft = { ...e.draft, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) }
			// an all-day event is on its days; a timed one keeps its clock times
			return $.evolve({ editing: { ...e, draft } })
		},
		// the end moves with the start's day: an event on a phone is on one day
		PickedDay: ($, { value }) => {
			const e = $.model.editing
			if (e === null || value === null) return $.model
			return $.evolve({ editing: { ...e, draft: { ...e.draft, start: `${value}${e.draft.start.slice(10)}`, end: `${value}${e.draft.end.slice(10)}` } } })
		},
		PickedTime: ($, { edge, value }) => {
			const e = $.model.editing
			if (e === null || value === null) return $.model
			const d = e.draft
			const at = (iso: string) => `${iso.slice(0, 10)}T${value.slice(0, 5)}`
			// moving the start keeps the length, as a calendar does
			if (edge === "start") {
				const length = Date.parse(`${d.end}:00Z`) - Date.parse(`${d.start}:00Z`)
				const start = at(d.start)
				const end = new Date(Date.parse(`${start}:00Z`) + Math.max(length, 15 * 60_000)).toISOString().slice(0, 16)
				return $.evolve({ editing: { ...e, draft: { ...d, start, end } } })
			}
			return $.evolve({ editing: { ...e, draft: { ...d, end: at(d.start) } } })
		},
		PressedSave: ($) => {
			const e = $.model.editing
			if (e === null) return $.model
			if (Object.keys(draftProblems(e.draft)).length > 0) return $.evolve({ editing: { ...e, tried: true } })
			const event = eventFromDraft(e.draft, e.base, [])
			if (e.occurrence !== null) return $.evolve({ editing: null, asking: { _tag: "Save", occurrence: e.occurrence, title: event.title, event } })
			return $.evolve({ editing: { ...e, error: null } }).run(
				ScheduleMeeting.make({ event }).pipe(Command.match({
					onSuccess: (saved) => AgendaMessage.SucceededSave({ key: null, title: saved.title, isNew: e.isNew }),
					onFailure: (err) => AgendaMessage.FailedChange({ reason: err.reason }),
				})),
			)
		},
		ClosedEditor: ($) => $.evolve({ editing: null }),
		PickedScope: ($, { scope }) => {
			const a = $.model.asking
			if (a === null) return $.model
			const closed = $.evolve({ asking: null })
			if (a._tag === "Remove" || a.event === null) return closed.run(removeOf(a.occurrence, scope, a.title))
			return closed.run(SaveOccurrence.make({ occurrence: a.occurrence, event: a.event, scope }).pipe(Command.match({
				onSuccess: (key) => AgendaMessage.SucceededSave({ key, title: a.title, isNew: false }),
				onFailure: (err) => AgendaMessage.FailedChange({ reason: reasonOf(err) }),
			})))
		},
		ClosedScope: ($) => $.evolve({ asking: null }),
		SucceededSave: ($, { key, title, isNew }) =>
			$.evolve({ editing: null }).send(ToastProvider, showToast({ id: key === null ? `saved:${$.model.seq}` : `moved:${key}`, title: isNew ? `Added ${title}` : `Saved ${title}`, variant: "success" })),
		SucceededRemove: ($, { key, title }) => $.send(ToastProvider, showToast({ id: `moved:${key}`, title: `Deleted ${title}`, variant: "success" })),
		// the editor keeps what was typed, and says why; a delete says so in a toast
		FailedChange: ($, { reason }) => {
			const e = $.model.editing
			return e === null
				? $.evolve({ seq: (n) => n + 1 }).send(ToastProvider, showToast({ id: `failed:${$.model.seq}`, title: "Couldn't change it", description: reason, variant: "danger" }))
				: $.evolve({ editing: { ...e, error: reason } })
		},
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.events)) return h.view.style(s.screen).children(QueryView(h, h.queries.events, { label: "Loading your calendar", fill: true, retry: AgendaMessage.PressedRetry(), ready: () => null }))
		const now = h.props.now
		const month = model.month ?? monthOf(now)
		const occurrences = occurrencesIn(AsyncResult.getOrElse(h.queries.events, () => []), monthShown(model, now), model.people)
		const people = AsyncResult.getOrElse(h.queries.people, () => [])
		const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? id
		const records = occurrences.map(recordOf)
		const opened = model.opened === null ? undefined : occurrences.find((o) => o.id === model.opened)
		// a fact about the event, its icon naming what it is
		const line = (label: string, value: string, icon: IconName) => GroupedRow(h, { key: label, label: value, icon, accessibilityLabel: `${label}: ${value}` })
		const editing = model.editing
		const problems = editing === null || !editing.tried ? {} : draftProblems(editing.draft)
		const today = wallTime(millis(now), timeZone).date
		// the team's other zones, for the hours' second column
		const zones = [...new Set(people.map((p) => p.timeZone))].filter((zone) => zone !== timeZone)
		return h.view.style(s.screen).prop("testID", "calendar-screen").children(
			h.view.style(s.bar).children(
				h.scroll.horizontal(true).style(s.people).prop("showsHorizontalScrollIndicator", false).contentContainerStyle(s.peopleRow).prop("accessibilityLabel", "Calendars").children(
					people.map((p) => h.view.key(p.id).children(Chip(h, {
						label: p.id === me ? "You" : p.name.split(" ")[0]!, selected: model.people.includes(p.id),
						onPress: AgendaMessage.ToggledPerson({ person: p.id }), testID: `calendar-${p.id}`,
					}))),
				),
				Button(h, { label: "New event", size: "sm", icon: h.text.children("+"), onPress: AgendaMessage.RequestedNew({ day: null }), testID: "new-event" }),
			),
			h.view.style(s.views).children(
				h.view.style(s.viewSwitch).children(SegmentedControl(h, {
					key: "view",
					label: "View",
					value: model.view,
					fullWidth: true,
					options: [{ value: "day", label: "Day" }, { value: "week", label: "Week" }, { value: "month", label: "Month" }],
					onChange: (view) => AgendaMessage.PickedView({ view }),
				})),
				model.view !== "month" && Menu(h, {
					key: "zone",
					props: {
						label: model.secondZone === null ? "Second time zone" : `Second time zone: ${cityOf(model.secondZone)}`,
						title: "Second time zone",
						iconOnly: true,
						icon: "globe",
						emphasis: "ghost",
						entries: [{
							_tag: "Radio", group: "zone", value: model.secondZone ?? "none",
							options: [{ value: "none", label: "None" }, ...zones.map((zone) => ({ value: zone, label: cityOf(zone) }))],
						}],
					},
					onEmit: only({ RequestedPickRadio: ({ value }) => AgendaMessage.PickedSecondZone({ zone: value }) }),
				}),
			),
			model.view === "month"
				? h.scroll.key("month").style(s.screen).contentContainerStyle(s.content).children(
					Calendar(h, {
						key: "calendar",
						props: { label: "Your calendar", records, fields: eventFields, chip: ["where"], month, today, weekStart: 1, outcomes: model.outcomes },
						onEmit: {
							RequestedMonth: ({ month }) => AgendaMessage.PickedMonth({ month }),
							RequestedEdit: ({ request, item, value }) => AgendaMessage.RequestedMove({ request, item, value: typeof value === "string" ? value : "" }),
							RequestedOpen: ({ item }) => AgendaMessage.OpenedEvent({ item }),
							RequestedCreate: ({ values }) => AgendaMessage.RequestedNew({ day: typeof values?.["start"] === "string" ? values["start"] : null }),
						},
					}),
				)
				: h.view.key("hours").style(s.screen).children(TimeGrid(h, {
					label: "Your calendar",
					occurrences,
					date: dateShown(model, now),
					view: model.view,
					timeZone,
					...(model.secondZone === null ? {} : { secondZone: model.secondZone }),
					now,
					weekStart: 1,
					selected: model.opened,
					onOpen: (item) => AgendaMessage.OpenedEvent({ item }),
					onCreate: (start) => AgendaMessage.RequestedNew({ day: (({ date, time }) => `${date}T${time.slice(0, 5)}`)(wallTime(millis(start), timeZone)) }),
					onDate: (date) => AgendaMessage.PickedDate({ date }),
					testID: "time-grid",
				})),
			h.view.children(Sheet(h, {
				open: opened !== undefined,
				title: opened?.title ?? "",
				onOpenChange: (open) => (open ? undefined : AgendaMessage.OpenedEvent({ item: null })),
				// inset groups, as the system's event sheets are: what and where, then what changes it
				ground: "grouped",
				children: opened === undefined ? h.view : h.view.style(s.details).prop("testID", "event-details").children(
					GroupedSection(h, { key: "about", icons: true, rows: [
						line("When", opened.allDay === true ? `${dateOf(opened.start.slice(0, 10))}, all day` : `${dayOf(opened.start)}, ${spanOf(opened.start, opened.end)}`, "clock"),
						opened.location !== undefined && line("Where", opened.location, "building"),
						opened.video !== undefined && GroupedRow(h, { key: "video", label: "Video call", detail: opened.video, icon: "video" }),
						opened.repeats === true && GroupedRow(h, { key: "repeats", label: "Repeats", icon: "calendar" }),
						opened.calendar !== undefined && opened.calendar !== me && line("Calendar", nameOf(opened.calendar), "person"),
					] }),
					// someone else's events are theirs to change
					opened.locked === undefined && opened.calendar === me && GroupedSection(h, { key: "change", rows: [
						GroupedRow(h, { key: "edit", label: "Edit event", role: "button", tone: "accent", onPress: AgendaMessage.PressedEdit(), testID: "edit-event" }),
						GroupedRow(h, { key: "delete", label: "Delete event", role: "button", tone: "danger", onPress: AgendaMessage.PressedDelete(), testID: "delete-event" }),
					] }),
				),
			})),
			h.view.children(Sheet(h, {
				key: "editor",
				open: editing !== null,
				title: editing === null ? "" : editing.isNew ? "New event" : "Edit event",
				onOpenChange: (open) => (open ? undefined : AgendaMessage.ClosedEditor()),
				children: editing === null ? h.view : h.view.style(s.form).children(
					TextField(h, { key: "title", label: "Title", value: editing.draft.title, onChange: (title) => AgendaMessage.ChangedDraft({ patch: { title } }), ...(problems.title === undefined ? {} : { error: problems.title }), testID: "event-title" }),
					Switch(h, { key: "all-day", label: "All day", checked: editing.draft.allDay, onToggle: (allDay) => AgendaMessage.ChangedDraft({ patch: { allDay } }) }),
					DatePicker(h, { key: "day", props: { label: "Day", clearable: false, value: editing.draft.start.slice(0, 10) as IsoDate, today }, onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => AgendaMessage.PickedDay({ value }) } }),
					!editing.draft.allDay && h.view.style(s.times).children(
						h.view.style(s.half).children(TimePicker(h, { key: "start", props: { label: "Starts", required: true, value: editing.draft.start.slice(11, 16) as IsoTime, step: 15 }, onEmit: { RequestedChange: ({ value }) => AgendaMessage.PickedTime({ edge: "start", value }) } })),
						h.view.style(s.half).children(TimePicker(h, { key: "end", props: { label: "Ends", required: true, value: editing.draft.end.slice(11, 16) as IsoTime, step: 15, error: problems.end ?? null }, onEmit: { RequestedChange: ({ value }) => AgendaMessage.PickedTime({ edge: "end", value }) } })),
					),
					TextField(h, { key: "where", label: "Where", optional: true, value: editing.draft.location, onChange: (location) => AgendaMessage.ChangedDraft({ patch: { location } }) }),
					// a repeat set in the browser that these four can't show keeps its own choice
					(editing.draft.repeat === "none" || editing.draft.repeat === "daily" || editing.draft.repeat === "weekly" || editing.draft.repeat === "monthly") && SegmentedControl(h, {
						key: "repeat",
						label: "Repeats",
						value: editing.draft.repeat,
						options: [{ value: "none", label: "Once" }, { value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }],
						onChange: (repeat) => AgendaMessage.ChangedDraft({ patch: { repeat: Schema.is(RepeatChoice)(repeat) ? repeat : "none" } }),
					}),
					editing.error !== null && h.text.style(s.error).prop("role", "alert").children(editing.error),
				),
				footer: [
					Button(h, { label: "Cancel", emphasis: "ghost", onPress: AgendaMessage.ClosedEditor() }).key("cancel"),
					Button(h, { label: editing?.isNew === true ? "Add event" : "Save", tone: "accent", onPress: AgendaMessage.PressedSave(), testID: "save-event" }).key("save"),
				],
			})),
			Dialog(h, {
				key: "scope",
				open: model.asking !== null,
				title: model.asking?._tag === "Remove" ? `Delete ${model.asking.title}?` : "Save changes to a repeating event?",
				onOpenChange: (open) => (open ? undefined : AgendaMessage.ClosedScope()),
				children: [h.view.style(s.form).children(...scopeWords.map((w) => Button(h, { label: w.label, onPress: AgendaMessage.PickedScope({ scope: w.scope }) }).key(w.scope)))],
				footer: [Button(h, { label: "Cancel", emphasis: "ghost", onPress: AgendaMessage.ClosedScope() }).key("cancel")],
			}),
		)
	},
})

/** Deletes an event, or the days of a repeat `scope` names, with Undo. */
const removeOf = (occurrence: string, scope: SeriesScope, title: string) =>
	RemoveOccurrence.make({ occurrence, scope }).pipe(Command.match({
		onSuccess: (key) => AgendaMessage.SucceededRemove({ key, title }),
		onFailure: (err) => AgendaMessage.FailedChange({ reason: reasonOf(err) }),
	}))

/** The events of the calendars shown in the weeks a month shows, a week either side. */
const occurrencesIn = (events: ReadonlyArray<ScheduleEvent>, month: string, people: ReadonlyArray<string>) => {
	const first = `${month}-01` as IsoDate
	return expandEvents(events.filter((e) => e.calendar !== undefined && people.includes(e.calendar)), `${addDays(first, -7)}T00:00:00Z`, `${addDays(first, 42)}T00:00:00Z`)
}
