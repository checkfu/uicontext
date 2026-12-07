import * as Animation from "@effect/ui-native/kit/Animation"
import type * as Native from "@effect/ui-native/Native"
import { formatPercent } from "../domain/Format.ts"
import { localeRead } from "../locale/labels.ts"
import { breath } from "./Skeleton.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"

// Progress on a phone: how far a task has got, as a bar. Pass `value: null` while the amount is
// unknown, and the bar breathes instead of filling. A screen reader hears the label and the value
// together: "Uploading 3 of 5 files, 62%".
//
//   Progress(h, { label: "Uploading 3 of 5 files", value: 62 })

export type ProgressTone = "accent" | "success" | "warning" | "danger" | "info"

export interface ProgressOptions {
	/** names the bar among others in the same view; needed for more than one */
	readonly key?: string
	/** How far along, from `min` to `max`, or `null` while the amount is unknown. */
	readonly value: number | null
	/** `0` by default. */
	readonly min?: number
	/** `100` by default. */
	readonly max?: number
	/** What's in progress: "Uploading 3 of 5 files". Shown above the bar, and its name. */
	readonly label: string
	/** Hide the label but keep it as the bar's name, for a bar whose meaning is plain from where it sits. */
	readonly hideLabel?: boolean
	/** The value as words, when a percentage isn't the clearest: "8 of 10 GB". */
	readonly valueText?: string
	/** Show the value beside the label; true by default. */
	readonly showValue?: boolean
	/** The bar's thickness; `md` by default. */
	readonly size?: "sm" | "md" | "lg"
	/** Its color, by what it means; `accent` by default. Use `danger` for a quota nearly used up. */
	readonly tone?: ProgressTone
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string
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
		.prop("accessibilityState", { busy: percent === null || percent < 100 })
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
