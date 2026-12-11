import * as Animation from "@effect/ui-native/kit/Animation"
import type * as Native from "@effect/ui-native/Native"
import { type Theme, themed, themeOf } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

// Skeleton on a phone: grey shapes in the place of content that's loading. Build one from the real
// layout, a text line for each line of text at its font size, a circle for an avatar, a block for an
// image, so nothing moves when the content arrives. The shapes breathe in place.
//
//   SkeletonGroup(h, { label: "Loading issues" }).children(
//     Skeleton(h, { shape: "circle" }),
//     Skeleton(h, { text: "base", lines: 2 }),
//   )

export type SkeletonText = "xs" | "sm" | "base" | "lg" | "xl" | "xxl"

export interface SkeletonOptions {
	/**
	 * `text` for a line of text (pass `text` for its size), `circle` for an avatar or an icon, `rect`
	 * for an image, a chart or a field. `text` when `text` or `lines` is given, `rect` otherwise.
	 */
	readonly shape?: "text" | "circle" | "rect" | undefined
	/** The font size of the text it stands in for, so the line is as tall as the text will be; `base` by default. */
	readonly text?: SkeletonText | undefined
	/** Lines of a paragraph, the last one shorter; 1 by default. */
	readonly lines?: number | undefined
	/** The width the real content takes: `120` for a short title, `"60%"`; the whole row by default. */
	readonly width?: number | `${number}%` | undefined
	/** The height the real content takes, for a circle or a block. */
	readonly height?: number | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

// line heights the browser gives each text size, so a line of skeleton is as tall as its text
const leading: Readonly<Record<SkeletonText, number>> = { xs: 1.4, sm: 1.4, base: 1.5, lg: 1.4, xl: 1.3, xxl: 1.2 }

const styles = themed((t) => ({
	shape: { flexShrink: 0, backgroundColor: t.color.selected },
	rect: { width: "100%", height: 96, borderRadius: t.corner.control },
	circle: { width: 32, height: 32, borderRadius: t.corner.pill },
	text: { width: "100%", borderRadius: t.corner.tag },
	lines: { width: "100%", minWidth: 0 },
	// the last line of a paragraph stops short, so the block reads as text and not a grid
	last: { width: "62%" },
	group: { gap: t.space.md, minWidth: 0 },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.lg, height: t.density.row - 4 },
} as const))

/**
 * One breath, down and back, over and over: for a shape that's busy without travelling. The kit
 * hands the config to the native frames driver as is, and `iterations: -1` loops it there.
 */
export const breath = (t: Theme): Animation.Transition => {
	const once = Animation.timing({ duration: t.motion.slow * 8, easing: (x) => Math.sin(Math.PI * x) })
	return { config: { ...once.config, iterations: -1 } }
}

const breathe = <B extends Native.Element<any, any, any, any, any>>(t: Theme, element: B): B =>
	element.pipe(Animation.style({ opacity: 0.5 }, breath(t), { opacity: 1 }))

const size = (options: SkeletonOptions) => ({
	...(options.width === undefined ? {} : { width: options.width }),
	...(options.height === undefined ? {} : { height: options.height }),
})

/** One placeholder shape. Put shapes in a `SkeletonGroup`, which says what's loading. */
export const Skeleton = <M>(h: Native.H<M>, options: SkeletonOptions = {}) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const shape = options.shape ?? (options.text !== undefined || options.lines !== undefined ? "text" : "rect")
	const hidden = <B extends Native.Element<any, any, any, any, any>>(b: B): B =>
		b.prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).prop("testID", options.testID)
	if (shape !== "text") return hidden(breathe(theme, h.view.style({ ...s.shape, ...s[shape], ...size(options) })))
	const font = theme.font[options.text ?? "base"]
	const bar = Math.round(font * 0.72)
	const line = { ...s.shape, ...s.text, height: bar, marginVertical: (font * leading[options.text ?? "base"] - bar) / 2 }
	const lines = Math.max(1, Math.floor(options.lines ?? 1))
	if (lines === 1) return hidden(breathe(theme, h.view.style({ ...line, ...size(options) })))
	return hidden(
		h.view.style({ ...s.lines, ...size(options) }).children(
			Array.from({ length: lines }, (_, i) => breathe(theme, h.view.key(String(i)).style({ ...line, ...(i === lines - 1 ? s.last : {}) }))),
		),
	)
}

export interface SkeletonGroupOptions {
	/** What's loading, read once to a screen reader: "Loading issues". */
	readonly label: string
	/**
	 * Wait 300 ms before showing, so a load that finishes quickly shows nothing at all; true by default.
	 * Turn it off when the placeholder is the first paint of a screen.
	 */
	readonly delay?: boolean | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

/**
 * Wraps a loading placeholder: one busy stop for a screen reader, named by `label`, and the short
 * delay that stops a flash. Add the shapes with `.children(...)`, laid out as the real content will be.
 */
export const SkeletonGroup = <M>(h: Native.H<M>, options: SkeletonGroupOptions) => {
	const theme = themeOf(h)
	const group = h.view
		.style(styles(theme).group)
		.prop("accessible", true)
		.prop("accessibilityLabel", options.label)
		.prop("accessibilityState", a11yState({ busy: true }))
		.prop("testID", options.testID)
	return options.delay === false
		? group
		: group.pipe(Animation.style({ opacity: 1 }, Animation.timing({ duration: theme.motion.slow, delay: 300 }), { opacity: 0 }))
}

export interface SkeletonListOptions {
	/** What's loading, read once to a screen reader: "Loading members". */
	readonly label: string
	/** Lines of text, list rows with a leading mark, or one block such as a card or a chart; `text` by default. */
	readonly shape?: "text" | "rows" | "block" | undefined
	/** How many lines or rows; 3 by default. */
	readonly count?: number | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

// line widths vary so the placeholder reads as text, not a grid
const widths = ["92%", "76%", "84%", "64%", "88%", "70%"] as const

/**
 * A ready-made placeholder for a panel whose layout isn't worth drawing: lines, rows or one block.
 *
 *   SkeletonList(h, { label: "Loading members", shape: "rows", count: 5 })
 */
export const SkeletonList = <M>(h: Native.H<M>, options: SkeletonListOptions) => {
	const s = styles(themeOf(h))
	const count = Math.max(1, Math.floor(options.count ?? 3))
	const shape = options.shape ?? "text"
	const rows: ReadonlyArray<Native.NoTextInput<M>> =
		shape === "block"
			? [Skeleton(h, { height: 96 })]
			: Array.from({ length: count }, (_, i) =>
					shape === "rows"
						? h.view.key(String(i)).style(s.row).children(Skeleton(h, { shape: "circle", width: 16, height: 16 }), Skeleton(h, { text: "sm", width: widths[i % widths.length]! }))
						: h.view.key(String(i)).children(Skeleton(h, { text: "sm", width: widths[i % widths.length]! })))
	return SkeletonGroup(h, { label: options.label, ...(options.testID === undefined ? {} : { testID: options.testID }) }).children(...rows)
}
