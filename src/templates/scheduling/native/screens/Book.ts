import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { addDays, wallTime } from "../../../../dates/DateMath.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { type Availability, computeSlots, slotsByDay } from "../../../../schedule/Availability.ts"
import { millis } from "../../../../schedule/Events.ts"
import { busyOf, typeOf } from "../../components/booking.ts"
import { type Booking, type EventTypeRecord, type Person, type ScheduleEvent, timeZone } from "../../domain/Scheduling.ts"
import { ListAvailability } from "../../queries/ListAvailability.ts"
import { ListBookings } from "../../queries/ListBookings.ts"
import { ListEvents } from "../../queries/ListEvents.ts"
import { ListEventTypes } from "../../queries/ListEventTypes.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { SchedulingRoute } from "../../routes.ts"
import { reasonOf } from "../commands.ts"
import { dateOf, dayOf, spanOf, timeOf } from "../time.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { BookTime, RescheduleBooking } from "../../writes.ts"

// A booking page on a phone: the next two weeks' days with open times, the times on the day
// picked, then who's booking. Book takes the time and opens your bookings; a time someone took
// meanwhile is refused, and you pick again. Moving a booking is the same page with a reason in
// place of the name and email.

const DAYS = 14

export const BookTarget = Schema.Union([
	Schema.TaggedStruct("Page", { host: Schema.String, type: Schema.String }),
	Schema.TaggedStruct("Move", { id: Schema.String }),
])
export type BookTarget = typeof BookTarget.Type

const Slot = Schema.Struct({ start: Schema.String, end: Schema.String })

const BookMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedDay: { date: Schema.String },
	PickedSlot: { start: Schema.String, end: Schema.String },
	ChangedName: { value: Schema.String },
	ChangedEmail: { value: Schema.String },
	ChangedReason: { value: Schema.String },
	PressedBook: {},
	SucceededBook: { start: Schema.String, end: Schema.String },
	SucceededMove: { start: Schema.String, end: Schema.String },
	FailedBook: { reason: Schema.String },
})

const BookModel = Schema.Struct({
	day: Schema.NullOr(Schema.String),
	slot: Schema.NullOr(Slot),
	name: Schema.String,
	email: Schema.String,
	reason: Schema.String,
	error: Schema.NullOr(Schema.String),
	busy: Schema.Boolean,
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.lg },
	head: { gap: t.space.xs },
	title: { ...t.type.section, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	label: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	days: { flexDirection: "row", gap: t.space.xs },
	slots: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

export interface Page {
	readonly type: EventTypeRecord
	readonly person: Person
	readonly hours: Availability
	/** the booking being moved */
	readonly moving: Booking | null
}

export interface Loaded {
	readonly types: ReadonlyArray<EventTypeRecord>
	readonly people: ReadonlyArray<Person>
	readonly availability: Readonly<Record<string, Availability>>
	readonly bookings: ReadonlyArray<Booking>
}

/** The page a target names, or null when the link or booking is gone. */
export const pageOf = (target: BookTarget, loaded: Loaded): Page | null => {
	const moving = target._tag === "Move" ? (loaded.bookings.find((b) => b.id === target.id) ?? null) : null
	const type = target._tag === "Page" ? typeOf(loaded.types, loaded.people, target.host, target.type)?.type : loaded.types.find((t) => t.id === moving?.type)
	const person = loaded.people.find((p) => p.id === type?.host)
	const hours = person === undefined ? undefined : loaded.availability[person.id]
	if (type === undefined || person === undefined || hours === undefined || (target._tag === "Move" && moving === null)) return null
	return { type, person, hours, moving }
}

/** The open times by day, in the team's zone, over the next two weeks. */
export const slotsOf = (page: Page, events: ReadonlyArray<ScheduleEvent>, now: string) => {
	const today = wallTime(millis(now), timeZone).date
	const others = page.moving === null ? events : events.filter((e) => e.id !== page.moving!.event)
	return slotsByDay(computeSlots({
		availability: page.hours,
		duration: page.moving === null ? (page.type.durations[0] ?? 30) : Math.round((millis(page.moving.end) - millis(page.moving.start)) / 60_000),
		...(page.type.step === undefined ? {} : { step: page.type.step }),
		busy: busyOf(others, page.person.id, now),
		now,
		from: today,
		to: addDays(today, DAYS - 1),
		zone: timeZone,
	}), timeZone)
}

const loadedOf = (queries: { readonly types: AsyncResult.AsyncResult<ReadonlyArray<EventTypeRecord>, unknown>; readonly people: AsyncResult.AsyncResult<ReadonlyArray<Person>, unknown>; readonly availability: AsyncResult.AsyncResult<Readonly<Record<string, Availability>>, unknown>; readonly bookings: AsyncResult.AsyncResult<ReadonlyArray<Booking>, unknown> }): Loaded => ({
	types: AsyncResult.getOrElse(queries.types, () => []),
	people: AsyncResult.getOrElse(queries.people, () => []),
	availability: AsyncResult.getOrElse(queries.availability, () => ({})),
	bookings: AsyncResult.getOrElse(queries.bookings, () => []),
})

export const Book = Native.component({
	name: "SchedulingBook",
	props: Schema.Struct({ target: BookTarget, now: Schema.String }),
	model: BookModel,
	message: BookMessage,
	reads: { theme: themeSource },
	queries: {
		types: { query: ListEventTypes, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
		availability: { query: ListAvailability, args: () => ({}) },
		bookings: { query: ListBookings, args: () => ({}) },
		events: { query: ListEvents, args: () => ({}) },
	},
}).make({
	init: () => ({ day: null, slot: null, name: "", email: "", reason: "", error: null, busy: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadScheduling.make()),
		PickedDay: ($, { date }) => $.evolve({ day: date, slot: null, error: null }),
		PickedSlot: ($, { start, end }) => $.evolve({ slot: { start, end }, error: null }),
		ChangedName: ($, { value }) => $.evolve({ name: value, error: null }),
		ChangedEmail: ($, { value }) => $.evolve({ email: value, error: null }),
		ChangedReason: ($, { value }) => $.evolve({ reason: value }),
		PressedBook: ($) => {
			const page = pageOf($.props.target, loadedOf($.queries))
			const { slot, busy } = $.model
			if (busy || page === null) return $.model
			if (slot === null) return $.evolve({ error: "Pick a time." })
			if (page.moving !== null) {
				return $.evolve({ busy: true, error: null }).run(
					RescheduleBooking.make({ id: page.moving.id, start: slot.start, end: slot.end, reason: $.model.reason.trim() }).pipe(Command.match({
						onSuccess: (b) => BookMessage.SucceededMove({ start: b.start, end: b.end }),
						onFailure: (e) => BookMessage.FailedBook({ reason: reasonOf(e) }),
					})),
				)
			}
			const name = $.model.name.trim()
			const email = $.model.email.trim()
			if (name === "") return $.evolve({ error: "Add your name." })
			if (!/^[^\s@]+@[^\s@]+$/u.test(email)) return $.evolve({ error: "Add an email we can send the invite to." })
			return $.evolve({ busy: true, error: null }).run(
				BookTime.make({ booking: { type: page.type.id, start: slot.start, end: slot.end, timeZone, details: { name, email, notes: "", guests: [] } } }).pipe(Command.match({
					onSuccess: (b) => BookMessage.SucceededBook({ start: b.start, end: b.end }),
					onFailure: (e) => BookMessage.FailedBook({ reason: reasonOf(e) }),
				})),
			)
		},
		SucceededBook: ($, { start, end }) =>
			$.evolve({ busy: false })
				.send(ToastProvider, showToast({ id: `booked:${start}`, title: "Booked", description: `${dayOf(start)}, ${spanOf(start, end)}`, variant: "success" }))
				.run(Router.replace(SchedulingRoute, SchedulingRoute.Bookings()).pipe(Command.asNoop)),
		SucceededMove: ($, { start, end }) =>
			$.evolve({ busy: false })
				.send(ToastProvider, showToast({ id: `moved:${start}`, title: "Moved", description: `${dayOf(start)}, ${spanOf(start, end)}`, variant: "success" }))
				.run(Router.Back.make().pipe(Command.asNoop)),
		// the time is gone: pick again
		FailedBook: ($, { reason }) => $.evolve({ busy: false, slot: null, error: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const q = h.queries
		const loaded = AsyncResult.all([q.types, q.people, q.availability, q.bookings, q.events])
		if (!AsyncResult.isSuccess(loaded)) return h.view.style(s.screen).children(QueryView(h, loaded, { label: "Loading times", fill: true, retry: BookMessage.PressedRetry(), ready: () => null }))
		const page = pageOf(h.props.target, loadedOf(q))
		if (page === null) return h.view.style(s.screen).children(EmptyState(h, { title: "This booking link doesn't work", hint: "Check the link with the person who sent it." }))
		if (page.moving?.status === "cancelled") return h.view.style(s.screen).children(EmptyState(h, { title: "This booking was cancelled", hint: "Book a new time instead." }))
		if (page.moving === null && !page.type.active) return h.view.style(s.screen).children(EmptyState(h, { title: `${page.type.title} isn't taking bookings`, hint: "Turn the page back on in the browser." }))
		const days = slotsOf(page, AsyncResult.getOrElse(q.events, () => []), h.props.now)
		const day = model.day !== null && days.has(model.day) ? model.day : ([...days.keys()][0] ?? null)
		const slots = day === null ? [] : (days.get(day) ?? [])
		const moving = page.moving
		const heading = moving === null ? page.type.title : `Move ${moving.details.name}`
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
			h.view.key("head").style(s.head).children(
				h.view.prop("accessible", true).prop("role", "heading").prop("accessibilityLabel", heading).children(h.text.style(s.title).children(heading)),
				h.text.style(s.meta).children(moving === null
					? `${page.person.name} · ${page.type.durations[0] ?? 30} min · ${page.type.location}`
					: `Now ${dayOf(moving.start)}, ${spanOf(moving.start, moving.end)}`),
			),
			...(days.size === 0
				? [h.view.key("none").children(EmptyState(h, { title: "No open times", hint: "Nothing's free in the next two weeks." }))]
				: [
					h.text.key("days-label").style(s.label).children("Day"),
					h.scroll.key("days").horizontal(true).prop("showsHorizontalScrollIndicator", false).contentContainerStyle(s.days).children(
						[...days.keys()].map((date) => h.view.key(date).children(Chip(h, { label: dateOf(date), selected: date === day, onPress: BookMessage.PickedDay({ date }), testID: `day-${date}` }))),
					),
					h.text.key("slots-label").style(s.label).children("Time"),
					h.view.key("slots").style(s.slots).children(slots.map((slot) =>
						h.view.key(slot.start).children(Chip(h, { label: timeOf(slot.start), selected: model.slot?.start === slot.start, onPress: BookMessage.PickedSlot(slot), testID: `slot-${slot.start}` })))),
				]),
			...(moving === null
				? [
					TextField(h, { key: "name", label: "Your name", value: model.name, autoCapitalize: "words", returnKey: "next", onChange: (value) => BookMessage.ChangedName({ value }), testID: "book-name" }),
					TextField(h, { key: "email", label: "Email", value: model.email, keyboard: "email-address", autoCapitalize: "none", onChange: (value) => BookMessage.ChangedEmail({ value }), testID: "book-email" }),
				]
				: [TextField(h, { key: "reason", label: "Reason", optional: true, multiline: true, value: model.reason, onChange: (value) => BookMessage.ChangedReason({ value }), testID: "book-reason" })]),
			model.error !== null && h.view.key("error").prop("accessible", true).prop("role", "alert").prop("accessibilityLabel", model.error).children(h.text.style(s.error).children(model.error)),
			h.view.key("submit").children(Button(h, {
				label: model.slot === null ? (moving === null ? "Book" : "Move") : `${moving === null ? "Book" : "Move to"} ${timeOf(model.slot.start)}`,
				tone: "primary",
				busy: model.busy,
				busyLabel: moving === null ? "Booking…" : "Moving…",
				onPress: BookMessage.PressedBook(),
				testID: "book-submit",
			})),
		)
	},
})
