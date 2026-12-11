import type { Html } from "effect/ui/html"
import { Meter as KitMeter } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { choice, color, corner, font, space, weight } from "./tokens.stylex.ts"
import { labels, localeOf } from "./Locale.ts"
import { meterLabels } from "./locale/en/meter.ts"

const { t } = labels(meterLabels)

// Meter: how much of a fixed amount is used, read at a glance: a server's disk and memory, a
// battery, a drive's storage by kind of file. It stands still, unlike Progress, which moves toward
// done. Past `warn` the bar turns amber and past `critical` red, and the words say so as well as the
// color; with `low` it's the other way round, for a battery or a health score where too little is the
// problem. For a plan's limits and what happens at them, see Usage.
//
//   Meter(h, { label: "Disk", value: 412, max: 500, valueText: "412 of 500 GB" })
//   MeterBreakdown(h, { label: "Storage", max: 50, unit: "GB", parts: [{ label: "Videos", value: 22 }, …] })
//
// It's the kit's Meter: role="meter" with its value, range and words, named by its label.

const values = stylex.create({ fill: (share: string) => ({ inlineSize: share }) })

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, minInlineSize: 0 },
	head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md, minInlineSize: 0, fontSize: font.sm },
	label: { fontWeight: weight.medium, color: color.fg, minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	value: { flexShrink: 0, color: color.muted, fontVariantNumeric: "tabular-nums" },
	track: { position: "relative", display: "flex", blockSize: 8, overflow: "hidden", borderRadius: corner.pill, backgroundColor: color.selected },
	thin: { blockSize: 4 },
	fill: { position: "absolute", insetBlock: 0, borderRadius: corner.pill, backgroundColor: color.fg },
	ok: { backgroundColor: color.fg },
	warn: { backgroundColor: color.caution },
	critical: { backgroundColor: color.danger },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
	noteWarn: { color: color.caution },
	noteCritical: { color: color.danger },
	// breakdown
	split: { gap: space.xxs, backgroundColor: "transparent" },
	segment: { blockSize: "100%", flexShrink: 1, minInlineSize: 2 },
	rest: { flexGrow: 1, blockSize: "100%", backgroundColor: color.selected },
	legend: { display: "flex", flexWrap: "wrap", gap: space.lg, margin: 0, padding: 0, listStyle: "none", fontSize: font.sm, color: color.muted },
	legendItem: { display: "inline-flex", alignItems: "center", gap: space.xs, fontVariantNumeric: "tabular-nums" },
	dot: { inlineSize: 8, blockSize: 8, borderRadius: corner.pill, flexShrink: 0 },
	legendLabel: { color: color.fg },
	free: { backgroundColor: color.selected, boxShadow: `inset 0 0 0 1px ${color.lineStrong}` },
})

const palette = stylex.create({
	0: { backgroundColor: choice.blue },
	1: { backgroundColor: choice.purple },
	2: { backgroundColor: choice.green },
	3: { backgroundColor: choice.orange },
	4: { backgroundColor: choice.indigo },
	5: { backgroundColor: choice.gray },
})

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
	readonly style?: Style | undefined
}

/** How much of a fixed amount is used. */
export const Meter = <M>(h: Html.H<M>, options: MeterOptions) => {
	const max = options.max ?? 100
	const value = Math.max(0, Math.min(max, options.value))
	const level = meterLevel(value, max, options.warn, options.critical, options.low)
	const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 0 }).format(max <= 0 ? 0 : value / max)
	const words = options.valueText ?? percent
	const state = level === "ok" ? undefined : options.low === true ? (level === "critical" ? "Very low" : "Low") : level === "critical" ? (options.value > max ? "Over" : options.value === max ? "Full" : "Almost full") : "Getting full"
	return KitMeter(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: { value, min: 0, max, valueText: state === undefined ? words : `${words}, ${state.toLowerCase()}` },
		view: (meter) =>
			meter.root(h.div).attrs(sx(styles.root, options.style)).children(
				h.div.attrs(sx(styles.head)).children(
					meter.label(h.span).attrs(sx(styles.label, options.hideLabel && visuallyHidden)).children(options.label),
					meter.value(h.span).attrs({ "aria-hidden": "true", ...sx(styles.value) }).children(words),
				),
				meter.track(h.div).attrs(sx(styles.track, options.thin && styles.thin)).children(meter.indicator(h.div).attrs(sx(styles.fill, styles[level]))),
				state === undefined
					? null
					: h.p.attrs(sx(styles.note, level === "critical" ? styles.noteCritical : styles.noteWarn)).children(options.advice === undefined ? state : `${state}. ${options.advice}`),
			),
	})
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
	readonly style?: Style | undefined
}

/** How a fixed amount is split: storage by kind of file, seats by team. */
export const MeterBreakdown = <M>(h: Html.H<M>, options: MeterBreakdownOptions) => {
	const number = new Intl.NumberFormat(localeOf(h, options.locale), { maximumFractionDigits: 1 })
	const unit = options.unit === undefined ? "" : ` ${options.unit}`
	// rounded, so 84.6 + 41.3 + … doesn't come out as 144.79999999999998
	const used = Math.round(options.parts.reduce((sum, p) => sum + Math.max(0, p.value), 0) * 1000) / 1000
	const total = Math.max(options.max, used)
	const words = `${number.format(used)} of ${number.format(options.max)}${unit}`
	return KitMeter(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: { value: Math.min(used, options.max), min: 0, max: options.max, valueText: words },
		view: (meter) =>
			meter.root(h.div).attrs(sx(styles.root, options.style)).children(
				h.div.attrs(sx(styles.head)).children(
					meter.label(h.span).attrs(sx(styles.label)).children(options.label),
					meter.value(h.span).attrs({ "aria-hidden": "true", ...sx(styles.value) }).children(words),
				),
				// parts sit side by side with a hairline gap, and what's free fills the rest
				meter.track(h.div).attrs(sx(styles.track, styles.split)).children(
					...options.parts.map((part, i) =>
						h.div
							.key(part.label)
							.attrs(sx(styles.segment, palette[(i % 6) as 0 | 1 | 2 | 3 | 4 | 5], values.fill(`${total <= 0 ? 0 : (Math.max(0, part.value) / total) * 100}%`)))),
					h.div.key("rest").attrs(sx(styles.rest)),
				),
				h.ul.attrs(sx(styles.legend)).children(
					options.parts.map((part, i) =>
						h.li.key(part.label).attrs(sx(styles.legendItem)).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, palette[(i % 6) as 0 | 1 | 2 | 3 | 4 | 5]) }),
							h.span.attrs(sx(styles.legendLabel)).children(part.label),
							`${number.format(part.value)}${unit}`,
						)),
					h.li.key("free").attrs(sx(styles.legendItem)).children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, styles.free) }),
						h.span.attrs(sx(styles.legendLabel)).children(t(h, "meter.free")),
						`${number.format(Math.max(0, options.max - used))}${unit}`,
					),
				),
			),
	})
}
