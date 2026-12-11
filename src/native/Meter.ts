import type * as Native from "@effect/ui-native/Native"
import { formatNumber, formatPercent } from "../domain/Format.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { meterLabels } from "../locale/en/meter.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"

const { t } = labels(meterLabels)

// Meter on a phone: how much of a fixed amount is used: a disk, a battery, storage by kind of file.
// It stands still, unlike Progress. Past `warn` the bar turns amber and past `critical` red, and the
// words say so as well as the color; with `low` it's the other way round, for a battery.
//
//   Meter(h, { label: "Disk", value: 412, max: 500, valueText: "412 of 500 GB" })
//   MeterBreakdown(h, { label: "Storage", max: 50, unit: "GB", parts: [{ label: "Videos", value: 22 }] })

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

export interface MeterOptions {
	/** Names the meter among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** What's measured: "Disk", "Memory", "Battery". */
	readonly label: string
	readonly value: number
	/** 100 by default. */
	readonly max?: number | undefined
	/** The words beside the label and read out with it: "41.2 of 50 GB". A percentage by default. */
	readonly valueText?: string | undefined
	/** The share, 0 to 1, where it turns amber; 0.8 by default, 0.2 with `low`. */
	readonly warn?: number | undefined
	/** The share where it turns red; 0.95 by default, 0.1 with `low`. */
	readonly critical?: number | undefined
	/** Too little is the problem, as for a battery or a health score: it turns amber and red as it falls. */
	readonly low?: boolean | undefined
	/** Hides the label where the words around it already say it, as in a list of facts. Screen readers still hear it. */
	readonly hideLabel?: boolean | undefined
	/** What to do about it, under the bar once it's past `warn`: "Delete old recordings or upgrade." */
	readonly advice?: string | undefined
	/** A thinner bar, for a row in a list. */
	readonly thin?: boolean | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.sm, minWidth: 0, alignSelf: "stretch" },
	head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: t.space.md, minWidth: 0 },
	label: { ...t.type.control, flexShrink: 1, color: t.color.fg },
	value: { ...t.type.control, fontWeight: t.weight.regular, flexShrink: 0, color: t.color.muted, fontVariant: ["tabular-nums"] },
	track: { flexDirection: "row", height: 8, overflow: "hidden", borderRadius: t.corner.pill, backgroundColor: t.color.selected },
	thin: { height: 4 },
	fill: { height: "100%", borderRadius: t.corner.pill },
	note: { ...t.type.body, fontSize: t.font.sm },
	// breakdown
	split: { gap: t.space.xxs, backgroundColor: "transparent" },
	segment: { height: "100%", flexShrink: 1, minWidth: 2 },
	rest: { flexGrow: 1, height: "100%", backgroundColor: t.color.selected },
	legend: { flexDirection: "row", flexWrap: "wrap", columnGap: t.space.lg, rowGap: t.space.xs },
	legendItem: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	legendText: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted, fontVariant: ["tabular-nums"] },
	legendLabel: { color: t.color.fg },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill },
	free: { backgroundColor: t.color.selected, borderWidth: t.stroke.hairline, borderColor: t.color.lineStrong },
} as const))

const levelColor = (theme: Theme, level: MeterLevel) => (level === "critical" ? theme.color.danger : level === "warn" ? theme.color.caution : theme.color.fg)

const palette = (theme: Theme) => [theme.choice.blue, theme.choice.purple, theme.choice.green, theme.choice.orange, theme.choice.indigo, theme.choice.gray] as const

/** How much of a fixed amount is used. */
export const Meter = <M>(h: Native.H<M>, options: MeterOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const max = options.max ?? 100
	const value = Math.max(0, Math.min(max, options.value))
	const level = meterLevel(value, max, options.warn, options.critical, options.low)
	const words = options.valueText ?? formatPercent(max <= 0 ? 0 : value / max, 0, {}, localeRead(h)?.locale)
	const state = level === "ok" ? undefined : options.low === true ? (level === "critical" ? "Very low" : "Low") : level === "critical" ? (options.value > max ? "Over" : options.value === max ? "Full" : "Almost full") : "Getting full"
	const root = h.view
		.style(s.root)
		.prop("role", "meter")
		.prop("accessible", true)
		.prop("accessibilityLabel", options.label)
		.prop("accessibilityValue", { min: 0, max, now: value, text: state === undefined ? words : `${words}, ${state.toLowerCase()}` })
		.prop("testID", options.testID)
		.children(
			h.view.style(s.head).children(
				options.hideLabel === true ? h.view : h.text.style(s.label).prop("numberOfLines", 1).children(options.label),
				h.text.style(s.value).children(words),
			),
			h.view.style({ ...s.track, ...(options.thin === true ? s.thin : {}) }).children(
				h.view.style({ ...s.fill, width: `${max <= 0 ? 0 : (value / max) * 100}%`, backgroundColor: levelColor(theme, level) }),
			),
			state === undefined
				? null
				: h.text.style({ ...s.note, color: levelColor(theme, level) }).children(options.advice === undefined ? state : `${state}. ${options.advice}`),
		)
	return options.key === undefined ? root : root.key(options.key)
}

export interface MeterPart {
	readonly label: string
	readonly value: number
}

export interface MeterBreakdownOptions {
	/** Names the meter among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	readonly label: string
	/** What each part uses, largest first reads best; up to six. */
	readonly parts: ReadonlyArray<MeterPart>
	readonly max: number
	/** "GB", "seats": written after each number. */
	readonly unit?: string | undefined
	readonly locale?: string | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

/** How a fixed amount is split: storage by kind of file, seats by team. */
export const MeterBreakdown = <M>(h: Native.H<M>, options: MeterBreakdownOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const colors = palette(theme)
	const locale = options.locale ?? localeRead(h)?.locale
	const number = (n: number) => formatNumber(n, locale, { maximumFractionDigits: 1 })
	const unit = options.unit === undefined ? "" : ` ${options.unit}`
	// rounded, so 84.6 + 41.3 + … doesn't come out as 144.79999999999998
	const used = Math.round(options.parts.reduce((sum, p) => sum + Math.max(0, p.value), 0) * 1000) / 1000
	const total = Math.max(options.max, used)
	const words = `${number(used)} of ${number(options.max)}${unit}`
	const free = t(h, "meter.free")
	const root = h.view
		.style(s.root)
		.prop("role", "meter")
		.prop("accessible", true)
		.prop("accessibilityLabel", options.label)
		.prop("accessibilityValue", { min: 0, max: options.max, now: Math.min(used, options.max), text: words })
		// the legend is read as one sentence, since its rows are hidden inside the one stop
		.prop("accessibilityHint", [...options.parts.map((p) => `${p.label} ${number(p.value)}${unit}`), `${free} ${number(Math.max(0, options.max - used))}${unit}`].join(", "))
		.prop("testID", options.testID)
		.children(
			h.view.style(s.head).children(
				h.text.style(s.label).prop("numberOfLines", 1).children(options.label),
				h.text.style(s.value).children(words),
			),
			// parts sit side by side with a hairline gap, and what's free fills the rest
			h.view.style({ ...s.track, ...s.split }).children(
				...options.parts.map((part, i) =>
					h.view.key(part.label).style({ ...s.segment, backgroundColor: colors[i % 6], width: `${total <= 0 ? 0 : (Math.max(0, part.value) / total) * 100}%` })),
				h.view.key("rest").style(s.rest),
			),
			h.view.style(s.legend).children(
				...options.parts.map((part, i) =>
					h.view.key(part.label).style(s.legendItem).children(
						h.view.style({ ...s.dot, backgroundColor: colors[i % 6] }),
						h.text.style(s.legendText).children(h.text.style(s.legendLabel).children(part.label), `  ${number(part.value)}${unit}`),
					)),
				h.view.key("free").style(s.legendItem).children(
					h.view.style({ ...s.dot, ...s.free }),
					h.text.style(s.legendText).children(h.text.style(s.legendLabel).children(free), `  ${number(Math.max(0, options.max - used))}${unit}`),
				),
			),
		)
	return options.key === undefined ? root : root.key(options.key)
}
