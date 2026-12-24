import { formatTime } from "../../../domain/Time.ts"
// When to send later or be reminded: presets worked out from `now`, in the reader's own time zone,
// and the words for a time ("Tomorrow at 9:00 AM"). Pure: every function takes `now`.

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** `hours` o'clock, `days` after `base`'s day: by the calendar, since a day the clocks change isn't 24 hours. */
export const hourOn = (base: Date, days: number, hours: number) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, hours)

/** A time to pick, by its ISO instant, with its words. */
export interface TimeChoice {
	readonly id: string
	readonly label: string
}

const clock = (d: Date, locale: string) => formatTime(d, { locale }, { hour: "numeric", minute: "2-digit" })

/** The send-later presets: later today (while the day has room), tomorrow morning and next Monday morning. */
export const sendLaterChoices = (now: string, locale = "en-US"): ReadonlyArray<TimeChoice> => {
	const base = new Date(now)
	const later = new Date(Math.ceil((base.getTime() + 3 * HOUR) / HOUR) * HOUR)
	const daysToMonday = ((8 - base.getDay()) % 7) || 7
	const monday = hourOn(base, daysToMonday, 9)
	return [
		...(later.getDate() === base.getDate() && later.getHours() <= 20 ? [{ id: later.toISOString(), label: `Later today at ${clock(later, locale)}` }] : []),
		{ id: hourOn(base, 1, 9).toISOString(), label: `Tomorrow at ${clock(hourOn(base, 1, 9), locale)}` },
		...(daysToMonday === 1 ? [] : [{ id: monday.toISOString(), label: `Monday at ${clock(monday, locale)}` }]),
	]
}

/** The reminder presets for a saved message. */
export const reminderChoices = (now: string, locale = "en-US"): ReadonlyArray<TimeChoice> => {
	const base = new Date(now)
	const daysToMonday = ((8 - base.getDay()) % 7) || 7
	return [
		{ id: new Date(base.getTime() + 20 * 60_000).toISOString(), label: "In 20 minutes" },
		{ id: new Date(base.getTime() + HOUR).toISOString(), label: "In 1 hour" },
		{ id: new Date(base.getTime() + 3 * HOUR).toISOString(), label: "In 3 hours" },
		{ id: hourOn(base, 1, 9).toISOString(), label: `Tomorrow at ${clock(hourOn(base, 1, 9), locale)}` },
		{ id: hourOn(base, daysToMonday, 9).toISOString(), label: `Next Monday at ${clock(hourOn(base, daysToMonday, 9), locale)}` },
	]
}

/** "Today at 4:00 PM", "Tomorrow at 9:00 AM", "Mon, Dec 7 at 9:00 AM": when `iso` is, from `now`. */
export const whenLabel = (iso: string, now: string, locale = "en-US"): string => {
	const d = new Date(iso)
	const base = new Date(now)
	const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
	const days = Math.round((day(d) - day(base)) / DAY)
	const date = days === 0 ? "Today" : days === 1 ? "Tomorrow" : days === -1 ? "Yesterday"
		: formatTime(d, { locale }, { weekday: "short", month: "short", day: "numeric" })
	return `${date} at ${clock(d, locale)}`
}

/** "tomorrow at 9:00 AM": a time that continues a sentence ("Remind me …"). */
export const whenPhrase = (iso: string, now: string, locale = "en-US"): string => {
	const label = whenLabel(iso, now, locale)
	return /^(Today|Tomorrow|Yesterday)\b/u.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label
}

/** An instant as a `datetime-local` field's value, in the reader's time zone. */
export const toLocalInput = (iso: string): string => {
	const d = new Date(iso)
	const pad = (n: number) => String(n).padStart(2, "0")
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** A `datetime-local` value as an instant, or null when it isn't a time. */
export const fromLocalInput = (value: string): string | null => {
	const ms = Date.parse(value)
	return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/u.test(value) && Number.isFinite(ms) ? new Date(ms).toISOString() : null
}

/** Why a picked time can't be used, or null. */
export const timeProblem = (iso: string | null, now: string): string | null =>
	iso === null ? "Pick a date and a time." : Date.parse(iso) <= Date.parse(now) ? "Pick a time in the future." : null
