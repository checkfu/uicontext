import { addDays, wallTime } from "../dates/DateMath.ts"
import { millis, type Recurrence, toRRule, untilInZone } from "./Events.ts"

// An event as an iCalendar file (RFC 5545), for "Add to calendar": every calendar app opens one. Times
// are written in UTC, which every reader understands; a repeating event is written in its own zone
// instead, so its clock time holds across a clock change. Text is escaped and long lines folded at 75
// bytes without splitting a character, as the RFC asks.

export interface IcsEvent {
	/** stays the same for the same booking, so a second download updates the first */
	readonly uid: string
	readonly title: string
	/** ISO instants; for an all-day event, its first and last days */
	readonly start: string
	readonly end: string
	readonly allDay?: boolean | undefined
	/** the zone a repeat keeps its clock time in */
	readonly timeZone?: string | undefined
	readonly repeat?: Recurrence | undefined
	readonly description?: string | undefined
	readonly location?: string | undefined
	readonly url?: string | undefined
	readonly organizer?: { readonly name: string; readonly email: string } | undefined
	readonly attendees?: ReadonlyArray<{ readonly name: string; readonly email: string }> | undefined
	/** CANCELLED for a cancelled booking, so calendars that imported it drop it */
	readonly status?: "CONFIRMED" | "CANCELLED" | undefined
	/** goes up each time the booking changes */
	readonly sequence?: number | undefined
}

/** Backslashes, semicolons, commas and line breaks escaped, as a TEXT value needs. */
export const escapeText = (text: string) =>
	text.replaceAll("\\", "\\\\").replaceAll(";", "\\;").replaceAll(",", "\\,").replaceAll(/\r\n|\r|\n/gu, "\\n")

const encoder = new TextEncoder()

/** One content line folded at 75 bytes: the rest on lines that start with a space. */
export const foldLine = (line: string): string => {
	if (encoder.encode(line).length <= 75) return line
	const parts: Array<string> = []
	let current = ""
	let bytes = 0
	for (const char of line) {
		const size = encoder.encode(char).length
		// the first line holds 75 bytes; the rest hold 74 after their leading space
		if (bytes + size > (parts.length === 0 ? 75 : 74)) {
			parts.push(current)
			current = ""
			bytes = 0
		}
		current += char
		bytes += size
	}
	parts.push(current)
	return parts.join("\r\n ")
}

/** "20261204T153000Z" */
export const icsInstant = (iso: string) => new Date(millis(iso)).toISOString().replaceAll(/[-:]/gu, "").replace(/\.\d+/u, "")

const icsDate = (date: string) => date.replaceAll("-", "")

/** The whole file: one VCALENDAR with one VEVENT, lines ending in CRLF. */
export const toIcs = (event: IcsEvent, stamp: string): string => {
	const lines = [
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"PRODID:-//UiContext//Scheduling//EN",
		"CALSCALE:GREGORIAN",
		`METHOD:${event.status === "CANCELLED" ? "CANCEL" : "PUBLISH"}`,
		"BEGIN:VEVENT",
		`UID:${event.uid}`,
		`DTSTAMP:${icsInstant(stamp)}`,
	]
	if (event.allDay === true) {
		// DTEND is the day after the last, as the RFC counts all-day events
		lines.push(`DTSTART;VALUE=DATE:${icsDate(event.start)}`, `DTEND;VALUE=DATE:${icsDate(addDays(event.end, 1))}`)
	} else if (event.repeat !== undefined && event.timeZone !== undefined) {
		const local = (iso: string) => {
			const wall = wallTime(millis(iso), event.timeZone!)
			return `${icsDate(wall.date)}T${wall.time.replace(":", "")}00`
		}
		lines.push(`DTSTART;TZID=${event.timeZone}:${local(event.start)}`, `DTEND;TZID=${event.timeZone}:${local(event.end)}`)
	} else {
		lines.push(`DTSTART:${icsInstant(event.start)}`, `DTEND:${icsInstant(event.end)}`)
	}
	if (event.repeat !== undefined) {
		const until = event.repeat.until === undefined || event.allDay === true || event.timeZone === undefined ? undefined : untilInZone(event.repeat.until, event.timeZone)
		lines.push(`RRULE:${toRRule(event.repeat, until)}`)
	}
	lines.push(`SUMMARY:${escapeText(event.title)}`)
	if (event.description !== undefined && event.description !== "") lines.push(`DESCRIPTION:${escapeText(event.description)}`)
	if (event.location !== undefined && event.location !== "") lines.push(`LOCATION:${escapeText(event.location)}`)
	if (event.url !== undefined && event.url !== "") lines.push(`URL:${event.url}`)
	if (event.organizer !== undefined) lines.push(`ORGANIZER;CN=${quoteParam(event.organizer.name)}:mailto:${event.organizer.email}`)
	for (const attendee of event.attendees ?? []) lines.push(`ATTENDEE;CN=${quoteParam(attendee.name)};ROLE=REQ-PARTICIPANT:mailto:${attendee.email}`)
	lines.push(`STATUS:${event.status ?? "CONFIRMED"}`, `SEQUENCE:${event.sequence ?? 0}`, "END:VEVENT", "END:VCALENDAR")
	return `${lines.map(foldLine).join("\r\n")}\r\n`
}

/** A parameter value quoted when it holds a character that would end it. */
const quoteParam = (value: string) => {
	const clean = value.replaceAll('"', "'")
	return /[;:,]/u.test(clean) ? `"${clean}"` : clean
}

/** A file name from a title: "Intro call with Rosa.ics". */
export const icsFileName = (title: string) => `${title.replaceAll(/[\\/:*?"<>|]+/gu, " ").replaceAll(/\s+/gu, " ").trim().slice(0, 60) || "event"}.ics`
