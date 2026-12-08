import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { addDays, type IsoDate, wallTime } from "../../../../dates/DateMath.ts"
import type { Item, Property } from "../../../../domain/Record.ts"
import { Button } from "../../../../native/Button.ts"
import { Calendar } from "../../../../native/Calendar.ts"
import { Chip } from "../../../../native/Chip.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { type Availability, commonFreeTimes, type Slot } from "../../../../schedule/Availability.ts"
import { expandEvents, millis, type ScheduleEvent } from "../../../../schedule/Events.ts"
import { me, type Person, timeZone } from "../../domain/Scheduling.ts"
import { ListAvailability } from "../../queries/ListAvailability.ts"
import { ListEvents } from "../../queries/ListEvents.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { dayOf, spanOf, timeIn } from "../time.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { ScheduleMeeting } from "../../writes.ts"

// Finding a time on a phone: pick who and for how long, and the month marks each day with times
// that work for everyone. A day lists them, with the hour it is for anyone in another zone; tapping
// one names the meeting and puts it on everyone's calendar.

const FindTimeMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	ToggledPerson: { person: Schema.String },
	PickedDuration: { minutes: Schema.String },
	PickedMonth: { month: Schema.String },
	PickedSlot: { item: Schema.NullOr(Schema.String) },
	TypedTitle: { title: Schema.String },
	PressedSchedule: {},
	SucceededSchedule: { title: Schema.String },
	FailedSchedule: { reason: Schema.String },
})

const FindTimeModel = Schema.Struct({
	people: Schema.Array(Schema.String),
	duration: Schema.Number,
	month: Schema.NullOr(Schema.String),
	/** the slot being scheduled, by its start */
	slot: Schema.NullOr(Schema.String),
	title: Schema.String,
	busy: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	seq: Schema.Number,
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingTop: t.space.lg, paddingBottom: t.space.xxl, gap: t.space.lg },
	group: { gap: t.space.sm, paddingHorizontal: t.space.lg },
	label: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	sheet: { gap: t.space.lg },
	when: { ...t.type.body, color: t.color.fg },
	guests: { ...t.type.meta, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

const slotFields: ReadonlyArray<Property> = [
	{ key: "start", label: "Starts", kind: "date" },
	{ key: "zones", label: "Elsewhere", kind: "text" },
]

const firstName = (p: Person) => (p.id === me ? "You" : p.name.split(" ")[0]!)

/** Everyone's hours and busy time, for the people picked. */
const everyoneOf = (
	chosen: ReadonlyArray<Person>,
	events: ReadonlyArray<ScheduleEvent>,
	availability: Readonly<Record<string, Availability | undefined>>,
	from: string,
	to: string,
) =>
	chosen.flatMap((person) => {
		const a = availability[person.id]
		if (a === undefined) return []
		const busy = expandEvents(events.filter((e) => e.calendar === person.id && e.free !== true), from, to).filter((o) => o.allDay !== true)
		return [{ person, availability: a, busy }]
	})

/** The times that work for everyone in the weeks a month shows, from today on. */
export const freeSlots = (
	people: ReadonlyArray<Person>,
	picked: ReadonlyArray<string>,
	events: ReadonlyArray<ScheduleEvent>,
	availability: Readonly<Record<string, Availability | undefined>>,
	options: { readonly month: string; readonly duration: number; readonly now: string },
) => {
	const today = wallTime(millis(options.now), timeZone).date
	const first = `${options.month}-01` as IsoDate
	const from = addDays(first, -7) > today ? addDays(first, -7) : today
	const to = addDays(first, 41)
	const everyone = everyoneOf(people.filter((p) => picked.includes(p.id)), events, availability, `${addDays(from, -1)}T00:00:00Z`, `${addDays(to, 2)}T00:00:00Z`)
	return { everyone, slots: from > to ? [] : commonFreeTimes(everyone, { duration: options.duration, step: 30, from, to, zone: timeZone, now: options.now }) }
}

const monthOf = (now: string) => wallTime(millis(now), timeZone).date.slice(0, 7)

export const FindTime = Native.component({
	name: "SchedulingFindTime",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: FindTimeModel,
	message: FindTimeMessage,
	reads: { theme: themeSource },
	queries: {
		events: { query: ListEvents, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
		availability: { query: ListAvailability, args: () => ({}) },
	},
}).make({
	init: () => ({ people: [me], duration: 30, month: null, slot: null, title: "", busy: false, error: null, seq: 0 }),
	update: {
		PressedRetry: ($) => $.run(ReloadScheduling.make()),
		ToggledPerson: ($, { person }) =>
			person === me ? $.model : $.evolve({ people: (list) => (list.includes(person) ? list.filter((p) => p !== person) : [...list, person]) }),
		PickedDuration: ($, { minutes }) => $.evolve({ duration: Math.max(15, Math.min(240, Number(minutes) || 30)) }),
		PickedMonth: ($, { month }) => $.evolve({ month }),
		PickedSlot: ($, { item }) => $.evolve({ slot: item, title: "", error: null, busy: false }),
		TypedTitle: ($, { title }) => $.evolve({ title, error: null }),
		PressedSchedule: ($) => {
			const { model } = $
			if (model.slot === null || model.busy) return $.model
			if (model.title.trim() === "") return $.evolve({ error: "Give the meeting a title." })
			const people = AsyncResult.getOrElse($.queries.people, () => [])
			const owner = people.find((p) => p.id === me)
			const start = model.slot
			const end = new Date(millis(start) + model.duration * 60_000).toISOString()
			const guests = model.people.flatMap((id) => {
				const p = people.find((x) => x.id === id)
				return p === undefined ? [] : [{ id: p.id, name: p.name, email: p.email, response: id === me ? "accepted" as const : "pending" as const, ...(id === me ? { organizer: true } : {}) }]
			})
			const event: ScheduleEvent = { id: `draft-find-${model.seq}`, title: model.title.trim(), start, end, timeZone: owner?.timeZone ?? timeZone, calendar: me, color: owner?.color ?? "blue", guests }
			return $.evolve({ busy: true, seq: (n) => n + 1 }).run(
				ScheduleMeeting.make({ event }).pipe(Command.match({
					onSuccess: (saved) => FindTimeMessage.SucceededSchedule({ title: saved.title }),
					onFailure: (e) => FindTimeMessage.FailedSchedule({ reason: e.reason }),
				})),
			)
		},
		SucceededSchedule: ($, { title }) =>
			$.evolve({ slot: null, busy: false, title: "" }).send(ToastProvider, showToast({ id: `scheduled:${title}:${$.model.seq}`, title: `Scheduled ${title}`, variant: "success" })),
		FailedSchedule: ($, { reason }) => $.evolve({ busy: false, error: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { now } = h.props
		const loaded = AsyncResult.all([h.queries.events, h.queries.people, h.queries.availability])
		const page = h.props.page
		if (!AsyncResult.isSuccess(loaded)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, loaded, { label: "Loading free times", fill: true, retry: FindTimeMessage.PressedRetry(), ready: () => null }))
		const people = AsyncResult.getOrElse(h.queries.people, () => [])
		const month = model.month ?? monthOf(now)
		const { everyone, slots } = freeSlots(people, model.people, AsyncResult.getOrElse(h.queries.events, () => []), AsyncResult.getOrElse(h.queries.availability, () => ({})), { month, duration: model.duration, now })
		const elsewhere = everyone.filter((p) => p.person.timeZone !== timeZone)
		const recordOf = (slot: Slot): Item => {
			const at = wallTime(millis(slot.start), timeZone)
			const zones = elsewhere.map(({ person }) => `${firstName(person)} ${timeIn(slot.start, person.timeZone)}`)
			return { id: slot.start, title: spanOf(slot.start, slot.end), values: { start: `${at.date}T${at.time.slice(0, 5)}`, zones: zones.join(", ") }, locked: "Tap to schedule it." }
		}
		const chosen = people.filter((p) => model.people.includes(p.id))
		const slot = model.slot
		return h.view.style(s.screen).prop("testID", "find-screen").children(
			// the large title sits right under the bar, with no padding over it
			h.scroll.style(s.screen).contentContainerStyle(drawsLargeTitle(h, page) ? { ...s.content, paddingTop: 0 } : s.content).pipe(pageScroll(h, page)).children(
				LargeTitle(h, page),
				h.view.style(s.group).children(
					h.text.style(s.label).prop("role", "heading").children("Who"),
					h.view.style(s.chips).children(people.map((p) =>
						h.view.key(p.id).children(Chip(h, { label: firstName(p), selected: model.people.includes(p.id), onPress: FindTimeMessage.ToggledPerson({ person: p.id }), testID: `person-${p.id}` })))),
				),
				h.view.style(s.group).children(
					h.text.style(s.label).children("How long"),
					SegmentedControl(h, {
						key: "duration", label: "How long", fullWidth: true, value: String(model.duration),
						options: [{ value: "30", label: "30 min" }, { value: "45", label: "45 min" }, { value: "60", label: "1 hour" }],
						onChange: (minutes) => FindTimeMessage.PickedDuration({ minutes }),
					}),
				),
				Calendar(h, {
					key: "slots",
					props: { label: "Times that work for everyone", records: slots.map(recordOf), fields: slotFields, chip: ["zones"], month, today: wallTime(millis(now), timeZone).date, weekStart: 1 },
					onEmit: {
						RequestedMonth: ({ month }) => FindTimeMessage.PickedMonth({ month }),
						RequestedOpen: ({ item }) => FindTimeMessage.PickedSlot({ item }),
						RequestedEdit: () => undefined,
						RequestedCreate: () => undefined,
					},
				}),
			),
			h.view.children(Sheet(h, {
				open: slot !== null,
				title: "New meeting",
				onOpenChange: (open) => (open ? undefined : FindTimeMessage.PickedSlot({ item: null })),
				children: slot === null ? h.view : h.view.style(s.sheet).children(
					h.text.style(s.when).children(`${dayOf(slot)}, ${spanOf(slot, new Date(millis(slot) + model.duration * 60_000).toISOString())}`),
					h.text.style(s.guests).children(chosen.map((p) => (p.id === me ? "You" : p.name)).join(", ")),
					TextField(h, { key: "title", label: "Title", value: model.title, placeholder: "Design review", onChange: (title) => FindTimeMessage.TypedTitle({ title }), onSubmit: FindTimeMessage.PressedSchedule(), ...(model.error === null ? {} : { error: model.error }), testID: "find-title" }),
					Button(h, { label: "Schedule", tone: "primary", busy: model.busy, busyLabel: "Scheduling…", onPress: FindTimeMessage.PressedSchedule(), testID: "find-schedule" }),
				),
			})),
		)
	},
})
