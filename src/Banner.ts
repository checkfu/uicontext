import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeSource } from "./Locale.ts"
import { bannerLabels } from "./locale/en/banner.ts"

const { t } = labels(bannerLabels)

// Banner: one line across the top of an app or a page about the whole product: scheduled
// maintenance, a trial that ends Friday, a payment that failed, read-only mode during an incident.
// It says what's happening and what to do, offers one action, and can be dismissed when it's news
// rather than a state that still holds.
//
//   Banner(h, { tone: "warning", title: "Your trial ends in 3 days.", action: { label: "Choose a plan", href: "/billing" },
//     onDismiss: Msg.DismissedTrialBanner() })
//
// It's a labelled region, found by landmark navigation; it doesn't interrupt a screen reader. Use
// Toast for news that comes and goes, and Alert for a message about one part of a page.

const styles = stylex.create({
	root: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minInlineSize: 0,
		minBlockSize: 40,
		paddingBlock: space.sm,
		paddingInlineStart: space.lg,
		paddingInlineEnd: space.sm,
		fontSize: font.sm,
		lineHeight: leading.label,
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
	},
	// inside a page rather than across the top: a rounded card
	inset: { borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid" },
	neutral: { backgroundColor: color.raised, borderColor: color.line, color: color.fg },
	info: { backgroundColor: `color-mix(in srgb, ${color.info} 10%, ${color.panel})`, borderColor: `color-mix(in srgb, ${color.info} 30%, ${color.panel})`, color: color.fg },
	warning: { backgroundColor: `color-mix(in srgb, ${color.caution} 14%, ${color.panel})`, borderColor: `color-mix(in srgb, ${color.caution} 34%, ${color.panel})`, color: color.fg },
	danger: { backgroundColor: `color-mix(in srgb, ${color.danger} 14%, ${color.panel})`, borderColor: `color-mix(in srgb, ${color.danger} 45%, ${color.panel})`, color: color.fg },
	icon: { flexShrink: 0, inlineSize: 16, blockSize: 16 },
	iconInfo: { color: color.info },
	iconWarning: { color: color.caution },
	iconDanger: { color: color.danger },
	text: { margin: 0, flexGrow: 1, minInlineSize: 0, display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: space.md, rowGap: space.xxs },
	title: { fontWeight: weight.semibold },
	body: { opacity: 0.85 },
	action: {
		flexShrink: 0,
		display: "inline-flex",
		alignItems: "center",
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: "currentColor",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, currentColor 10%, transparent)` } },
		color: "inherit",
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		textDecoration: "none",
		whiteSpace: "nowrap",
		cursor: "pointer",
		transitionProperty: "transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": "2px solid currentColor" },
		outlineOffset: stroke.focusGap,
	},
	dismiss: {
		position: "relative",
		flexShrink: 0,
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		inlineSize: 28,
		blockSize: 28,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, currentColor 12%, transparent)` } },
		color: "inherit",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": "2px solid currentColor" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
})

export interface BannerAction<M> {
	readonly label: string
	/** A link, for an action that's another page. */
	readonly href?: string | undefined
	/** A message, for an action done here. */
	readonly onPress?: M | undefined
	/** @deprecated Use `onPress`. */
	readonly onClick?: M | undefined
}

export interface BannerOptions<M> {
	/** neutral by default; danger for something broken that needs action now */
	readonly tone?: "neutral" | "info" | "warning" | "danger" | undefined
	/** What's happening, in one short sentence: "Your trial ends in 3 days." */
	readonly title: string
	/** More, when it helps: "Scheduled maintenance Sunday 02:00–03:00 UTC." */
	readonly body?: string | View.Content<M> | undefined
	readonly action?: BannerAction<M> | undefined
	/** Leave it out while the state still holds (a failed payment); give it for news. */
	readonly onDismiss?: M | undefined
	/** A card inside a page instead of a band across the top. */
	readonly inset?: boolean | undefined
	/** The landmark's name; "Announcement" by default. */
	readonly label?: string | undefined
	readonly style?: Style | undefined
}

const icons = {
	info: "M8 7.25v4M8 5h.01M14.25 8a6.25 6.25 0 1 1-12.5 0 6.25 6.25 0 0 1 12.5 0z",
	warning: "M8 6v3M8 11.25h.01M6.9 2.6 1.6 11.8A1.25 1.25 0 0 0 2.7 13.7h10.6a1.25 1.25 0 0 0 1.1-1.9L9.1 2.6a1.25 1.25 0 0 0-2.2 0z",
	danger: "M8 5v3.5M8 11h.01M14.25 8a6.25 6.25 0 1 1-12.5 0 6.25 6.25 0 0 1 12.5 0z",
} as const

/** A band about the whole product, with one action and an optional dismiss. */
export const Banner = <M>(h: Html.H<M>, options: BannerOptions<M>) => {
	const tone = options.tone ?? "neutral"
	const action = options.action
	return h.section.attrs({ "aria-label": options.label ?? t(h, "banner.announcement"), ...sx(styles.root, styles[tone], options.inset && styles.inset, options.style) }).children(
		tone === "neutral"
			? null
			: h.svg
					.attrs({ viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(styles.icon, tone === "info" && styles.iconInfo, tone === "warning" && styles.iconWarning, tone === "danger" && styles.iconDanger, iconStroke.w150) })
					.children(h.path.attr("d", icons[tone])),
		h.p.attrs(sx(styles.text)).children(
			// dir=auto keeps a sentence's own punctuation in place inside a page of the other direction
			h.strong.attrs({ dir: "auto", ...sx(styles.title) }).children(options.title),
			options.body === undefined ? null : h.span.attrs({ dir: "auto", ...sx(styles.body) }).children(options.body),
		),
		action === undefined
			? null
			: action.href !== undefined
				? h.a.attrs({ href: action.href, ...sx(styles.action) }).children(action.label)
				: (action.onPress ?? action.onClick) === undefined
					? null
					: h.button.attrs({ type: "button", ...sx(styles.action) }).on("click", (action.onPress ?? action.onClick)!).children(action.label),
		options.onDismiss === undefined
			? null
			: h.button
					.attrs({ type: "button", "aria-label": t(h, "banner.dismiss"), ...sx(styles.dismiss) })
					.on("click", options.onDismiss)
					.children(
						h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true" }).children(
							h.path.attrs({ d: "M3 3l6 6M9 3l-6 6", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", ...sx(iconStroke.w150) }),
						),
					),
	)
}
