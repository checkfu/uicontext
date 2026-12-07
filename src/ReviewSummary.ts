import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "./Button.ts"
import { formatNumber } from "./domain/Format.ts"
import { RatingDisplay } from "./Rating.ts"
import { liveRegion, type Style, sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { countLabel, labels, localeOf } from "./Locale.ts"
import { reviewSummaryLabels } from "./locale/en/reviewSummary.ts"

const { t } = labels(reviewSummaryLabels)

// ReviewSummary: what people thought of a product, a place or an app: the average, a bar for each
// star with how many gave it, and the reviews under it. A bar filters the list to its stars, and
// pressing it again shows them all; the list shows a page at a time. The caller keeps the filter and
// how many are shown, so they can live in the URL or come from the server a page at a time:
//
//   ReviewSummary(h, { reviews, stars: model.stars, shown: model.shown,
//     onStarsChange: (stars) => Msg.FilteredReviews({ stars }), onMore: Msg.ClickedMoreReviews() })
//
// `counts` gives the totals when `reviews` is only the page the server sent. `ReviewItem` draws one
// review on its own, and `reviewCounts` and `averageOf` do the arithmetic.

export const Review = Schema.Struct({
	id: Schema.String,
	author: Schema.String,
	/** 1 to `max` stars */
	rating: Schema.Number,
	title: Schema.optional(Schema.String),
	body: Schema.String,
	/** the day it was written: "2026-11-30" */
	date: Schema.String,
	/** they bought it, stayed there or used it: "Verified buyer" shows */
	verified: Schema.optional(Schema.Boolean),
	/** short facts beside the author: "Bought M", "Stayed 3 nights" */
	notes: Schema.optional(Schema.Array(Schema.String)),
})
export type Review = typeof Review.Type

/** How many reviews gave each number of stars, from 1 star at index 0 to `max` at the end. */
export const reviewCounts = (reviews: ReadonlyArray<Pick<Review, "rating">>, max = 5): ReadonlyArray<number> => {
	const counts = Array.from({ length: max }, () => 0)
	for (const r of reviews) {
		const at = Math.round(r.rating) - 1
		if (at >= 0 && at < max) counts[at]! += 1
	}
	return counts
}

/** The average stars of `counts`, or null with none. */
export const averageOf = (counts: ReadonlyArray<number>): number | null => {
	const total = counts.reduce((a, b) => a + b, 0)
	return total === 0 ? null : counts.reduce((sum, n, i) => sum + n * (i + 1), 0) / total
}

const styles = stylex.create({
	root: {
		containerType: "inline-size",
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 44rem)": "minmax(14rem, 18rem) minmax(0, 1fr)" },
		gap: { default: space.xxl, "@container (min-width: 44rem)": 48 },
		alignItems: "start",
		color: color.fg,
	},
	summary: { display: "grid", gap: space.lg, alignContent: "start", minInlineSize: 0 },
	average: { display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: space.md },
	averageValue: { fontSize: 44, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums", lineHeight: 1 },
	basedOn: { margin: 0, color: color.muted, fontSize: font.sm },
	bars: { display: "grid", gap: space.xxs },
	bar: {
		boxSizing: "border-box",
		display: "grid",
		gridTemplateColumns: "minmax(3.5rem, auto) minmax(0, 1fr) minmax(2.5rem, auto)",
		alignItems: "center",
		gap: space.md,
		inlineSize: "100%",
		minBlockSize: { default: 28, "@media (pointer: coarse)": 44 },
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: {
			default: "transparent",
			":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([aria-pressed=true])": color.selected,
		},
		color: { default: color.muted, ":is([aria-pressed=true])": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontVariantNumeric: "tabular-nums",
		textAlign: "start",
		whiteSpace: "nowrap",
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active:not(:disabled)": `scale(${motion.press})` },
	},
	barOn: { fontWeight: weight.semibold },
	track: { position: "relative", display: "block", blockSize: 8, borderRadius: corner.pill, backgroundColor: color.selected, overflow: "hidden" },
	fill: {
		position: "absolute",
		insetBlock: 0,
		insetInline: 0,
		borderRadius: corner.pill,
		backgroundColor: color.caution,
		transformOrigin: { default: "left", ":dir(rtl)": "right" },
		transitionProperty: "transform",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
	},
	count: { textAlign: "end" },
	reviews: { display: "grid", minInlineSize: 0 },
	filterNote: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.md, color: color.muted, fontSize: font.sm, minBlockSize: { default: null, ":not(:empty)": density.control } },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
	review: { display: "grid", gap: space.sm, paddingBlock: space.xl, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, minInlineSize: 0 },
	reviewTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	reviewBody: { margin: 0, lineHeight: 1.6, maxInlineSize: "65ch", overflowWrap: "anywhere", whiteSpace: "pre-line" },
	meta: { margin: 0, color: color.muted, fontSize: font.sm, display: "flex", flexWrap: "wrap", columnGap: space.md, rowGap: space.xs, overflowWrap: "anywhere" },
	verified: { color: color.success },
	more: { paddingBlockStart: space.xl },
	empty: { margin: 0, paddingBlock: space.xl, color: color.muted, fontSize: font.sm },
	hidden: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
})

const values = stylex.create({ share: (share: string) => ({ transform: `scaleX(${share})` }) })

const dates = new Map<string, Intl.DateTimeFormat>()
const dateOf = (iso: string, locale: string | undefined) => {
	let f = dates.get(locale ?? "")
	if (f === undefined) {
		f = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" })
		dates.set(locale ?? "", f)
	}
	const at = Date.parse(`${iso.slice(0, 10)}T12:00:00Z`)
	return Number.isNaN(at) ? iso : f.format(at)
}

export interface ReviewItemOptions {
	readonly review: Review
	/** stars a review can give; 5 by default */
	readonly max?: number
	/** the level of its title; 3 by default */
	readonly headingLevel?: 2 | 3 | 4 | 5 | 6
	readonly locale?: string
}

/** One review: its stars, title, words, author, day and notes. */
export const ReviewItem = <M>(h: Html.H<M>, options: ReviewItemOptions) => {
	const { review } = options
	const max = options.max ?? 5
	const locale = localeOf(h, options.locale)
	const heading = h[`h${options.headingLevel ?? 3}`]
	return h.li.key(review.id).attrs(sx(styles.review)).children(
		h.span.attrs({ "aria-hidden": "true" }).children(RatingDisplay(h, { value: review.rating, max, hideScore: true })),
		h.span.attrs(sx(styles.hidden)).children(t(h, "reviewSummary.starsOf", { stars: formatNumber(review.rating, locale), max: formatNumber(max, locale) })),
		review.title === undefined || review.title === "" ? null : heading.attrs({ dir: "auto", ...sx(styles.reviewTitle) }).children(review.title),
		h.p.attrs({ dir: "auto", ...sx(styles.reviewBody) }).children(review.body),
		h.p.attrs(sx(styles.meta)).children(
			h.span.attrs({ dir: "auto" }).children(review.author),
			h.span.children(h.time.attrs({ datetime: review.date.slice(0, 10) }).children(dateOf(review.date, locale))),
			review.verified === true && h.span.attrs(sx(styles.verified)).children(t(h, "reviewSummary.verified")),
			...(review.notes ?? []).map((note, i) => h.span.key(`note-${i}`).attrs({ dir: "auto" }).children(note)),
		),
	)
}

export interface ReviewSummaryOptions<M> {
	/** The reviews to list: all of them, or the page the server sent with `counts` for the totals. */
	readonly reviews: ReadonlyArray<Review>
	/** How many gave each number of stars, 1 star first; counted from `reviews` by default. */
	readonly counts?: ReadonlyArray<number>
	/** The stars the list is filtered to, or null for every review. The caller keeps it. */
	readonly stars: number | null
	/** A bar was pressed: the stars to filter to, or null to show every review again. */
	readonly onStarsChange: (stars: number | null) => M
	/** How many of the filtered reviews show; all of them by default. */
	readonly shown?: number
	/** Show more was pressed. Without it there's no Show more. */
	readonly onMore?: M
	/** More are loading: Show more waits. */
	readonly loadingMore?: boolean
	/** Stars a review can give; 5 by default. */
	readonly max?: number
	/** The level of each review's title; 3 by default, under a "Reviews" heading. */
	readonly headingLevel?: 2 | 3 | 4 | 5 | 6
	/** Starts the ids inside it, unique on the page; "reviews" by default. */
	readonly id?: string
	readonly locale?: string
	readonly style?: Style
}

/** The average, a bar per star that filters, and the reviews. */
export const ReviewSummary = <M>(h: Html.H<M>, options: ReviewSummaryOptions<M>) => {
	const max = options.max ?? 5
	const locale = localeOf(h, options.locale)
	const counts = options.counts ?? reviewCounts(options.reviews, max)
	const total = counts.reduce((a, b) => a + b, 0)
	const average = averageOf(counts)
	const base = options.id ?? "reviews"
	if (total === 0 || average === null) return h.p.attrs(sx(styles.empty, options.style)).children(t(h, "reviewSummary.noReviews"))
	const filtered = options.stars === null ? options.reviews : options.reviews.filter((r) => Math.round(r.rating) === options.stars)
	const shown = Math.min(filtered.length, options.shown ?? filtered.length)
	// what's left counts the whole filter when the reviews are a page of them
	const matching = options.stars === null ? total : (counts[options.stars - 1] ?? 0)
	const left = Math.max(0, matching - shown)
	const score = formatNumber(average, locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
	const highest = Math.max(...counts)
	return h.div.attrs(sx(styles.root, options.style)).children(
		h.div.attrs(sx(styles.summary)).children(
			h.div.attrs({ role: "img", "aria-label": t(h, "reviewSummary.outOf", { score, max: formatNumber(max, locale) }), ...sx(styles.average) }).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.averageValue) }).children(score),
				h.span.attrs({ "aria-hidden": "true" }).children(RatingDisplay(h, { value: average, max, size: "lg", hideScore: true })),
			),
			h.p.attrs(sx(styles.basedOn)).children(t(h, "reviewSummary.basedOn", { count: countLabel(h, total, "review", locale) })),
			h.div.attrs({ role: "group", "aria-label": t(h, "reviewSummary.filterByStars"), ...sx(styles.bars) }).children(
				Array.from({ length: max }, (_, i) => max - i).map((stars) => {
					const n = counts[stars - 1] ?? 0
					const on = options.stars === stars
					const starText = countLabel(h, stars, "star", locale)
					return h.button
						.key(String(stars))
						.attrs({
							type: "button",
							"aria-pressed": on ? "true" : "false",
							"aria-controls": `${base}-list`,
							...sx(styles.bar, on && styles.barOn),
						})
						.disabled(n === 0 && !on)
						.on("click", options.onStarsChange(on ? null : stars))
						.children(
							// named by its text, not a label, so what's read starts with what's seen
							h.span.attrs({ "aria-hidden": "true" }).children(starText),
							h.span.attrs(sx(styles.hidden)).children(t(h, "reviewSummary.bar", { stars: starText, count: countLabel(h, n, "review", locale) })),
							// bars are drawn against the most common score, so the shape reads at a glance
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.track) }).children(
								h.span.attrs(sx(styles.fill, values.share(String(highest === 0 ? 0 : Math.round((n / highest) * 100) / 100)))),
							),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.count) }).children(formatNumber(n, locale)),
						)
				}),
			),
		),
		h.div.attrs(sx(styles.reviews)).children(
			h.div.attrs({ role: "status", ...sx(liveRegion.quiet, styles.filterNote) }).children(
				options.stars === null
					? null
					: [
						h.span.key("note").children(t(h, "reviewSummary.filtered", { count: countLabel(h, matching, "review", locale), stars: countLabel(h, options.stars, "star", locale) })),
						Button(h, { size: "sm", emphasis: "ghost" }).key("all").on("click", options.onStarsChange(null)).children(t(h, "reviewSummary.showAll")),
					],
			),
			h.ul.attrs({ id: `${base}-list`, "aria-label": t(h, "reviewSummary.reviews"), ...sx(styles.list) }).children(
				filtered.slice(0, shown).map((review) => ReviewItem(h, { review, max, ...(options.headingLevel === undefined ? {} : { headingLevel: options.headingLevel }), ...(locale === undefined ? {} : { locale }) })),
			),
			options.onMore !== undefined && left > 0 &&
				h.div.attrs(sx(styles.more)).children(
					Button(h, { size: "sm" })
						.attrs({ "aria-controls": `${base}-list`, "aria-busy": options.loadingMore === true ? "true" : undefined })
						.disabled(options.loadingMore === true)
						.on("click", options.onMore)
						.children(options.loadingMore === true ? t(h, "reviewSummary.loading") : t(h, "reviewSummary.showMore", { n: formatNumber(left, locale) })),
				),
		),
	)
}
