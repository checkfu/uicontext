import { formatNumber, formatPercent } from "./domain/Format.ts"
import { localeRead, type LabelOwner } from "./locale/labels.ts"

// Meter's numbers and words, on any host. The browser draws them in ./Meter.ts, a phone in ./native/Meter.ts.

export type MeterLevel = "ok" | "warn" | "critical"

/**
 * Where `value` sits against the thresholds: ok, warn (at or past `warn`), critical (at or past
 * `critical`). With `low`, under them instead, and 0.2 and 0.1 by default.
 */
export const meterLevel = (value: number, max: number, warn?: number, critical?: number, low = false): MeterLevel => {
	const share = max <= 0 ? 0 : value / max
	if (low) return share < (critical ?? 0.1) ? "critical" : share < (warn ?? 0.2) ? "warn" : "ok"
	return share >= (critical ?? 0.95) ? "critical" : share >= (warn ?? 0.8) ? "warn" : "ok"
}

/** What a meter shows: its value kept within its range, where that sits, and its words; `state` is undefined while it's ok. */
export const meterReading = (from: LabelOwner, options: {
	readonly value: number
	readonly max?: number | undefined
	readonly valueText?: string | undefined
	readonly warn?: number | undefined
	readonly critical?: number | undefined
	readonly low?: boolean | undefined
}) => {
	const max = options.max ?? 100
	const value = Math.max(0, Math.min(max, options.value))
	const share = max <= 0 ? 0 : value / max
	const level = meterLevel(value, max, options.warn, options.critical, options.low)
	const words = options.valueText ?? formatPercent(share, 0, {}, localeRead(from)?.locale)
	const state = level === "ok" ? undefined : options.low === true ? (level === "critical" ? "Very low" : "Low") : level === "critical" ? (options.value > max ? "Over" : options.value === max ? "Full" : "Almost full") : "Getting full"
	return { max, value, share, level, words, state, spoken: state === undefined ? words : `${words}, ${state.toLowerCase()}` }
}

export interface MeterPart {
	readonly label: string
	readonly value: number
}

/** What a breakdown shows: how much is used and free, each amount with its unit, and a part's share of the bar. */
export const breakdownReading = (options: { readonly parts: ReadonlyArray<MeterPart>; readonly max: number; readonly unit?: string | undefined }, locale: string | undefined) => {
	const number = (n: number) => formatNumber(n, locale, { maximumFractionDigits: 1 })
	const unit = options.unit === undefined ? "" : ` ${options.unit}`
	// rounded, so 84.6 + 41.3 + … doesn't come out as 144.79999999999998
	const used = Math.round(options.parts.reduce((sum, p) => sum + Math.max(0, p.value), 0) * 1000) / 1000
	const total = Math.max(options.max, used)
	const amount = (n: number) => `${number(n)}${unit}`
	return {
		value: Math.min(used, options.max),
		words: `${number(used)} of ${amount(options.max)}`,
		amount,
		free: amount(Math.max(0, options.max - used)),
		width: (part: MeterPart) => `${total <= 0 ? 0 : (Math.max(0, part.value) / total) * 100}%` as const,
	}
}
