import { Context, Effect, Layer, Ref } from "effect"
import { addDays, wallTime } from "../../../dates/DateMath.ts"
import { type Availability, computeSlots, rangesProblem } from "../../../schedule/Availability.ts"
import { eventOf, expandEvents, findOccurrence, millis, moveInSeries, removeInSeries, saveInSeries, type ScheduleEvent, type SeriesScope } from "../../../schedule/Events.ts"
import { sampleClock } from "../../shared/clock.ts"
import { read, roundTrip, sampleFixture, type Unreachable } from "../../shared/sample.ts"
import { type Booking, type EventTypeRecord, me, type NewBooking, type Person, SchedulingNotFound, SchedulingRefused, timeZone } from "../domain/Scheduling.ts"
import { emptyState, type SchedulingState, seedState, worstState } from "./seed.ts"

// Every read and write the scheduling app makes goes through this service; queries and Commands
// capture it, no page names it. To use your backend (a calendar API, a database), implement
// `Scheduling` and point `SchedulingLive` at your Layer. The sample keeps the rules a backend
// would: a booking must still fit the host's hours and calendar when it arrives, a cancelled
// booking stays cancelled, and an event that isn't yours can't be moved.

/** Which sample the in-memory service starts from; tests provide `Layer.succeed(SchedulingFixture, "worst")`. */
export const SchedulingFixture: Context.Reference<"sample" | "worst" | "empty"> = Context.Reference<"sample" | "worst" | "empty">("scheduling/SchedulingFixture", {
	defaultValue: () => "sample",
})

export class Scheduling extends Context.Service<Scheduling, {
	readonly people: Effect.Effect<ReadonlyArray<Person>, Unreachable>
	readonly events: Effect.Effect<ReadonlyArray<ScheduleEvent>, Unreachable>
	/** adds an event, or replaces the one with its id */
	readonly saveEvent: (event: ScheduleEvent) => Effect.Effect<ScheduleEvent, SchedulingRefused>
	/**
	 * new times for an occurrence: a one-off event moves; for a repeat, `scope` says which: this
	 * day, this and the following, or all. Answers with a key `undo` takes.
	 */
	readonly moveOccurrence: (occurrence: string, start: string, end: string, scope: SeriesScope) => Effect.Effect<string, SchedulingRefused | SchedulingNotFound>
	/** removes an occurrence: a one-off event, or this day, the following or all of a repeat */
	readonly removeOccurrence: (occurrence: string, scope: SeriesScope) => Effect.Effect<string, SchedulingRefused | SchedulingNotFound>
	/** saves the editor's event for one occurrence of a repeat (`event` has that occurrence's times) */
	readonly saveOccurrence: (occurrence: string, event: ScheduleEvent, scope: SeriesScope) => Effect.Effect<string, SchedulingRefused | SchedulingNotFound>
	/** puts the events a change touched back as they were: an Undo */
	readonly undo: (key: string) => Effect.Effect<void, SchedulingNotFound>
	readonly availability: Effect.Effect<Readonly<Record<string, Availability>>, Unreachable>
	readonly setAvailability: (person: string, value: Availability) => Effect.Effect<Availability, SchedulingRefused>
	readonly types: Effect.Effect<ReadonlyArray<EventTypeRecord>, Unreachable>
	readonly saveType: (type: EventTypeRecord) => Effect.Effect<EventTypeRecord, SchedulingRefused>
	readonly bookings: Effect.Effect<ReadonlyArray<Booking>, Unreachable>
	readonly book: (booking: NewBooking) => Effect.Effect<Booking, SchedulingRefused | SchedulingNotFound>
	readonly reschedule: (id: string, start: string, end: string, reason: string) => Effect.Effect<Booking, SchedulingRefused | SchedulingNotFound>
	readonly cancel: (id: string, reason: string) => Effect.Effect<Booking, SchedulingRefused | SchedulingNotFound>
}>()("scheduling/Scheduling") {
	/** An in-memory team with a short delay on every call; `?fixture=worst` or `?fixture=empty` in development starts elsewhere. */
	static readonly sample = Layer.effect(Scheduling, Effect.gen(function* () {
		const nowMs = yield* sampleClock
		const today = wallTime(nowMs, timeZone).date
		const fixture = sampleFixture() ?? (yield* Effect.service(SchedulingFixture))
		const state = yield* Ref.make<SchedulingState>(fixture === "worst" ? worstState(today) : fixture === "empty" ? emptyState() : seedState(today))
		const ids = yield* Ref.make(0)
		// what each change replaced, by its key, so an Undo can put it back
		const history = yield* Ref.make<Readonly<Record<string, { readonly ids: ReadonlyArray<string>; readonly before: ReadonlyArray<ScheduleEvent> }>>>({})
		const freshId = (prefix: string) => Effect.map(Ref.updateAndGet(ids, (n) => n + 1), (n) => `${prefix}-${n}`)
		const get = Ref.get(state)
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		const findEvent = (occurrence: string) => Effect.flatMap(get, (s) => {
			const event = eventOf(s.events, occurrence)
			return event === undefined ? Effect.fail(new SchedulingNotFound({ kind: "event", id: occurrence })) : Effect.succeed(event)
		})
		/** the occurrence an id names, if its event can be changed here */
		const findOne = Effect.fnUntraced(function* (occurrence: string) {
			yield* editable(yield* findEvent(occurrence))
			const o = findOccurrence((yield* get).events, occurrence)
			return o === undefined ? yield* new SchedulingNotFound({ kind: "event", id: occurrence }) : o
		})
		/** applies a change to the events and keeps what it replaced under a fresh key, for an Undo */
		const commit = Effect.fnUntraced(function* (change: (events: ReadonlyArray<ScheduleEvent>) => ReadonlyArray<ScheduleEvent>) {
			const before = (yield* get).events
			const after = change(before)
			const was = new Map(before.map((e) => [e.id, e]))
			const now = new Map(after.map((e) => [e.id, e]))
			const ids = [...new Set([...was.keys(), ...now.keys()])].filter((id) => was.get(id) !== now.get(id))
			const key = yield* freshId("change")
			yield* Ref.update(history, (h) => ({ ...h, [key]: { ids, before: before.filter((e) => ids.includes(e.id)) } }))
			yield* Ref.update(state, (s) => ({ ...s, events: after }))
			return key
		})
		const editable = (event: ScheduleEvent) => (event.locked === undefined ? Effect.void : Effect.fail(new SchedulingRefused({ reason: event.locked })))
		const findType = (id: string) => Effect.flatMap(get, (s) => {
			const type = s.types.find((t) => t.id === id)
			return type === undefined ? Effect.fail(new SchedulingNotFound({ kind: "event type", id })) : Effect.succeed(type)
		})
		/** the slot is still on offer: inside the hours, after the notice, clear of the host's calendar */
		const stillFree = (s: SchedulingState, host: string, type: EventTypeRecord, start: string, end: string, ignore: string | null, at: string) => {
			const availability = s.availability[host]
			if (availability === undefined) return false
			const duration = Math.round((millis(end) - millis(start)) / 60_000)
			if (!type.durations.includes(duration)) return false
			const busy = expandEvents(s.events.filter((e) => e.calendar === host && e.free !== true && e.id !== ignore), new Date(millis(start) - 86_400_000).toISOString(), new Date(millis(end) + 86_400_000).toISOString())
				.filter((o) => o.allDay !== true)
			const day = wallTime(millis(start), availability.timeZone).date
			return computeSlots({ availability, duration, busy, now: at, from: addDays(day, -1), to: addDays(day, 1), zone: availability.timeZone, ...(type.step === undefined ? {} : { step: type.step }) })
				.some((slot) => millis(slot.start) === millis(start))
		}
		return Scheduling.of({
			people: read(Effect.map(get, (s) => s.people)),
			events: read(Effect.map(get, (s) => s.events)),
			saveEvent: (event) => roundTrip(Effect.gen(function* () {
				if (event.title.trim() === "") return yield* new SchedulingRefused({ reason: "Give the event a title." })
				if (event.allDay !== true && millis(event.end) <= millis(event.start)) return yield* new SchedulingRefused({ reason: "An event ends after it starts." })
				const existing = (yield* get).events.find((e) => e.id === event.id)
				if (existing !== undefined) yield* editable(existing)
				const saved = existing === undefined && event.id.startsWith("draft") ? { ...event, id: yield* freshId("event") } : event
				yield* Ref.update(state, (s) => ({ ...s, events: existing === undefined ? [...s.events, saved] : s.events.map((e) => (e.id === saved.id ? saved : e)) }))
				return saved
			})),
			moveOccurrence: (occurrence, start, end, scope) => roundTrip(Effect.gen(function* () {
				const o = yield* findOne(occurrence)
				if (millis(end) <= millis(start)) return yield* new SchedulingRefused({ reason: "An event ends after it starts." })
				const id = yield* freshId("event")
				return yield* commit((events) => moveInSeries(events, o, scope, start, end, id))
			})),
			removeOccurrence: (occurrence, scope) => roundTrip(Effect.gen(function* () {
				const o = yield* findOne(occurrence)
				return yield* commit((events) => removeInSeries(events, o, scope))
			})),
			saveOccurrence: (occurrence, event, scope) => roundTrip(Effect.gen(function* () {
				const o = yield* findOne(occurrence)
				if (event.title.trim() === "") return yield* new SchedulingRefused({ reason: "Give the event a title." })
				if (event.allDay !== true && millis(event.end) <= millis(event.start)) return yield* new SchedulingRefused({ reason: "An event ends after it starts." })
				const id = yield* freshId("event")
				return yield* commit((events) => saveInSeries(events, o, scope, event, id))
			})),
			undo: (key) => roundTrip(Effect.gen(function* () {
				const entry = (yield* Ref.get(history))[key]
				if (entry === undefined) return yield* new SchedulingNotFound({ kind: "change", id: key })
				yield* Ref.update(history, (h) => Object.fromEntries(Object.entries(h).filter(([k]) => k !== key)))
				yield* Ref.update(state, (s) => ({ ...s, events: [...s.events.filter((e) => !entry.ids.includes(e.id)), ...entry.before] }))
			})),
			availability: read(Effect.map(get, (s) => s.availability)),
			setAvailability: (person, value) => roundTrip(Effect.gen(function* () {
				const problem = value.weekly.map(rangesProblem).find((p) => p !== null)
				if (problem !== undefined && problem !== null) return yield* new SchedulingRefused({ reason: `Fix the hours first: ${problem}` })
				yield* Ref.update(state, (s) => ({ ...s, availability: { ...s.availability, [person]: value } }))
				return value
			})),
			types: read(Effect.map(get, (s) => s.types)),
			saveType: (type) => roundTrip(Effect.gen(function* () {
				if (type.title.trim() === "") return yield* new SchedulingRefused({ reason: "Give the page a title." })
				const slug = type.slug.trim().toLowerCase()
				if (!/^[a-z0-9-]+$/u.test(slug)) return yield* new SchedulingRefused({ reason: "Use letters, numbers and dashes in the link." })
				const s = yield* get
				if (s.types.some((t) => t.host === type.host && t.slug === slug && t.id !== type.id)) return yield* new SchedulingRefused({ reason: `You already have a page at /${slug}.` })
				const saved = { ...type, slug, title: type.title.trim(), id: type.id === "" ? yield* freshId("type") : type.id }
				yield* Ref.update(state, (st) => ({ ...st, types: st.types.some((t) => t.id === saved.id) ? st.types.map((t) => (t.id === saved.id ? saved : t)) : [...st.types, saved] }))
				return saved
			})),
			bookings: read(Effect.map(get, (s) => s.bookings)),
			book: (booking) => roundTrip(Effect.gen(function* () {
				const type = yield* findType(booking.type)
				if (!type.active) return yield* new SchedulingRefused({ reason: "This page isn't taking bookings right now." })
				const s = yield* get
				if (!stillFree(s, type.host, type, booking.start, booking.end, null, yield* now)) {
					return yield* new SchedulingRefused({ reason: "Someone just took that time. Pick another." })
				}
				const id = yield* freshId("booking")
				const host = s.people.find((p) => p.id === type.host)
				const event: ScheduleEvent = {
					id: `${id}-event`, title: `${type.title} with ${booking.details.name}`, start: booking.start, end: booking.end, calendar: type.host,
					timeZone: host?.timeZone ?? timeZone, color: type.color, ...(type.location === "Video call" ? { video: `https://meet.example.com/${type.host}` } : { location: type.location }),
					guests: [
						...(host === undefined ? [] : [{ id: host.id, name: host.name, email: host.email, response: "accepted" as const, organizer: true }]),
						{ id: booking.details.email, name: booking.details.name, email: booking.details.email, response: "accepted" as const },
						...booking.details.guests.map((email) => ({ id: email, name: email.split("@")[0] ?? email, email, response: "pending" as const })),
					],
					...(booking.details.notes.trim() === "" ? {} : { description: booking.details.notes }),
				}
				const saved: Booking = { id, type: type.id, host: type.host, start: booking.start, end: booking.end, timeZone: booking.timeZone, details: booking.details, status: "confirmed", event: event.id, sequence: 0 }
				yield* Ref.update(state, (st) => ({ ...st, events: [...st.events, event], bookings: [...st.bookings, saved] }))
				return saved
			})),
			reschedule: (id, start, end, reason) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				const booking = s.bookings.find((b) => b.id === id)
				if (booking === undefined) return yield* new SchedulingNotFound({ kind: "booking", id })
				if (booking.status === "cancelled") return yield* new SchedulingRefused({ reason: "This booking was cancelled. Book a new time instead." })
				const type = yield* findType(booking.type)
				if (!stillFree(s, booking.host, type, start, end, booking.event, yield* now)) return yield* new SchedulingRefused({ reason: "Someone just took that time. Pick another." })
				const moved: Booking = { ...booking, start, end, sequence: booking.sequence + 1, ...(reason === "" ? {} : { reason }) }
				yield* Ref.update(state, (st) => ({
					...st,
					bookings: st.bookings.map((b) => (b.id === id ? moved : b)),
					events: st.events.map((e) => (e.id === booking.event ? { ...e, start, end } : e)),
				}))
				return moved
			})),
			cancel: (id, reason) => roundTrip(Effect.gen(function* () {
				const booking = (yield* get).bookings.find((b) => b.id === id)
				if (booking === undefined) return yield* new SchedulingNotFound({ kind: "booking", id })
				if (booking.status === "cancelled") return yield* new SchedulingRefused({ reason: "This booking is already cancelled." })
				const cancelled: Booking = { ...booking, status: "cancelled", sequence: booking.sequence + 1, ...(reason === "" ? {} : { reason }) }
				yield* Ref.update(state, (st) => ({ ...st, bookings: st.bookings.map((b) => (b.id === id ? cancelled : b)), events: st.events.filter((e) => e.id !== booking.event) }))
				return cancelled
			})),
		})
	}))
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const SchedulingLive = Scheduling.sample

export { me }
