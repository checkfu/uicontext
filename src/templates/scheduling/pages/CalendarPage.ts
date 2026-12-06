import { Command, Component, Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../agent/Agent.ts"
import { Button, buttonStyle } from "../../../Button.ts"
import { Checkbox } from "../../../Checkbox.ts"
import { addDays, addMonths, epochDay, firstDayOfWeek, IsoDate, isoInstant, wallTime, zonedInstant } from "../../../dates/DateMath.ts"
import { accepted, Outcome, pending, refused } from "../../../domain/Outcome.ts"
import { Value } from "../../../domain/Record.ts"
import { Calendar } from "../../../Calendar.ts"
import { QueryView } from "../../../QueryView.ts"
import { EmptyState } from "../../../States.ts"
import { Dialog } from "../../../Dialog.ts"
import { Popover, PopoverTrigger } from "../../../Popover.ts"
import { Agenda } from "../../../schedule/Agenda.ts"
import { EventEditor, EventPopover } from "../../../schedule/EventDetails.ts"
import { eventOf, expandEvents, millis, type Occurrence, ScheduleEvent, SeriesScope, seriesScopeLabels } from "../../../schedule/Events.ts"
import { monthRecords, movedToDay } from "../../../schedule/Month.ts"
import { daysOf, periodDays, periodTitle, TimeGrid, TimeGridView } from "../../../schedule/TimeGrid.ts"
import { SegmentedControl } from "../../../SegmentedControl.ts"
import { sx } from "../../../Sx.ts"
import { showToast, ToastProvider } from "../../../Toast.ts"
import { TimeZonePicker } from "../../../TimeZonePicker.ts"
import { choice, color, corner, density, font, space, stroke } from "../../../tokens.stylex.ts"
import { frame, FrameIcon } from "../../../AppFrame.ts"
import { TrackWidth } from "../../shared/width.ts"
import { CalendarTag, me, type Person, timeZone } from "../domain/Scheduling.ts"
import type { Availability } from "../../../schedule/Availability.ts"
import { ListAvailability } from "../queries/ListAvailability.ts"
import { ListEvents } from "../queries/ListEvents.ts"
import { ListPeople } from "../queries/ListPeople.ts"
import { ReloadScheduling } from "../queries/ReloadScheduling.ts"
import { SchedulingRoute, SIDEBAR } from "../routes.ts"
import { Scheduling, SchedulingLive } from "../services/Scheduling.ts"
import { iconStroke } from "../../../IconStroke.ts"
import { pageKeys } from "../../../PageKeys.ts"
import { formatTime } from "../../../domain/Time.ts"
import { SidebarButton } from "../../../AppShell.ts"
import { only } from "../../../Emit.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// `/`: the team calendar. A week of hours by default, or a day, a month or an agenda; whose
// calendars show is picked in People, with a second time zone beside the hours when the team is
// spread out. Drag to add, move and resize, or use the keys; every change shows at once and offers
// Undo (or Ctrl+Z). An event opens its details beside it; Edit opens the whole event, and New event
// (or C) starts one on the next free half hour.

export const CalendarView = Schema.Literals(["day", "week", "month", "agenda"])
export type CalendarView = typeof CalendarView.Type

export const CalendarPageMessage = UiSchema.TaggedEnum({
	ChangedWidth: { wide: Schema.Boolean },
	ChoseDate: { date: Schema.String },
	PickedView: { view: Schema.String },
	ToggledPerson: { person: Schema.String, checked: Schema.Boolean },
	ToggledPeople: { open: Schema.Boolean },
	ToggledSecondZone: { checked: Schema.Boolean },
	PickedSecondZone: { zone: Schema.String },
	RequestedNewEvent: {},
	RequestedCreateGrid: { start: Schema.String, end: Schema.String, allDay: Schema.Boolean },
	RequestedChangeGrid: { request: Schema.String, occurrence: Schema.String, start: Schema.String, end: Schema.String, previous: Schema.Struct({ start: Schema.String, end: Schema.String }) },
	RequestedDeleteGrid: { occurrence: Schema.String },
	RequestedOpenEvent: { occurrence: Schema.String },
	RequestedEditMonth: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	ClosedDetails: {},
	ClickedEditEvent: {},
	ClickedDeleteOccurrence: {},
	SavedEvent: { event: ScheduleEvent },
	ClosedEditor: {},
	RequestedDeleteSeries: { event: Schema.String },
	/** the answer to "this event, this and following, or all?" */
	PickedScope: { scope: SeriesScope },
	ClosedScope: {},
	SucceededSaveEvent: { title: Schema.String, isNew: Schema.Boolean, key: Schema.NullOr(Schema.String) },
	FailedSaveEvent: { reason: Schema.String },
	SucceededMoveEvent: { request: Schema.String, key: Schema.String, title: Schema.String },
	FailedMoveEvent: { request: Schema.String, reason: Schema.String },
	SucceededRemoveEvent: { key: Schema.String, title: Schema.String },
	FailedRemoveEvent: { reason: Schema.String },
	PressedUndoKey: {},
	CompletedUndo: {},
	ClickedRetry: {},
})
type CalendarPageMessage = typeof CalendarPageMessage.Type

const refusal = (error: { readonly _tag: string; readonly reason?: string }) => (error._tag === "SchedulingRefused" && error.reason !== undefined ? error.reason : "This event no longer exists.")

/** Saves the editor's event: a new or one-off event whole, or one occurrence of a repeat for `scope`. */
export class SaveEvent extends Command.Service<SaveEvent>()("scheduling/SaveEvent", {
	args: { event: ScheduleEvent, isNew: Schema.Boolean, occurrence: Schema.NullOr(Schema.String), scope: SeriesScope },
	success: CalendarPageMessage,
	invalidates: () => [CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ event, isNew, occurrence, scope }) =>
		occurrence === null
			? s.saveEvent(event).pipe(Effect.match({
				onSuccess: (saved) => CalendarPageMessage.SucceededSaveEvent({ title: saved.title, isNew, key: null }),
				onFailure: ({ reason }) => CalendarPageMessage.FailedSaveEvent({ reason }),
			}))
			: s.saveOccurrence(occurrence, event, scope).pipe(Effect.match({
				onSuccess: (key) => CalendarPageMessage.SucceededSaveEvent({ title: event.title, isNew, key }),
				onFailure: (error) => CalendarPageMessage.FailedSaveEvent({ reason: refusal(error) }),
			}))))
}

export class MoveEvent extends Command.Service<MoveEvent>()("scheduling/MoveEvent", {
	args: { request: Schema.String, occurrence: Schema.String, title: Schema.String, start: Schema.String, end: Schema.String, scope: SeriesScope },
	success: CalendarPageMessage,
	mode: "queue",
	invalidates: () => [CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ request, occurrence, title, start, end, scope }) =>
		s.moveOccurrence(occurrence, start, end, scope).pipe(Effect.match({
			onSuccess: (key) => CalendarPageMessage.SucceededMoveEvent({ request, key, title }),
			onFailure: (error) => CalendarPageMessage.FailedMoveEvent({ request, reason: refusal(error) }),
		}))))
}

export class RemoveEvent extends Command.Service<RemoveEvent>()("scheduling/RemoveEvent", {
	args: { occurrence: Schema.String, scope: SeriesScope, title: Schema.String },
	success: CalendarPageMessage,
	invalidates: () => [CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ occurrence, scope, title }) =>
		s.removeOccurrence(occurrence, scope).pipe(Effect.match({
			onSuccess: (key) => CalendarPageMessage.SucceededRemoveEvent({ key, title }),
			onFailure: (error) => CalendarPageMessage.FailedRemoveEvent({ reason: refusal(error) }),
		}))))
}

/** Puts back what a change replaced: Ctrl+Z. */
export class UndoChange extends Command.Service<UndoChange>()("scheduling/UndoChange", {
	args: { key: Schema.String },
	success: CalendarPageMessage,
	invalidates: () => [CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ key }) => s.undo(key).pipe(Effect.ignore, Effect.as(CalendarPageMessage.CompletedUndo()))))
}

const Editing = Schema.Struct({
	initial: ScheduleEvent,
	isNew: Schema.Boolean,
	/** the occurrence of a repeat being edited, whose times the editor shows */
	occurrence: Schema.NullOr(Schema.String),
	key: Schema.Number,
	error: Schema.NullOr(Schema.String),
})

/** A change to a repeating event, waiting for "this, following or all". */
const Asking = Schema.Union([
	Schema.TaggedStruct("Move", { request: Schema.String, occurrence: Schema.String, title: Schema.String, start: Schema.String, end: Schema.String }),
	Schema.TaggedStruct("Remove", { occurrence: Schema.String, title: Schema.String }),
	Schema.TaggedStruct("Save", { occurrence: Schema.String, event: ScheduleEvent }),
])
type Asking = typeof Asking.Type

const CalendarPageModel = Schema.Struct({
	date: IsoDate,
	view: CalendarView,
	/** whose calendars show */
	people: Schema.Array(Schema.String),
	peopleOpen: Schema.Boolean,
	secondZone: Schema.NullOr(Schema.String),
	selected: Schema.NullOr(Schema.String),
	editing: Schema.NullOr(Editing),
	asking: Schema.NullOr(Asking),
	opened: Schema.Number,
	outcomes: Schema.Array(Outcome),
	/** changes that can be undone, newest last */
	undo: Schema.Array(Schema.String),
	/** at least 600px wide; null until measured, when CSS picks */
	wide: Schema.NullOr(Schema.Boolean),
})
type CalendarPageModel = typeof CalendarPageModel.Type

const CalendarPageAgent = Agent.contract({
	component: "CalendarPage",
	message: CalendarPageMessage,
	id: () => "scheduling-calendar",
	label: () => "Team calendar",
	snapshot: {
		schema: Schema.Struct({ date: Schema.String, view: Schema.String, people: Schema.Array(Schema.String), selected: Schema.NullOr(Schema.String), editing: Schema.Boolean }),
		from: (model: CalendarPageModel) => ({ date: model.date, view: model.view, people: model.people, selected: model.selected, editing: model.editing !== null }),
	},
	actions: {
		ChoseDate: { description: 'Show the period around a day, "YYYY-MM-DD"' },
		PickedView: { description: "Show a day, the week, the month or an agenda" },
		ToggledPerson: { description: "Show or hide a person's calendar by their id: esther, priya, sofia, kenji or diego" },
		RequestedOpenEvent: { description: "Open an event's details by its occurrence id" },
		RequestedNewEvent: { description: "Start a new event on the next free half hour; the editor opens" },
	},
})

const narrow = "@container (max-width: 640px)"
const styles = stylex.create({
	page: { position: "relative" },
	bar: {
		display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, flexShrink: 0, minBlockSize: density.header, paddingBlock: space.sm,
		paddingInline: { default: space.xl, [narrow]: space.md }, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line,
	},
	// the sidebar's button (a phone's) and the title: a row of their own on a phone
	lead: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, marginInlineEnd: "auto", order: { default: 0, [narrow]: -1 }, flexBasis: { default: "auto", [narrow]: "100%" } },
	title: { margin: 0, minWidth: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: "-0.01em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
	nav: { display: "inline-flex", alignItems: "center", gap: space.xxs },
	views: { minInlineSize: { default: 280, [narrow]: 0 }, flexGrow: { default: 0, [narrow]: 1 } },
	body: { display: "flex", flexDirection: "column", flexGrow: 1, minBlockSize: 0, overflow: "auto", overscrollBehavior: "contain" },
	monthBody: { display: "flex", flexDirection: "column", flexGrow: 1, minBlockSize: 0, overflowY: "auto", overscrollBehavior: "contain" },
	people: { display: "grid", gap: space.xs, padding: space.sm, minInlineSize: 240 },
	peopleHead: { margin: 0, paddingInline: space.xs, paddingBlock: space.xs, fontSize: font.xs, fontWeight: 600, color: color.muted },
	person: { display: "flex", alignItems: "center", gap: space.sm, minBlockSize: 32, paddingInline: space.xs, fontSize: font.sm },
	dot: { inlineSize: 8, blockSize: 8, borderRadius: corner.pill, flexShrink: 0 },
	zone: { fontSize: font.xs, color: color.faint, marginInlineStart: "auto", whiteSpace: "nowrap" },
	divider: { blockSize: 1, backgroundColor: color.line, marginBlock: space.xs },
	label: { display: { default: "inline", [narrow]: "none" } },
	wideOnly: { display: { default: "inline", "@container (max-width: 599px)": "none" } },
	phoneOnly: { display: { default: "none", "@container (max-width: 599px)": "inline" } },
	gone: { display: "none" },
	scopes: { display: "grid", gap: space.sm, paddingInline: space.xxl, paddingBlockEnd: space.md },
	scope: { justifyContent: "start", inlineSize: "100%" },
})

const dots = stylex.create({
	gray: { backgroundColor: choice.gray }, red: { backgroundColor: choice.red }, orange: { backgroundColor: choice.orange }, yellow: { backgroundColor: choice.yellow },
	green: { backgroundColor: choice.green }, blue: { backgroundColor: choice.blue }, indigo: { backgroundColor: choice.indigo }, purple: { backgroundColor: choice.purple },
})

const chevron = (d: string) => <M>(h: Html.H<M>) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "16", height: "16", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w160) }).children(h.path.attrs({ d }))
const previousIcon = chevron("M10 3.5 5.5 8l4.5 4.5")
const nextIcon = chevron("M6 3.5 10.5 8 6 12.5")

/** The next half hour from now, on `date`: where a new event starts. */
const nextSlot = (date: IsoDate, now: string, zone: string) => {
	const today = wallTime(millis(now), zone).date
	const minutes = date === today ? Math.min(23 * 60, Math.ceil((wallTime(millis(now), zone).time.split(":").reduce((h, m) => Number(h) * 60 + Number(m), 0) + 1) / 30) * 30) : 9 * 60
	const time = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
	return isoInstant(zonedInstant(date, time, zone).epochMillis)
}

/** The days a view needs events for, with a week of slack each side. */
const windowOf = (date: IsoDate, view: CalendarView) => {
	const from = view === "month" ? addDays(`${date.slice(0, 8)}01`, -7) : addDays(date, -8)
	const to = view === "month" ? addDays(`${date.slice(0, 8)}01`, 45) : view === "agenda" ? addDays(date, 22) : addDays(date, 9)
	return { from: `${from}T00:00:00Z`, to: `${to}T00:00:00Z` }
}

export const CalendarPageNoDeps = Html.component({
	name: "CalendarPage",
	props: Schema.Struct({ now: Schema.String }),
	model: CalendarPageModel,
	message: CalendarPageMessage,
	queries: {
		events: { query: ListEvents, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
		availability: { query: ListAvailability, args: () => ({}) },
	},
	restore: (model) => ({ ...model, outcomes: [], editing: null, asking: null, selected: null, peopleOpen: false }),
	reads: { locale: localeSource, toast: { owner: ToastProvider, optional: true } },
}).make({
	init: ($) => ({
		date: wallTime(millis($.props.now), timeZone).date,
		view: "week",
		people: [me],
		peopleOpen: false,
		secondZone: null,
		selected: null,
		editing: null,
		asking: null,
		opened: 0,
		outcomes: [],
		undo: [],
		wide: null,
	}),
	subscriptions: ($) => [
		CalendarPageAgent($),
		// C for a new event, T for today, Ctrl+Z (⌘Z) to undo; never while typing or with the editor open
		$.model.editing === null && pageKeys("Calendar", [
			{ key: "c", message: CalendarPageMessage.RequestedNewEvent() },
			{ key: "t", message: CalendarPageMessage.ChoseDate({ date: wallTime(millis($.props.now), timeZone).date }) },
		], ({ key, ctrl, meta, alt, shift, editable, defaultPrevented }) =>
			!defaultPrevented && !editable && (ctrl || meta) && !shift && !alt && key.toLowerCase() === "z" && $.model.undo.length > 0 ? CalendarPageMessage.PressedUndoKey() : undefined),
	],
	update: ($, message) => {
		const model = $.model
		const events = AsyncResult.getOrElse($.queries.events, () => [])
		const people = AsyncResult.getOrElse($.queries.people, () => [])
		const occurrence = (id: string): Occurrence | undefined => {
			const event = eventOf(events, id)
			if (event === undefined) return undefined
			const w = windowOf(model.date, model.view)
			return expandEvents([event], w.from, w.to).find((o) => o.id === id)
		}
		const startEditing = (initial: ScheduleEvent, isNew: boolean, occurrenceId: string | null = null) =>
			$.evolve({ editing: { initial, isNew, occurrence: occurrenceId, key: model.opened + 1, error: null }, opened: (n) => n + 1, selected: null })
		const draft = (start: string, end: string, allDay: boolean): ScheduleEvent => {
			const owner = people.find((p) => p.id === me)
			return {
				id: `draft-${model.opened + 1}`, title: "", start, end, timeZone: owner?.timeZone ?? timeZone, calendar: me, color: owner?.color ?? "blue",
				...(allDay ? { allDay } : {}),
				...(owner === undefined ? {} : { guests: [{ id: owner.id, name: owner.name, email: owner.email, organizer: true, response: "accepted" as const }] }),
			}
		}
		const repeats = (o: Occurrence) => o.repeats === true && o.date !== undefined
		const runMove = (request: string, occurrenceId: string, title: string, start: string, end: string, scope: SeriesScope) =>
			MoveEvent.make({ request, occurrence: occurrenceId, title, start, end, scope }).pipe(Command.afterRefetch("3 seconds"))
		// a repeating event asks which occurrences first; the grid keeps the new place showing meanwhile
		const move = (request: string, o: Occurrence, start: string, end: string) => {
			const step = $.evolve({ outcomes: (list) => [...list.slice(-40), pending(request)] })
			return repeats(o)
				? step.evolve({ asking: { _tag: "Move", request, occurrence: o.id, title: o.title, start, end } })
				: step.run(runMove(request, o.id, o.title, start, end, "this"))
		}
		const remove = (id: string, scope: SeriesScope | null) => {
			const o = occurrence(id)
			if (o === undefined) return $.model
			if (repeats(o) && scope === null) return $.evolve({ selected: null, asking: { _tag: "Remove", occurrence: o.id, title: o.title } })
			return $.evolve({ selected: null, editing: null }).run(RemoveEvent.make({ occurrence: o.id, scope: scope ?? "this", title: o.title }).pipe(Command.afterRefetch("3 seconds")))
		}
		/** the editor for an occurrence: a repeat's shows this day's times, and saving asks which days */
		const editOccurrence = (id: string) => {
			const event = eventOf(events, id)
			const o = occurrence(id)
			if (event === undefined) return $.model
			return o !== undefined && repeats(o) ? startEditing({ ...event, start: o.start, end: o.end }, false, o.id) : startEditing(event, false)
		}
		const remember = (key: string) => (u: ReadonlyArray<string>) => [...u.slice(-20), key]
		return CalendarPageMessage.match(message, {
			ChangedWidth: ({ wide }) => $.evolve({ wide }),
			ChoseDate: ({ date }) => (/^\d{4}-\d{2}-\d{2}$/u.test(date) ? $.evolve({ date, selected: null }) : $.model),
			PickedView: ({ view }) => (Schema.is(CalendarView)(view) ? $.evolve({ view, selected: null }) : $.model),
			ToggledPerson: ({ person, checked }) => $.evolve({ people: checked ? [...new Set([...model.people, person])] : model.people.filter((p) => p !== person) }),
			ToggledPeople: ({ open }) => $.evolve({ peopleOpen: open }),
			ToggledSecondZone: ({ checked }) => $.evolve({ secondZone: checked ? (people.find((p) => p.timeZone !== timeZone)?.timeZone ?? "Europe/London") : null }),
			PickedSecondZone: ({ zone }) => $.evolve({ secondZone: zone }),
			RequestedNewEvent: () => {
				if (model.editing !== null) return $.model
				const start = nextSlot(model.date, $.props.now, timeZone)
				return startEditing(draft(start, isoInstant(millis(start) + 30 * 60_000), false), true)
			},
			RequestedCreateGrid: ({ start, end, allDay }) => startEditing(draft(start, end, allDay), true),
			RequestedChangeGrid: ({ request, occurrence: id, start, end }) => {
				const o = occurrence(id)
				return o === undefined ? $.model : move(request, o, start, end)
			},
			RequestedEditMonth: ({ request, item, key, value }) => {
				const o = occurrence(item)
				if (o === undefined || key !== "start" || typeof value !== "string") return $.model
				const to = movedToDay(o, value, timeZone)
				return move(request, o, to.start, to.end)
			},
			RequestedDeleteGrid: ({ occurrence: id }) => remove(id, null),
			RequestedOpenEvent: ({ occurrence: id }) => {
				if (model.view === "month") return editOccurrence(id)
				return $.evolve({ selected: model.selected === id ? null : id })
			},
			ClosedDetails: () => (model.selected === null ? $.model : $.evolve({ selected: null })),
			ClickedEditEvent: () => (model.selected === null ? $.model : editOccurrence(model.selected)),
			ClickedDeleteOccurrence: () => (model.selected === null ? $.model : remove(model.selected, null)),
			SavedEvent: ({ event }) => {
				const editing = model.editing
				if (editing === null) return $.model
				if (editing.occurrence !== null) return $.evolve({ asking: { _tag: "Save", occurrence: editing.occurrence, event } })
				return $.evolve({ editing: { ...editing, error: null } }).run(SaveEvent.make({ event, isNew: editing.isNew, occurrence: null, scope: "all" }).pipe(Command.afterRefetch("3 seconds")))
			},
			ClosedEditor: () => $.evolve({ editing: null }),
			RequestedDeleteSeries: ({ event }) => remove(model.editing?.occurrence ?? event, null),
			PickedScope: ({ scope }) => {
				const asking = model.asking
				if (asking === null) return $.model
				const done = $.evolve({ asking: null })
				switch (asking._tag) {
					case "Move": return done.run(runMove(asking.request, asking.occurrence, asking.title, asking.start, asking.end, scope))
					case "Remove": return done.evolve({ editing: null }).run(RemoveEvent.make({ occurrence: asking.occurrence, scope, title: asking.title }).pipe(Command.afterRefetch("3 seconds")))
					case "Save": return model.editing === null ? done
						: done.evolve({ editing: { ...model.editing, error: null } }).run(SaveEvent.make({ event: asking.event, isNew: false, occurrence: asking.occurrence, scope }).pipe(Command.afterRefetch("3 seconds")))
				}
			},
			// cancelling a move puts the event back where it was
			ClosedScope: () => {
				const asking = model.asking
				if (asking?._tag !== "Move") return $.evolve({ asking: null })
				return $.evolve({ asking: null, outcomes: (o) => [...o.filter((x) => x.request !== asking.request), accepted(asking.request)] })
			},
			SucceededSaveEvent: ({ title, isNew, key }) => $.evolve({ editing: null, ...(key === null ? {} : { undo: remember(key) }) })
				.send(ToastProvider, showToast({ id: key === null ? `saved|${title}` : `changed|${key}`, title: isNew ? `Added “${title}”` : `Saved “${title}”`, variant: "success" })),
			FailedSaveEvent: ({ reason }) => $.evolve({ editing: model.editing === null ? null : { ...model.editing, error: reason } }),
			SucceededMoveEvent: ({ request, key, title }) =>
				$.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)], undo: remember(key) })
					.send(ToastProvider, showToast({ id: `changed|${key}`, title: `Moved “${title}”` })),
			FailedMoveEvent: ({ request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
			SucceededRemoveEvent: ({ key, title }) =>
				$.evolve({ undo: remember(key) }).send(ToastProvider, showToast({ id: `changed|${key}`, title: `Deleted “${title}”` })),
			FailedRemoveEvent: ({ reason }) => $.send(ToastProvider, showToast({ id: `refused|${reason}`, title: reason, variant: "danger" })),
			PressedUndoKey: () => {
				const last = model.undo.at(-1)
				return last === undefined ? $.model : $.evolve({ undo: (u) => u.slice(0, -1) }).run(UndoChange.make({ key: last }).pipe(Command.afterRefetch("3 seconds")))
			},
			CompletedUndo: () => $.model,
			ClickedRetry: () => $.run(ReloadScheduling.make()),
		})
	},
	view: (h, model) => {
		const now = h.props.now
		const loaded = AsyncResult.all({ events: h.queries.events, people: h.queries.people, availability: h.queries.availability })
		const events = AsyncResult.getOrElse(h.queries.events, () => [])
		const people = AsyncResult.getOrElse(h.queries.people, () => [])
		const availability: Readonly<Record<string, Availability | undefined>> = AsyncResult.getOrElse(h.queries.availability, () => ({}))
		const loading = !AsyncResult.isSuccess(loaded)
		const shown = events.filter((e) => e.calendar === undefined || model.people.includes(e.calendar))
		const w = windowOf(model.date, model.view)
		const occurrences = expandEvents(shown, w.from, w.to)
		const weekStart = firstDayOfWeek(localeOf(h, undefined) ?? "en-US")
		const gridView: TimeGridView = model.view === "day" ? "day" : "week"
		const step = model.view === "month" ? 0 : periodDays(gridView, model.wide === false)
		const titleFor = (phone: boolean) => model.view === "month"
			? formatTime(epochDay(`${model.date.slice(0, 8)}01`) * 86_400_000, { locale: localeOf(h, undefined) ?? "en-US" }, { month: "long", year: "numeric", timeZone: "UTC" })
			: model.view === "agenda" ? `From ${formatTime(epochDay(model.date) * 86_400_000, { locale: localeOf(h, undefined) ?? "en-US" }, { month: "short", day: "numeric", timeZone: "UTC" })}` : periodTitle(daysOf(model.date, gridView, weekStart, phone), localeOf(h, undefined) ?? "en-US")
		// until the page has measured itself, both versions are drawn and the container shows one
		const hideWide = model.wide === null ? styles.wideOnly : model.wide ? null : styles.gone
		const hidePhone = model.wide === null ? styles.phoneOnly : model.wide ? styles.gone : null
		const views = (phone: boolean) => SegmentedControl(h, {
			key: phone ? "views-phone" : "views",
			// a phone shows one day of hours, so Week would say what it isn't showing
			label: "View", size: "sm",
			value: phone && model.view === "week" ? "day" : model.view,
			options: [{ value: "day", label: "Day" }, ...(phone ? [] : [{ value: "week", label: "Week" }]), { value: "month", label: "Month" }, { value: "agenda", label: "Agenda" }],
			onChange: (view) => CalendarPageMessage.PickedView({ view }),
		})
		const shift = (by: number) => model.view === "month" ? addMonths(model.date, by) : model.view === "agenda" ? addDays(model.date, by * 14) : addDays(model.date, by * step)
		const today = wallTime(millis(now), timeZone).date
		const selected = model.selected === null ? undefined : occurrences.find((o) => o.id === model.selected)
		const selectedEvent = selected === undefined ? undefined : eventOf(events, selected.id)
		const mine = availability[me]
		const personOf = (id: string): Person | undefined => people.find((p) => p.id === id)
		const peopleLabel = model.people.length === 1 ? (personOf(model.people[0]!)?.name.split(" ")[0] ?? "People") : `${model.people.length} people`
		const { records, fields } = monthRecords(occurrences, timeZone)

		const body = QueryView(h, loaded, {
			label: "Loading the calendar",
			fill: true,
			loading: () => h.div.attrs({ role: "status", ...sx(frame.hint, styles.body) }).children("Loading the calendar…"),
			copy: { Unreachable: "Couldn’t load the calendar." },
			retry: CalendarPageMessage.ClickedRetry(),
			ready: () => model.view === "month"
				? h.div.attrs(sx(styles.monthBody)).children(Calendar(h, {
					key: "month",
					props: { label: "Events", records, fields, view: { start: "start" }, chip: ["color"], month: model.date.slice(0, 7), controls: false, today, outcomes: model.outcomes, locale: localeOf(h, undefined) ?? "en-US", agentId: "scheduling-month", perDay: 4 },
					onEmit: only({
						RequestedMonth: ({ month }) => CalendarPageMessage.ChoseDate({ date: `${month}-01` }),
						RequestedEdit: (edit) => CalendarPageMessage.RequestedEditMonth(edit),
						RequestedOpen: ({ item }) => CalendarPageMessage.RequestedOpenEvent({ occurrence: item }),
						RequestedCreate: () => CalendarPageMessage.RequestedNewEvent(),
					}),
				}))
				: model.view === "agenda"
					? h.div.attrs(sx(styles.body)).children(Agenda(h, {
						occurrences, from: model.date, days: 14, timeZone, now, locale: localeOf(h, undefined) ?? "en-US", label: "Agenda", selected: model.selected,
						onOpen: (id) => CalendarPageMessage.RequestedOpenEvent({ occurrence: id }),
						empty: [Button(h, { size: "sm" }).on("click", CalendarPageMessage.RequestedNewEvent()).children("New event")],
					}))
					: TimeGrid(h, {
						key: "grid",
						props: {
							label: "Team calendar",
							occurrences,
							date: model.date,
							view: gridView,
							timeZone,
							...(model.secondZone === null ? {} : { secondZone: model.secondZone }),
							now,
							weekStart,
							locale: localeOf(h, undefined) ?? "en-US",
							controls: false,
							selected: model.selected,
							outcomes: model.outcomes,
							...(mine === undefined || mine.timeZone !== timeZone ? {} : { workingHours: mine.weekly }),
							agentId: "scheduling-grid",
						},
						onEmit: {
							RequestedDate: ({ date }) => CalendarPageMessage.ChoseDate({ date }),
							RequestedView: ({ view }) => CalendarPageMessage.PickedView({ view: view === "day" ? "day" : "week" }),
							RequestedCreate: (create) => CalendarPageMessage.RequestedCreateGrid(create),
							RequestedChange: (change) => CalendarPageMessage.RequestedChangeGrid(change),
							RequestedDelete: ({ occurrence }) => CalendarPageMessage.RequestedDeleteGrid({ occurrence }),
							RequestedOpen: ({ occurrence }) => CalendarPageMessage.RequestedOpenEvent({ occurrence }),
						},
					}),
		})

		return h.div.attrs(sx(frame.page, styles.page)).onMount(TrackWidth({ at: 600 }).pipe(Mount.map((wide) => CalendarPageMessage.ChangedWidth({ wide })))).children(
			h.header.attrs(sx(styles.bar)).children(
				h.div.attrs(sx(styles.lead)).children(
					SidebarButton(h, { sidebarId: SIDEBAR, label: "Show navigation" }),
					h.h1.attrs({ "aria-live": "polite", ...sx(styles.title) }).children(h.span.key("wide").attrs(sx(hideWide)).children(titleFor(false)), h.span.key("phone").attrs(sx(hidePhone)).children(titleFor(true))),
				),
				h.div.attrs({ role: "group", "aria-label": "Dates", ...sx(styles.nav) }).children(
					Button(h, { size: "sm" }).attrs({ "aria-keyshortcuts": "t" }).on("click", CalendarPageMessage.ChoseDate({ date: today })).children("Today"),
					Button(h, { size: "sm", emphasis: "ghost", iconOnly: true }).attrs({ "aria-label": "Previous" }).on("click", CalendarPageMessage.ChoseDate({ date: shift(-1) })).children(previousIcon(h)),
					Button(h, { size: "sm", emphasis: "ghost", iconOnly: true }).attrs({ "aria-label": "Next" }).on("click", CalendarPageMessage.ChoseDate({ date: shift(1) })).children(nextIcon(h)),
				),
				h.div.attrs(sx(styles.views)).children(model.wide !== false && h.span.key("wide").attrs(sx(hideWide)).children(views(false)), model.wide !== true && h.span.key("phone").attrs(sx(hidePhone)).children(views(true))),
				PopoverTrigger(h, { target: "calendar-people", style: [...buttonStyleOf()] }).attrs({ "aria-expanded": model.peopleOpen ? "true" : "false" }).children(FrameIcon(h, "people"), h.span.attrs(sx(styles.label)).children(peopleLabel)),
				Popover(h, {
					id: "calendar-people", open: model.peopleOpen, label: "Calendars", placement: "bottom-end",
					onOpenChange: (open) => CalendarPageMessage.ToggledPeople({ open }),
					children: [h.div.attrs(sx(styles.people)).children(
						h.p.attrs(sx(styles.peopleHead)).children("Calendars"),
						people.map((p) => h.div.key(p.id).attrs(sx(styles.person)).children(
							Checkbox(h, { key: `person-${p.id}`, checked: model.people.includes(p.id), label: p.id === me ? `${p.name} (you)` : p.name, onToggle: (checked) => CalendarPageMessage.ToggledPerson({ person: p.id, checked }) }),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, dots[p.color]) }),
							h.span.attrs(sx(styles.zone)).children(formatTime(millis(now), { locale: localeOf(h, undefined) ?? "en-US" }, { hour: "numeric", minute: "2-digit", timeZone: p.timeZone })),
						)),
						h.div.attrs({ "aria-hidden": "true", ...sx(styles.divider) }),
						h.div.attrs(sx(styles.person)).children(Checkbox(h, { key: "second-zone", checked: model.secondZone !== null, label: "Second time zone", onToggle: (checked) => CalendarPageMessage.ToggledSecondZone({ checked }) })),
						model.secondZone !== null && TimeZonePicker(h, { key: "second-zone-picker", props: { label: "Second time zone", hideLabel: true, value: model.secondZone, now }, onEmit: { RequestedChange: ({ value }) => CalendarPageMessage.PickedSecondZone({ zone: value }) } }),
					)],
				}),
				h.a.attrs({ href: SchedulingRoute.print(SchedulingRoute.FindTime()), ...sx(...buttonStyleOf()) }).children(FrameIcon(h, "search"), h.span.attrs(sx(styles.label)).children("Find a time")),
				Button(h, { tone: "primary", size: "sm" }).attrs({ "aria-keyshortcuts": "c", "aria-label": "New event" }).on("click", CalendarPageMessage.RequestedNewEvent()).children(FrameIcon(h, "plus"), h.span.attrs(sx(styles.label)).children("New event")),
			),
			!loading && model.people.length === 0
				? EmptyState(h, { heading: "h2", title: "No calendars shown", hint: "Pick whose calendars to see in Calendars.", actions: [Button(h, { size: "sm" }).on("click", CalendarPageMessage.ToggledPerson({ person: me, checked: true })).children("Show mine")] })
				: body,
			selected !== undefined && selectedEvent !== undefined && model.view !== "month" && EventPopover(h, {
				open: true,
				occurrence: selected,
				event: selectedEvent,
				timeZone,
				locale: localeOf(h, undefined) ?? "en-US",
				onClose: CalendarPageMessage.ClosedDetails(),
				onEdit: CalendarPageMessage.ClickedEditEvent(),
				onDelete: CalendarPageMessage.ClickedDeleteOccurrence(),
			}),
			model.editing !== null && EventEditor(h, {
				key: `editor-${model.editing.key}`,
				props: {
					initial: model.editing.initial, isNew: model.editing.isNew, open: true, now, locale: localeOf(h, undefined) ?? "en-US", error: model.editing.error,
					people: people.map((p) => ({ id: p.id, name: p.name, email: p.email })),
				},
				onEmit: {
					RequestedSave: ({ event }) => CalendarPageMessage.SavedEvent({ event }),
					RequestedClose: () => CalendarPageMessage.ClosedEditor(),
					RequestedDelete: ({ event }) => CalendarPageMessage.RequestedDeleteSeries({ event }),
				},
			}),
			model.asking !== null && ScopeDialog(h, model.asking),
		)
	},
})

const scopeTitles: Record<Asking["_tag"], string> = { Move: "Move a repeating event", Remove: "Delete a repeating event", Save: "Save a repeating event" }

/** "This event, this and following, or all?": asked before a repeating event changes. */
const ScopeDialog = (h: Html.H<CalendarPageMessage>, asking: Asking) =>
	Dialog(h, {
		key: "series-scope",
		open: true,
		size: "sm",
		title: scopeTitles[asking._tag],
		onOpenChange: () => CalendarPageMessage.ClosedScope(),
		children: [
			h.div.attrs({ role: "group", "aria-labelledby": "series-scope-title", ...sx(styles.scopes) }).children(
				SeriesScope.literals.map((scope) => h.button.key(scope).attrs({
					type: "button",
					autofocus: scope === "this" ? "" : undefined,
					...sx(...buttonStyle(scope === "this" ? { tone: asking._tag === "Remove" ? "danger" : "primary" } : {}), styles.scope),
				}).on("click", CalendarPageMessage.PickedScope({ scope })).children(seriesScopeLabels[scope])),
			),
		], footer: [Button(h).key("cancel").on("click", CalendarPageMessage.ClosedScope()).children("Cancel")],
	})

const buttonStyleOf = () => buttonStyle({ size: "sm" })

/** The page with its queries and Commands, over the root's `Scheduling`. */
export const CalendarPage = CalendarPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListEvents.layer, ListPeople.layer, ListAvailability.layer, SaveEvent.layer, MoveEvent.layer, RemoveEvent.layer, UndoChange.layer).pipe(Layer.provide(SchedulingLive)),
))

