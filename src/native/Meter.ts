import type * as Native from "@effect/ui-native/Native"
import { labels, localeRead } from "../locale/labels.ts"
import { meterLabels } from "../locale/en/meter.ts"
import { breakdownReading, type MeterLevel, meterLevel, type MeterPart, meterReading } from "../Meter.core.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"

export { type MeterLevel, meterLevel, type MeterPart }

const { t } = labels(meterLabels)

// Meter on a phone: how much of a fixed amount is used: a disk, a battery, storage by kind of file.
// It stands still, unlike Progress. Past `warn` the bar turns amber and past `critical` red, and the
// words say so as well as the color; with `low` it's the other way round, for a battery.
//
//   Meter(h, { label: "Disk", value: 412, max: 500, valueText: "412 of 500 GB" })
//   MeterBreakdown(h, { label: "Storage", max: 50, unit: "GB", parts: [{ label: "Videos", value: 22 }] })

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
	const { max, value, share, level, words, state, spoken } = meterReading(h, options)
	const root = h.view
		.style(s.root)
		.prop("role", "meter")
		.prop("accessible", true)
		.prop("accessibilityLabel", options.label)
		.prop("accessibilityValue", { min: 0, max, now: value, text: spoken })
		.prop("testID", options.testID)
		.children(
			h.view.style(s.head).children(
				options.hideLabel === true ? h.view : h.text.style(s.label).prop("numberOfLines", 1).children(options.label),
				h.text.style(s.value).children(words),
			),
			h.view.style({ ...s.track, ...(options.thin === true ? s.thin : {}) }).children(
				h.view.style({ ...s.fill, width: `${share * 100}%`, backgroundColor: levelColor(theme, level) }),
			),
			state === undefined
				? null
				: h.text.style({ ...s.note, color: levelColor(theme, level) }).children(options.advice === undefined ? state : `${state}. ${options.advice}`),
		)
	return options.key === undefined ? root : root.key(options.key)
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
	const { value, words, amount, free, width } = breakdownReading(options, options.locale ?? localeRead(h)?.locale)
	const freeLabel = t(h, "meter.free")
	const root = h.view
		.style(s.root)
		.prop("role", "meter")
		.prop("accessible", true)
		.prop("accessibilityLabel", options.label)
		.prop("accessibilityValue", { min: 0, max: options.max, now: value, text: words })
		// the legend is read as one sentence, since its rows are hidden inside the one stop
		.prop("accessibilityHint", [...options.parts.map((p) => `${p.label} ${amount(p.value)}`), `${freeLabel} ${free}`].join(", "))
		.prop("testID", options.testID)
		.children(
			h.view.style(s.head).children(
				h.text.style(s.label).prop("numberOfLines", 1).children(options.label),
				h.text.style(s.value).children(words),
			),
			// parts sit side by side with a hairline gap, and what's free fills the rest
			h.view.style({ ...s.track, ...s.split }).children(
				...options.parts.map((part, i) =>
					h.view.key(String(i)).style({ ...s.segment, backgroundColor: colors[i % 6], width: width(part) })),
				h.view.key("rest").style(s.rest),
			),
			h.view.style(s.legend).children(
				...options.parts.map((part, i) =>
					h.view.key(String(i)).style(s.legendItem).children(
						h.view.style({ ...s.dot, backgroundColor: colors[i % 6] }),
						h.text.style(s.legendText).children(h.text.style(s.legendLabel).children(part.label), `  ${amount(part.value)}`),
					)),
				h.view.key("free").style(s.legendItem).children(
					h.view.style({ ...s.dot, ...s.free }),
					h.text.style(s.legendText).children(h.text.style(s.legendLabel).children(freeLabel), `  ${free}`),
				),
			),
		)
	return options.key === undefined ? root : root.key(options.key)
}
