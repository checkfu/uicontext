import * as Animation from "@effect/ui-native/kit/Animation"
import type * as Native from "@effect/ui-native/Native"
import { formatPercent } from "../domain/Format.ts"
import { localeRead } from "../locale/labels.ts"
import { PathIcon } from "./Icon.ts"
import { breath } from "./Skeleton.ts"
import { type Theme, themed, themeOf, trackOf } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

// Progress on a phone: how far a task has got, as a bar or a ring. Pass `value: null` while the amount is
// unknown, and the bar breathes instead of filling. A screen reader hears the label and the value
// together: "Uploading 3 of 5 files, 62%".
//
//   Progress(h, { label: "Uploading 3 of 5 files", value: 62 })
//   ProgressCircle(h, { label: "Storage", value: 0.8, max: 1, valueText: "8 of 10 GB" })

export type ProgressTone = "accent" | "success" | "warning" | "danger" | "info"

export interface ProgressOptions {
	/** names the bar among others in the same view; needed for more than one */
	readonly key?: string | undefined
	/** How far along, from `min` to `max`, or `null` while the amount is unknown. */
	readonly value: number | null
	/** `0` by default. */
	readonly min?: number | undefined
	/** `100` by default. */
	readonly max?: number | undefined
	/** What's in progress: "Uploading 3 of 5 files". Shown above the bar, and its name. */
	readonly label: string
	/** Hide the label but keep it as the bar's name, for a bar whose meaning is plain from where it sits. */
	readonly hideLabel?: boolean | undefined
	/** The value as words, when a percentage isn't the clearest: "8 of 10 GB". */
	readonly valueText?: string | undefined
	/** Show the value beside the label; true by default. */
	readonly showValue?: boolean | undefined
	/** The bar's thickness; `md` by default. */
	readonly size?: "sm" | "md" | "lg" | undefined
	/** Its color, by what it means; `accent` by default. Use `danger` for a quota nearly used up. */
	readonly tone?: ProgressTone | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.sm, minWidth: 0, alignSelf: "stretch" },
	head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: t.space.lg, minWidth: 0 },
	label: { ...t.type.control, flexShrink: 1, color: t.color.fg },
	value: { ...t.type.control, fontWeight: t.weight.regular, flexShrink: 0, color: t.color.muted, fontVariant: ["tabular-nums"] },
	track: { height: 6, overflow: "hidden", borderRadius: t.corner.pill, backgroundColor: t.color.selected },
	sm: { height: 4 },
	md: {},
	lg: { height: 10 },
	fill: { height: "100%", borderRadius: t.corner.pill },
} as const))

/** Where a value sits between `min` and `max`, 0 to 100, or null when it's unknown. */
export const percentOf = (value: number | null, min = 0, max = 100): number | null =>
	value === null ? null : max <= min ? 0 : Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100))

/** The tone's color. */
export const toneColor = (t: Theme, tone: ProgressTone = "accent") => t.color[tone]

export const Progress = <M>(h: Native.H<M>, options: ProgressOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const min = options.min ?? 0
	const max = options.max ?? 100
	const percent = percentOf(options.value, min, max)
	const locale = localeRead(h)?.locale
	const words = percent === null ? undefined : (options.valueText ?? formatPercent(percent / 100, 0, {}, locale))
	const showValue = options.showValue !== false && words !== undefined
	const fill = h.view.style({ ...s.fill, backgroundColor: toneColor(theme, options.tone), width: `${percent ?? 100}%` })
	const root = h.view
		.style(s.root)
		.prop("role", "progressbar")
		.prop("accessible", true)
		.prop("accessibilityLabel", options.label)
		.prop("accessibilityValue", percent === null ? {} : { min, max, now: options.value ?? min, ...(words === undefined ? {} : { text: words }) })
		.prop("accessibilityState", a11yState({ busy: percent === null || percent < 100 }))
		.prop("testID", options.testID)
		.children(
			options.hideLabel === true && !showValue
				? null
				: h.view.style(s.head).children(
						options.hideLabel === true ? h.view : h.text.style(s.label).prop("numberOfLines", 1).children(options.label),
						showValue ? h.text.style(s.value).children(words) : null,
					),
			h.view.style({ ...s.track, ...s[options.size ?? "md"] }).children(
				// an unknown amount: the whole bar breathes, so it reads as busy without travelling
				percent === null ? fill.pipe(Animation.style({ opacity: 0.4 }, breath(theme), { opacity: 1 })) : fill,
			),
		)
	return options.key === undefined ? root : root.key(options.key)
}

const RINGS = {
	sm: { box: 20, stroke: 2.5 },
	md: { box: 40, stroke: 3.5 },
	lg: { box: 64, stroke: 5 },
} as const

const ring = themed((t) => ({
	root: { flexDirection: "row", alignItems: "center", gap: t.space.md, minWidth: 0 },
	box: { alignItems: "center", justifyContent: "center", flexShrink: 0 },
	layer: { position: "absolute", top: 0, start: 0 },
	inside: { fontSize: t.font.xs, fontWeight: t.weight.semibold, letterSpacing: trackOf(t, "title", t.font.xs), color: t.color.fg, fontVariant: ["tabular-nums"] },
	insideLg: { fontSize: t.font.sm },
	text: { minWidth: 0, flexShrink: 1 },
	label: { ...t.type.control, color: t.color.fg },
	detail: { ...t.type.control, fontWeight: t.weight.regular, color: t.color.muted, fontVariant: ["tabular-nums"] },
} as const))

/** A circle's outline from the top, clockwise, for `share` of the way round (0 to 1). */
export const arcPath = (box: number, stroke: number, share: number): string => {
	const r = (box - stroke) / 2
	const c = box / 2
	if (share >= 1) return `M${c} ${c - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}`
	const angle = share * 2 * Math.PI
	const x = c + r * Math.sin(angle)
	const y = c - r * Math.cos(angle)
	return `M${c} ${c - r}A${r} ${r} 0 ${share > 0.5 ? 1 : 0} 1 ${x.toFixed(3)} ${y.toFixed(3)}`
}

export interface ProgressCircleOptions extends Omit<ProgressOptions, "size" | "hideLabel"> {
	/** `sm` (20pt) sits in a row of text, `md` (40pt) in a card, `lg` (64pt) leads a panel; `md` by default. */
	readonly size?: "sm" | "md" | "lg" | undefined
	/**
	 * Show the label and the value beside the ring; true by default. Without it the label still names
	 * the ring for a screen reader.
	 */
	readonly showLabel?: boolean | undefined
}

/** A ring that fills clockwise toward `max`, or breathes while the amount is unknown. */
export const ProgressCircle = <M>(h: Native.H<M>, options: ProgressCircleOptions) => {
	const theme = themeOf(h)
	const s = ring(theme)
	const size = options.size ?? "md"
	const { box, stroke } = RINGS[size]
	const min = options.min ?? 0
	const max = options.max ?? 100
	const percent = percentOf(options.value, min, max)
	const words = percent === null ? undefined : (options.valueText ?? formatPercent(percent / 100, 0, {}, localeRead(h)?.locale))
	const inside = size !== "sm" && percent !== null && options.showValue !== false && options.valueText === undefined
	const showLabel = options.showLabel !== false
	const layer = (d: string, color: string) => h.view.style(s.layer).children(PathIcon(h, d, { size: box, viewBox: box, strokeWidth: stroke, color }))
	// an unknown amount shows a quarter of the ring, breathing; a sliver at 0% would read as started, so nothing is drawn
	const shown = percent === null ? 0.25 : percent / 100
	const fill = shown === 0 ? null : layer(arcPath(box, stroke, shown), toneColor(theme, options.tone))
	const root = h.view
		.style(s.root)
		.prop("role", "progressbar")
		.prop("accessible", true)
		.prop("accessibilityLabel", options.label)
		.prop("accessibilityValue", percent === null ? {} : { min, max, now: options.value ?? min, ...(words === undefined ? {} : { text: words }) })
		.prop("accessibilityState", a11yState({ busy: percent === null || percent < 100 }))
		.prop("testID", options.testID)
		.children(
			h.view.style({ ...s.box, width: box, height: box }).children(
				layer(arcPath(box, stroke, 1), theme.color.selected),
				fill !== null && percent === null ? fill.pipe(Animation.style({ opacity: 0.4 }, breath(theme), { opacity: 1 })) : fill,
				inside ? h.text.style({ ...s.inside, ...(size === "lg" ? s.insideLg : {}) }).children(words) : null,
			),
			showLabel
				? h.view.style(s.text).children(
						h.text.style(s.label).prop("numberOfLines", 1).children(options.label),
						!inside && words !== undefined && options.showValue !== false ? h.text.style(s.detail).children(words) : null,
					)
				: null,
		)
	return options.key === undefined ? root : root.key(options.key)
}
