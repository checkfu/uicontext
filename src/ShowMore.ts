import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { formatCount, formatNumber } from "./domain/Format.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { labels, localeOf } from "./Locale.ts"
import { showMoreLabels } from "./locale/en/showMore.ts"

const { t } = labels(showMoreLabels)

// ShowMore: the footer of a list that shows part of it: "Showing 20 of 134 orders" and a button for
// the next page. While the next page loads, the button says so and stays put, so a second press
// doesn't fetch twice; once everything shows, the footer says that instead. For a list cut short
// in place ("Ada, Tomás and 3 more"), `moreLabel` gives the words. Pagination is the fit when
// people jump between pages rather than read on.
//
//   ShowMore(h, { shown: model.orders.length, total: 134, noun: "order", onMore: Msg.LoadedMore(), loading: model.loading })

const spin = stylex.keyframes({ to: { transform: "rotate(1turn)" } })

const styles = stylex.create({
	root: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		paddingBlock: space.sm,
		fontSize: font.sm,
		color: color.muted,
		fontVariantNumeric: "tabular-nums",
	},
	center: { flexDirection: "column", justifyContent: "center" },
	button: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: density.control,
		paddingInline: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: { default: "pointer", ":is([aria-disabled=true])": "progress" },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		transform: { default: "none", ":active:not([aria-disabled=true])": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
	},
	spinner: {
		inlineSize: 12,
		blockSize: 12,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: color.line,
		borderInlineStartColor: color.fg,
		borderRadius: corner.pill,
		animationName: spin,
		animationDuration: { default: "0.8s", "@media (prefers-reduced-motion: reduce)": "2.4s" },
		animationIterationCount: "infinite",
		animationTimingFunction: "linear",
	},
})

export interface ShowMoreOptions<M> {
	/** How many show now. */
	readonly shown: number
	/** How many there are, when it's known. */
	readonly total?: number
	/** What they are, singular: "order". The plural adds an s; give `nouns` otherwise. */
	readonly noun: string
	readonly nouns?: string
	/** Loads or shows the next page. */
	readonly onMore: M
	/** How many the next page adds; the button says "Show 20 more". */
	readonly step?: number
	/** The next page is on its way. */
	readonly loading?: boolean
	/** The count above the button, centered, instead of beside it. */
	readonly align?: "split" | "center"
	readonly locale?: string
	readonly style?: Style
}

/** "Ada, Tomás and 3 more": the words for a list cut short in place. */
export const moreLabel = (shown: ReadonlyArray<string>, total: number, locale?: string): string => {
	const rest = total - shown.length
	const list = new Intl.ListFormat(locale, { type: "conjunction" })
	return rest <= 0 ? list.format(shown) : list.format([...shown, `${formatNumber(rest, locale)} more`])
}

/** A list's footer: how many show, and a button for the next page that waits while it loads. */
export const ShowMore = <M>(h: Html.H<M>, options: ShowMoreOptions<M>): View.Content<M> => {
	const { shown, total } = options
	const all = total !== undefined && shown >= total
	const count =
		total === undefined
			? `Showing ${formatCount(shown, options.noun, options.nouns, localeOf(h, options.locale))}`
			: all
			? `All ${formatCount(total, options.noun, options.nouns, localeOf(h, options.locale))} shown`
			: `Showing ${formatNumber(shown, localeOf(h, options.locale))} of ${formatCount(total, options.noun, options.nouns, localeOf(h, options.locale))}`
	const step = options.step === undefined ? undefined : total === undefined ? options.step : Math.min(options.step, total - shown)
	const loading = options.loading === true
	return h.div.attrs(sx(styles.root, options.align === "center" && styles.center, options.style)).children(
		h.span.attrs({ role: "status" }).children(loading ? t(h, "showMore.countLoadingMore", { count }) : count),
		all
			? null
			: h.button
				.attrs({ type: "button", "aria-disabled": loading ? "true" : "false", ...sx(styles.button) })
				.on("click", (): M | undefined => (loading ? undefined : options.onMore))
				.children(
					loading ? h.span.attrs({ "aria-hidden": "true", ...sx(styles.spinner) }) : null,
					loading ? t(h, "showMore.loading") : (step === undefined ? t(h, "showMore.showMore") : t(h, "showMore.showFormatnumberMore", { formatNumber: formatNumber(step, localeOf(h, options.locale)) })),
				),
	)
}
