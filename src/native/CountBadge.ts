import * as Animation from "@effect/ui-native/kit/Animation"
import type * as Native from "@effect/ui-native/Native"
import { formatCount, formatNumber } from "../domain/Format.ts"
import { localeRead } from "../locale/labels.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"

// CountBadge on a phone: how many are waiting: "3" beside Inbox, "99+" on a bell, or a dot when the
// number doesn't matter. A screen reader hears it as words ("3 unread messages"). `CountOverlay` pins
// it to the corner of an icon button or an avatar; give that button the count in its label too.
//
//   CountBadge(h, { count: 3, noun: "unread message" })
//   CountOverlay(h, { count: 12, noun: "notification" }, bellButton)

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
	/**
	 * `accent` (the default) for what needs you, `danger` for what's wrong, `quiet` for a plain tally,
	 * `alert` for what's unread on a tab or an app's icon: the system's red.
	 */
	readonly tone?: "accent" | "danger" | "quiet" | "alert" | undefined
	readonly showZero?: boolean | undefined
	readonly locale?: string | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	badge: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		alignSelf: "flex-start",
		flexShrink: 0,
		minWidth: 18,
		height: 18,
		paddingHorizontal: 5,
		borderRadius: t.corner.pill,
	},
	text: { fontSize: t.font.xs, fontWeight: t.weight.semibold, fontVariant: ["tabular-nums"] },
	quiet: { backgroundColor: t.color.selected },
	accent: { backgroundColor: t.color.accent },
	danger: { backgroundColor: t.color.danger },
	alert: { backgroundColor: t.color.badge },
	dot: { minWidth: 8, width: 8, height: 8, paddingHorizontal: 0 },
	// over an icon: a ring in the surface's color keeps it apart from what's under it. The badge hangs
	// from a zero-width corner at the target's end edge, overlapping it by 12, so it sits at the top
	// end corner of a target of any width (a percent offset doesn't resolve on iOS)
	corner: { position: "absolute", top: -6, end: 0, width: 0, height: 0 },
	cornerDot: { top: 0 },
	over: { position: "absolute", top: 0, start: -12, borderWidth: 2, borderColor: t.color.panel, boxSizing: "content-box" },
	overDot: { start: -8 },
	// Android's badges wear no ring; the 2 the ring took stays, so the badge sits where it did
	overAndroid: { borderWidth: 0, margin: t.space.xxs },
	anchor: { alignSelf: "flex-start" },
} as const))

const ink = (t: Theme, tone: CountBadgeOptions["tone"]) =>
	tone === "quiet" ? t.color.muted : tone === "alert" ? t.color.badgeFg : t.color.accentFg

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

const draw = <M>(h: Native.H<M>, options: CountBadgeOptions, over: boolean) => {
	if (options.dot !== true && (options.count ?? 0) <= 0 && options.showZero !== true) return null
	const theme = themeOf(h)
	const s = styles(theme)
	const tone = options.tone ?? "accent"
	const locale = options.locale ?? localeRead(h)?.locale
	const words = countWords(locale === undefined ? options : { ...options, locale })
	const badge = h.view
		.style({ ...s.badge, ...s[tone], ...(options.dot === true ? s.dot : {}), ...(over ? s.over : {}), ...(over && options.dot === true ? s.overDot : {}), ...(over && theme.os === "android" ? s.overAndroid : {}) })
		.prop("accessible", words !== "")
		.prop("accessibilityLabel", words)
		.prop("testID", options.testID)
		// a count that appears grows in, so a new one catches the eye
		.pipe(Animation.style({ opacity: 1, transform: [{ scale: 1 }] }, Animation.timing({ duration: theme.motion.fast }), { opacity: 0, transform: [{ scale: theme.motion.pop }] }))
		.children(
			options.dot === true
				? null
				: // a count stays a badge at any text size: it grows a little, and a screen reader says it
				h.text.style({ ...s.text, color: ink(theme, tone) }).prop("numberOfLines", 1).prop("maxFontSizeMultiplier", 1.2).children(countText(options.count ?? 0, options.max, locale)),
		)
	return over ? h.view.style({ ...s.corner, ...(options.dot === true ? s.cornerDot : {}) }).prop("pointerEvents", "none").children(badge) : badge
}

/** A count, or a dot, in a pill: "3", "99+". */
export const CountBadge = <M>(h: Native.H<M>, options: CountBadgeOptions) => draw(h, options, false)

/** Pins a count, or a dot, to the top corner of what it's about: an icon button, an avatar. */
export const CountOverlay = <M, R = never>(h: Native.H<M>, options: CountBadgeOptions, target: Native.NoTextInput<M, R>) =>
	h.view.style(styles(themeOf(h)).anchor).children(target, draw(h, options, true))
