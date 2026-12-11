import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { formatCount, formatNumber } from "./domain/Format.ts"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { color, corner, font, leading, motion, weight } from "./tokens.stylex.ts"
import { localeOf } from "./Locale.ts"

// CountBadge: how many are waiting: "3" beside Inbox in a sidebar, "99+" on a bell, or a plain dot
// when the number doesn't matter. It reads as words ("3 unread messages"), so a screen reader hears
// what the number counts. Over an icon button, `CountOverlay` pins it to the icon's corner; give
// the button the count in its own label too, since a label replaces what's inside it.
//
//   h.a.attrs({ href: "/inbox" }).children("Inbox", CountBadge(h, { count: 3, noun: "unread message" }))
//   CountOverlay(h, { count: 12, noun: "notification" }, bellButton)
//   CountBadge(h, { dot: true, label: "New activity" })

// a count that appears grows in, so a new one catches the eye
const appear = stylex.keyframes({ from: { transform: `scale(${motion.pop})`, opacity: 0 }, to: { transform: "scale(1)", opacity: 1 } })

const styles = stylex.create({
	badge: {
		boxSizing: "border-box",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		minInlineSize: 18,
		blockSize: 18,
		paddingInline: 5,
		borderRadius: corner.pill,
		fontSize: font.xs,
		fontWeight: weight.semibold,
		lineHeight: leading.solid,
		fontVariantNumeric: "tabular-nums",
		whiteSpace: "nowrap",
		verticalAlign: "middle",
		animationName: appear,
		animationDuration: { default: motion.fast, "@media (prefers-reduced-motion: reduce)": "0s" },
		animationTimingFunction: motion.ease,
	},
	quiet: { backgroundColor: color.selected, color: color.muted },
	accent: { backgroundColor: color.accent, color: color.accentFg },
	danger: { backgroundColor: color.danger, color: color.accentFg },
	dot: { minInlineSize: 8, inlineSize: 8, blockSize: 8, paddingInline: 0 },
	// over an icon: a ring in the surface's color keeps it apart from the icon under it
	// it hangs off the corner, outward, however wide the number
	over: { position: "absolute", insetBlockStart: -6, insetInlineStart: "calc(100% - 12px)", boxShadow: `0 0 0 2px ${color.panel}`, pointerEvents: "none" },
	overDot: { insetBlockStart: 0, insetInlineStart: "calc(100% - 8px)" },
	anchor: { position: "relative", display: "inline-flex" },
})

export interface CountBadgeOptions {
	/** How many. Nothing is drawn at 0, unless `showZero`. */
	readonly count?: number | undefined
	/** What it counts, singular: "unread message". The plural adds an s; give `nouns` otherwise. */
	readonly noun?: string | undefined
	/** The plural when it isn't the noun and an s: "replies". */
	readonly nouns?: string | undefined
	/** Above this it reads "99+". 99 by default. */
	readonly max?: number | undefined
	/** A dot instead of a number. */
	readonly dot?: boolean | undefined
	/** What the dot means, for a screen reader: "New activity". */
	readonly label?: string | undefined
	/** `accent` (the default) for what needs you, `danger` for what's wrong, `quiet` for a plain tally. */
	readonly tone?: "accent" | "danger" | "quiet" | undefined
	readonly showZero?: boolean | undefined
	readonly locale?: string | undefined
	readonly style?: Style | undefined
}

/** What the badge shows: "7", or "99+" past `max`. */
export const countText = (count: number, max = 99, locale?: string): string =>
	count > max ? `${formatNumber(max, locale)}+` : formatNumber(count, locale)

/** What it says: "3 unread messages", "More than 99 notifications". */
export const countWords = (options: CountBadgeOptions): string => {
	if (options.dot === true) return options.label ?? ""
	const count = options.count ?? 0
	const max = options.max ?? 99
	const noun = options.noun ?? "item"
	if (count <= max) return formatCount(count, noun, options.nouns, options.locale)
	return `More than ${formatCount(max, noun, options.nouns ?? `${noun}s`, options.locale)}`
}

const shown = (options: CountBadgeOptions) => options.dot === true || (options.count ?? 0) > 0 || options.showZero === true

const draw = <M>(h: Html.H<M>, options: CountBadgeOptions, over: boolean): View.Content<M> | null =>
	!shown(options)
		? null
		: h.span.attrs(sx(styles.badge, styles[options.tone ?? "accent"], options.dot && styles.dot, over && styles.over, over && options.dot && styles.overDot, options.style)).children(
			options.dot === true ? null : h.span.attrs({ "aria-hidden": "true" }).children(countText(options.count ?? 0, options.max, localeOf(h, options.locale))),
			h.span.attrs(sx(visuallyHidden)).children(countWords(options)),
		)

/** A count, or a dot, in a pill: "3", "99+". */
export const CountBadge = <M>(h: Html.H<M>, options: CountBadgeOptions): View.Content<M> | null => draw(h, options, false)

/** Pins a count, or a dot, to the top corner of what it's about: an icon button, an avatar. */
export const CountOverlay = <M>(h: Html.H<M>, options: CountBadgeOptions, target: View.Content<M>): View.Content<M> =>
	h.span.attrs(sx(styles.anchor)).children(target, draw(h, options, true))
