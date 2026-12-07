import { Schema } from "effect"
import { IsoDate, isoInstant, wallTime, weekdayOf, zonedInstant } from "../dates/DateMath.ts"
import { EventColor, Guest, millis, Recurrence, type ScheduleEvent, Weekday } from "./Events.ts"

// An event as its editor holds it, on any host: clocks in its zone, a repeat picked from a few
// choices, guests by address. The browser's editor is EventDetails.ts; a phone builds its own form
// on the same draft, checks and conversion.

const isUrl = (text: string) => /^https?:\/\/\S+$/u.test(text.trim())

export const RepeatChoice = /* @__PURE__ */ Schema.Literals(["none", "daily", "weekdays", "weekly", "monthly", "custom"])
export type RepeatChoice = typeof RepeatChoice.Type

export const EndsChoice = /* @__PURE__ */ Schema.Literals(["never", "on", "after"])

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
