import { Schema } from "effect"

// A service-level target: work that must be answered or done by a time. The clock starts when the
// work arrives, its length comes from a rule (24 hours, 3 business days), and it ends when the work
// is done. Where it stands drives a badge: plenty of time, getting close, nearly out, breached; and
// once done, met or missed.

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export const SlaUnit = /* @__PURE__ */ Schema.Literals(["hours", "days", "businessDays"])
export type SlaUnit = typeof SlaUnit.Type

/** How long a rule gives: 24 hours, 2 days, 3 business days. */
export const SlaLength = /* @__PURE__ */ Schema.Struct({ amount: Schema.Number, unit: SlaUnit })
export type SlaLength = typeof SlaLength.Type

export const SlaClock = /* @__PURE__ */ Schema.Struct({
	/** ISO time the clock started */
	start: Schema.String,
	/** ISO time it runs out */
	due: Schema.String,
	/** ISO time the work was done, which stops the clock */
	metAt: Schema.optional(Schema.NullOr(Schema.String)),
})
export type SlaClock = typeof SlaClock.Type

/** low: over half left; medium: under half; high: under a quarter, or under an hour; then breached. */
export const SlaStage = /* @__PURE__ */ Schema.Literals(["low", "medium", "high", "breached", "met", "missed"])
export type SlaStage = typeof SlaStage.Type

const weekend = (ms: number) => {
	const day = new Date(ms).getUTCDay()
	return day === 0 || day === 6
}

/**
 * When a clock started at `start` runs out. Business days skip Saturdays and Sundays (in UTC): a
 * clock started on a Saturday starts counting on Monday at the same time.
 */
export const slaDue = (start: string, length: SlaLength): string => {
	const from = Date.parse(start)
	if (length.unit === "hours") return new Date(from + length.amount * HOUR).toISOString()
	if (length.unit === "days") return new Date(from + length.amount * DAY).toISOString()
	let at = from
	while (weekend(at)) at += DAY
	for (let left = length.amount; left > 0;) {
		at += DAY
		if (!weekend(at)) left -= 1
	}
	return new Date(at).toISOString()
}

/** Where a clock stands at `now`. */
export const slaStage = (clock: SlaClock, now: string): SlaStage => {
	const due = Date.parse(clock.due)
	if (clock.metAt != null) return Date.parse(clock.metAt) <= due ? "met" : "missed"
	const left = due - Date.parse(now)
	if (left < 0) return "breached"
	const total = Math.max(1, due - Date.parse(clock.start))
	if (left < HOUR || left / total < 0.25) return "high"
	return left / total < 0.5 ? "medium" : "low"
}

/** The time between `now` (or when it was met) and the due time, in ms: negative once past it. */
export const slaLeft = (clock: SlaClock, now: string) => Date.parse(clock.due) - Date.parse(clock.metAt ?? now)

/** A length of time, short: "<1m", "45m", "3h 05m", "12h", "2d 4h". Never rounds a breach down to nothing. */
export const slaSpan = (ms: number) => {
	const minutes = Math.max(ms === 0 ? 0 : 1, Math.floor(Math.abs(ms) / MINUTE))
	if (minutes === 0) return "<1m"
	if (minutes < 60) return `${minutes}m`
	const hours = Math.floor(minutes / 60)
	if (hours < 24) return hours >= 10 ? `${hours}h` : `${hours}h ${String(minutes % 60).padStart(2, "0")}m`
	return `${Math.floor(hours / 24)}d ${hours % 24}h`
}

/** The tone a stage takes in a select option or a chip. */
export const slaTone = { low: "gray", medium: "yellow", high: "orange", breached: "red", met: "green", missed: "red" } as const satisfies Record<SlaStage, string>

// --- rules: a length per kind of work ---------------------------------------------------------------

/** A length per key (a priority, a plan, a queue). A key missing here has no target. */
export const SlaRules = /* @__PURE__ */ Schema.Record(Schema.String, SlaLength)
export type SlaRules = typeof SlaRules.Type

/** The lengths a rule picker offers. */
export const slaPresets: ReadonlyArray<{ readonly value: string; readonly label: string; readonly length: SlaLength }> = [
	{ value: "4h", label: "4 hours", length: { amount: 4, unit: "hours" } },
	{ value: "24h", label: "24 hours", length: { amount: 24, unit: "hours" } },
	{ value: "2d", label: "2 days", length: { amount: 2, unit: "days" } },
	{ value: "3bd", label: "3 business days", length: { amount: 3, unit: "businessDays" } },
	{ value: "5bd", label: "5 business days", length: { amount: 5, unit: "businessDays" } },
	{ value: "14d", label: "2 weeks", length: { amount: 14, unit: "days" } },
	{ value: "30d", label: "30 days", length: { amount: 30, unit: "days" } },
]

/** The preset a length matches, if any. */
export const slaPresetOf = (length: SlaLength | undefined) =>
	length === undefined ? undefined : slaPresets.find((p) => p.length.amount === length.amount && p.length.unit === length.unit)?.value

const units = { hours: ["hour", "hours"], days: ["day", "days"], businessDays: ["business day", "business days"] } as const

/** "24 hours", "3 business days", "1 day"; "No SLA" for none. */
export const slaLengthLabel = (length: SlaLength | undefined) => {
	if (length === undefined) return "No SLA"
	return slaPresets.find((p) => p.value === slaPresetOf(length))?.label ?? `${length.amount} ${units[length.unit][length.amount === 1 ? 0 : 1]}`
}

/** The clock `key`'s rule starts at `start`; null when the key has no rule. */
export const slaClockFor = (rules: SlaRules, key: string | null | undefined, start: string): SlaClock | null => {
	const rule = key == null ? undefined : rules[key]
	return rule === undefined ? null : { start, due: slaDue(start, rule) }
}
