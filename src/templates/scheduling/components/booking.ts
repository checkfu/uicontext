import { expandEvents, millis } from "../../../schedule/Events.ts"
import type { EventTypeRecord, Person, ScheduleEvent } from "../domain/Scheduling.ts"

// What a booking link opens, on any host: the event type and its host, and the host's busy time.

/** The host and the event type a link names, or why there's nothing to book. */
export const typeOf = (types: ReadonlyArray<EventTypeRecord>, people: ReadonlyArray<Person>, host: string, slug: string) => {
	const type = types.find((t) => t.host === host && t.slug === slug)
	const person = people.find((p) => p.id === host)
	return type === undefined || person === undefined ? null : { type, person }
}

/** The host's busy time for the next few months: what a slot must stay clear of. */
export const busyOf = (events: ReadonlyArray<ScheduleEvent>, host: string, now: string) =>
	expandEvents(events.filter((e) => e.calendar === host && e.free !== true), now, new Date(millis(now) + 120 * 86_400_000).toISOString())
		.filter((o) => o.allDay !== true)
		.map((o) => ({ start: o.start, end: o.end }))
