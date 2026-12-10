// A five-field cron line in UTC (minute hour day month weekday), with no host: whether it reads,
// when it next comes up, how close two runs can come, and the line in words.
//
// Each field takes `*`, `*/n`, `a`, `a-b`, `a-b/n`, `a/n` and comma lists of those. The weekday runs
// 0 to 7, where 0 and 7 are Sunday. When both the day of the month and the weekday are narrowed, a
// day matching either one runs, as classic cron does.

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

interface Field {
	readonly values: ReadonlySet<number>
	/** a plain `*` (or `*\/1`): every value */
	readonly any: boolean
}

export interface CronFields {
	readonly minutes: Field
	readonly hours: Field
	readonly days: Field
	readonly months: Field
	readonly weekdays: Field
}

const LIMITS: ReadonlyArray<readonly [number, number]> = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]]

const numberOf = (text: string): number | null => (/^\d{1,2}$/u.test(text) ? Number(text) : null)

const fieldOf = (text: string, low: number, high: number): Field | null => {
	const values = new Set<number>()
	let any = false
	for (const part of text.split(",")) {
		const [range = "", stepText, extra] = part.split("/")
		if (extra !== undefined || part === "") return null
		const step = stepText === undefined ? 1 : numberOf(stepText)
		if (step === null || step < 1) return null
		let from: number | null = low
		let to: number | null = high
		if (range === "*") any = any || step === 1
		else if (range.includes("-")) {
			const [a = "", b = "", more] = range.split("-")
			if (more !== undefined) return null
			from = numberOf(a)
			to = numberOf(b)
		} else {
			from = numberOf(range)
			to = stepText === undefined ? from : high
		}
		if (from === null || to === null || from < low || to > high || from > to) return null
		for (let v = from; v <= to; v += step) values.add(v)
	}
	return { values, any }
}

/** The line's five fields, or null when it isn't five fields cron can read. */
export const parseCron = (line: string): CronFields | null => {
	const parts = line.trim().split(/\s+/u)
	if (parts.length !== 5) return null
	const fields = parts.map((p, i) => fieldOf(p, LIMITS[i]![0], LIMITS[i]![1]))
	const [minutes, hours, days, months, weekdays] = fields
	if (!minutes || !hours || !days || !months || !weekdays) return null
	return { minutes, hours, days, months, weekdays: { values: new Set([...weekdays.values].map((d) => (d === 7 ? 0 : d))), any: weekdays.any } }
}

const dayMatches = (f: CronFields, date: Date) => {
	const onDate = f.days.values.has(date.getUTCDate())
	const weekday = f.weekdays.values.has(date.getUTCDay())
	if (f.days.any && f.weekdays.any) return true
	if (f.days.any) return weekday
	if (f.weekdays.any) return onDate
	return onDate || weekday
}

/** The first minute strictly after `after` (epoch ms) the line matches, or null when none comes within four years. */
export const nextCron = (line: string, after: number): number | null => {
	const f = parseCron(line)
	if (f === null) return null
	const limit = after + 4 * 366 * DAY
	let t = (Math.floor(after / MINUTE) + 1) * MINUTE
	while (t <= limit) {
		const d = new Date(t)
		if (!f.months.values.has(d.getUTCMonth() + 1)) t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)
		else if (!dayMatches(f, d)) t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)
		else if (!f.hours.values.has(d.getUTCHours())) t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours() + 1)
		else if (!f.minutes.values.has(d.getUTCMinutes())) t += MINUTE
		else return t
	}
	return null
}

/** The next `count` times the line comes up after `after` (epoch ms). */
export const nextCrons = (line: string, after: number, count = 3): ReadonlyArray<number> => {
	const out: Array<number> = []
	let at: number | null = after
	while (out.length < count && (at = nextCron(line, at)) !== null) out.push(at)
	return out
}

/** The shortest time between two runs among the next `look` after `from`; null when it comes up fewer than twice. */
export const cronGap = (line: string, from: number, look = 12): number | null => {
	const runs = nextCrons(line, from, look + 1)
	let least: number | null = null
	for (let i = 1; i < runs.length; i++) least = Math.min(least ?? Infinity, runs[i]! - runs[i - 1]!)
	return least
}

/** Why a line can't be a schedule, in a sentence, or null when it can; runs may come no closer than `minGap` ms. */
export const cronProblem = (line: string, from = 0, minGap = 2 * MINUTE): string | null => {
	if (parseCron(line) === null) return "Write five cron fields: minute hour day month weekday, like 0 9 * * 1-5."
	if (nextCron(line, from) === null) return "That schedule never comes up."
	const gap = cronGap(line, from)
	if (gap !== null && gap < minGap) return `It can run at most once every ${Math.round(minGap / MINUTE)} minutes.`
	return null
}

const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"] as const

/** The line in words for lists: "Every 15 minutes", "Every hour at :50", "Weekdays at 09:00 UTC", "Mondays at 09:00 UTC"; the line itself when there are no plain words for it. */
export const cronWords = (line: string): string => {
	const parts = line.trim().split(/\s+/u)
	if (parts.length !== 5 || parseCron(line) === null) return line.trim()
	const [m = "", h = "", dom = "", mon = "", dow = ""] = parts
	const every = (x: string) => x === "*"
	const step = /^\*\/(\d+)$/u.exec(m)
	if (step !== null && [h, dom, mon, dow].every(every)) return `Every ${step[1]} minutes`
	if (m === "0" && [h, dom, mon, dow].every(every)) return "Every hour"
	if (/^\d+$/u.test(m) && [h, dom, mon, dow].every(every)) return `Every hour at :${m.padStart(2, "0")}`
	if (/^\d+$/u.test(m) && /^\*\/(\d+)$/u.test(h) && [dom, mon, dow].every(every)) return `Every ${h.slice(2)} hours`
	if (!/^\d+$/u.test(m) || !/^\d+$/u.test(h) || !every(mon)) return line.trim()
	const clock = `${h.padStart(2, "0")}:${m.padStart(2, "0")} UTC`
	if (every(dom) && every(dow)) return `Every day at ${clock}`
	if (every(dom) && dow === "1-5") return `Weekdays at ${clock}`
	if (every(dom) && /^[0-7]$/u.test(dow)) return `${WEEKDAYS[Number(dow) % 7]} at ${clock}`
	if (/^\d+$/u.test(dom) && every(dow)) return `Day ${Number(dom)} of each month at ${clock}`
	return line.trim()
}
