import { addDays, type IsoDate, type IsoDateTime, isoTimeOf, normalize, parseDate } from "./DateMath.ts"

// When to bring something back: words a person types ("4 pm", "in 2 hours", "tomorrow 9am", "next
// fri") read against now, and the quick picks a snooze offers, each with the moment it stands for.
// Wall-clock times with no zone, as IsoDateTime: the app reads them in the person's zone.

export interface SnoozeContext {
	/** now, on the person's clock: "2026-12-09T22:10" */
	readonly now: IsoDateTime
	readonly locale?: string | undefined
	/** the weekday weeks start on, for "next week"; Monday by default */
	readonly firstDay?: number | undefined
	/** the time a day-only pick comes back at; "09:00" by default */
	readonly morning?: string | undefined
}

/** A quick pick: its words, read like typed ones, or a moment the app worked out (the next cycle). */
export interface SnoozePreset {
	readonly label: string
	readonly words?: string | undefined
	readonly until?: IsoDateTime | undefined
}

const dayOf = (at: IsoDateTime) => at.slice(0, 10) as IsoDate
const minutesOfDay = (at: IsoDateTime) => Number(at.slice(11, 13)) * 60 + Number(at.slice(14, 16))
const at = (day: IsoDate, minutes: number): IsoDateTime => {
	const spill = Math.floor(minutes / 1440)
	const rest = minutes - spill * 1440
	const time = isoTimeOf(Math.floor(rest / 60), rest % 60)!
	return `${spill === 0 ? day : addDays(day, spill)}T${time}` as IsoDateTime
}

/** "4 pm", "4:30pm", "16:00", "9am", "noon": minutes into the day, or null. */
const timeOfWords = (text: string): number | null => {
	if (text === "noon") return 12 * 60
	if (text === "midnight") return 0
	const m = /^(\d{1,2})(?::(\d{2}))? ?(am|pm|a|p)?$/u.exec(text)
	if (m === null) return null
	let hour = Number(m[1])
	const minute = m[2] === undefined ? 0 : Number(m[2])
	const half = m[3]?.[0]
	if (minute > 59 || hour > 23 || (half !== undefined && (hour < 1 || hour > 12))) return null
	// a bare number with no colon is an hour only with am/pm: "4" alone is too unsure
	if (half === undefined && m[2] === undefined) return null
	if (half === "p" && hour < 12) hour += 12
	if (half === "a" && hour === 12) hour = 0
	return hour * 60 + minute
}

const amounts: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10 }

/**
 * The moment typed words stand for, after now, or null: a time today or tomorrow ("4 pm"), a while
 * from now ("in 2 hours", "30 min", "an hour"), a day at the morning hour ("tomorrow", "next fri",
 * "in 5 weeks", "Dec 20"), or a day and a time ("tomorrow 4pm", "fri 9:30").
 */
export const parseSnooze = (input: string, context: SnoozeContext): IsoDateTime | null => {
	const text = normalize(input).replace(/^(?:until|till|for) /u, "").replaceAll(/\s+/gu, " ").trim()
	if (text === "") return null
	const today = dayOf(context.now)
	const nowMinutes = minutesOfDay(context.now)
	const morning = timeOfWords(context.morning ?? "09:00") ?? 9 * 60
	// a while from now, in minutes or hours
	const span = /^(?:in )?(\d{1,3}|an?|one|two|three|four|five|six|ten) ?(m|mins?|minutes?|h|hrs?|hours?)(?: from now)?$/u.exec(text)
	if (span !== null) {
		const n = amounts[span[1]!] ?? Number(span[1])
		const minutes = span[2]!.startsWith("h") ? n * 60 : n
		return minutes > 0 ? at(today, nowMinutes + minutes) : null
	}
	// a time alone: today if it's still ahead, else tomorrow
	const time = timeOfWords(text)
	if (time !== null) return at(time > nowMinutes ? today : addDays(today, 1), time)
	const parse = (words: string) => parseDate(words.replace(/^in (an?|one) /u, "in 1 "), { locale: context.locale, today, firstDay: context.firstDay ?? 1 })
	// a day, then perhaps a time after it ("tomorrow 4pm", "fri at 9:30")
	const day = parse(text)
	if (day !== null) return day < today ? null : at(day, day === today && morning <= nowMinutes ? nowMinutes + 60 : morning)
	const split = /^(.+?) (?:at )?(\S+(?: ?[ap]m)?)$/u.exec(text)
	if (split !== null) {
		const later = parse(split[1]!)
		const clock = timeOfWords(split[2]!)
		if (later !== null && clock !== null && later >= today) {
			const moment = at(later, clock)
			return moment > context.now ? moment : null
		}
	}
	return null
}

/** The moment a quick pick stands for, or null when its words don't read. */
export const presetUntil = (preset: SnoozePreset, context: SnoozeContext): IsoDateTime | null =>
	preset.until ?? (preset.words === undefined ? null : parseSnooze(preset.words, context))

/** The kit's quick picks, in plain words: an hour, three hours, tomorrow, next week, a month. */
export const defaultSnoozePresets = (labels: { readonly hour: string; readonly hours: string; readonly tomorrow: string; readonly week: string; readonly month: string }): ReadonlyArray<SnoozePreset> => [
	{ label: labels.hour, words: "in 1 hour" },
	{ label: labels.hours, words: "in 3 hours" },
	{ label: labels.tomorrow, words: "tomorrow" },
	{ label: labels.week, words: "next week" },
	{ label: labels.month, words: "in 1 month" },
]

/** "Tue, Dec 15, 9:00 AM": a moment as the picker shows it; the day leaves out the year when it's this one. */
export const formatSnooze = (until: IsoDateTime, now: IsoDateTime, locale?: string) => {
	const date = new Date(`${until}:00Z`)
	const sameYear = until.slice(0, 4) === now.slice(0, 4)
	return new Intl.DateTimeFormat(locale, {
		timeZone: "UTC",
		weekday: "short",
		month: "short",
		day: "numeric",
		...(sameYear ? {} : { year: "numeric" }),
		hour: "numeric",
		minute: "2-digit",
	}).format(date)
}
