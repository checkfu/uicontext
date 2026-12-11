import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { formatNumber } from "../domain/Format.ts"
import { averageOf, type Review, reviewCounts, reviewDate } from "../domain/Review.ts"
import { countLabel, labels, localeRead } from "../locale/labels.ts"
import { reviewSummaryLabels } from "../locale/en/reviewSummary.ts"
import { iconPaths, PathIcon } from "./Icon.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { themed, themeOf, type Theme, pressFeedback, trackOf, lineOf } from "./Theme.ts"

// ReviewSummary on a phone: the average, a bar for each star with how many gave it, and the reviews
// under it. A bar filters the list to its stars; tapping it again shows them all. The caller keeps
// the filter and how many show, as in the browser, and the options are the browser's:
//
//   ReviewSummary(h, { reviews, stars: model.stars, shown: model.shown,
//     onStarsChange: (stars) => Msg.FilteredReviews({ stars }), onMore: Msg.PressedMoreReviews() })

export type { Review }

const { t } = labels(reviewSummaryLabels)

const styles = themed((t) => ({
	root: { gap: t.space.xl, minWidth: 0 },
	summary: { gap: t.space.md },
	average: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	score: { fontSize: 40, lineHeight: lineOf(t, "title", 40), fontWeight: t.weight.semibold, color: t.color.fg, fontVariant: ["tabular-nums"], letterSpacing: trackOf(t, "display", 40) },
	stars: { flexDirection: "row", gap: t.space.xxs },
	basedOn: { ...t.type.meta, color: t.color.muted },
	bars: { gap: 0 },
	bar: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, paddingHorizontal: t.space.xs, borderRadius: t.corner.tag, borderCurve: "continuous" },
	barOn: { backgroundColor: t.color.selected },
	pressed: { opacity: t.state.pressed },
	barLabel: { ...t.type.meta, color: t.color.muted, minWidth: 52, fontVariant: ["tabular-nums"] },
	barLabelOn: { color: t.color.fg, fontWeight: t.weight.semibold },
	track: { flex: 1, height: 8, borderRadius: t.corner.pill, backgroundColor: t.color.selected, overflow: "hidden" },
	fill: { height: 8, borderRadius: t.corner.pill, backgroundColor: t.color.caution },
	barCount: { ...t.type.meta, color: t.color.muted, minWidth: 28, textAlign: "right", fontVariant: ["tabular-nums"] },
	disabled: { opacity: t.state.disabled },
	note: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md },
	noteText: { ...t.type.meta, color: t.color.muted, flex: 1 },
	list: { minWidth: 0 },
	review: { gap: t.space.sm, paddingVertical: t.space.lg, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	title: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	body: { ...t.type.body, color: t.color.fg },
	meta: { flexDirection: "row", flexWrap: "wrap", columnGap: t.space.md, rowGap: t.space.xxs },
	metaText: { ...t.type.meta, color: t.color.muted },
	verified: { ...t.type.meta, color: t.color.success },
	more: { paddingTop: t.space.lg, alignItems: "flex-start" },
	empty: { ...t.type.meta, color: t.color.muted, paddingVertical: t.space.lg },
} as const))

/** `max` stars, as many filled as `value` rounds to. */
const Stars = <M>(h: Native.H<M>, theme: Theme, value: number, max: number, size: number) =>
	h.view.style(styles(theme).stars).prop("accessible", false).prop("importantForAccessibility", "no-hide-descendants").children(
		Array.from({ length: max }, (_, i) =>
			PathIcon(h, iconPaths.star, i < Math.round(value) ? { size, fill: theme.color.caution } : { size, color: theme.color.lineStrong }),
		),
	)

export interface ReviewItemOptions {
	readonly review: Review
	/** stars a review can give; 5 by default */
	readonly max?: number | undefined
	readonly locale?: string | undefined
}

/** One review: its stars, title, words, author, day and notes. */
export const ReviewItem = <M>(h: Native.H<M>, options: ReviewItemOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const { review } = options
	const max = options.max ?? 5
	const locale = options.locale ?? localeRead(h)?.locale
	const day = reviewDate(review.date, locale)
	const stars = t(h, "reviewSummary.starsOf", { stars: formatNumber(review.rating, locale), max: formatNumber(max, locale) })
	return h.view.key(review.id).style(s.review).prop("testID", `review-${review.id}`).children(
		h.view.prop("accessible", true).prop("accessibilityLabel", stars).children(Stars(h, theme, review.rating, max, 14)),
		review.title === undefined || review.title === "" ? null : h.text.style(s.title).children(review.title),
		h.text.style(s.body).prop("selectable", true).children(review.body),
		h.view.style(s.meta).children(
			h.text.key("author").style(s.metaText).children(review.author),
			h.text.key("day").style(s.metaText).children(day),
			review.verified === true ? h.text.key("verified").style(s.verified).children(t(h, "reviewSummary.verified")) : null,
			...(review.notes ?? []).map((note, i) => h.text.key(`note-${i}`).style(s.metaText).children(note)),
		),
	)
}

export interface ReviewSummaryOptions<M> {
	/** The reviews to list: all of them, or the page the server sent with `counts` for the totals. */
	readonly reviews: ReadonlyArray<Review>
	/** How many gave each number of stars, 1 star first; counted from `reviews` by default. */
	readonly counts?: ReadonlyArray<number> | undefined
	/** The stars the list is filtered to, or null for every review. The caller keeps it. */
	readonly stars: number | null
	/** A bar was tapped: the stars to filter to, or null to show every review again. */
	readonly onStarsChange: (stars: number | null) => M
	/** How many of the filtered reviews show; all of them by default. */
	readonly shown?: number | undefined
	/** Show more was tapped. Without it there's no Show more. */
	readonly onMore?: M | undefined
	/** More are loading: Show more waits. */
	readonly loadingMore?: boolean | undefined
	/** Stars a review can give; 5 by default. */
	readonly max?: number | undefined
	/** Names it among others in the same view, and starts its test ids; "reviews" by default. */
	readonly id?: string | undefined
	readonly locale?: string | undefined
}

/** The average, a bar per star that filters, and the reviews. */
export const ReviewSummary = <M>(h: Native.H<M>, options: ReviewSummaryOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const max = options.max ?? 5
	const locale = options.locale ?? localeRead(h)?.locale
	const base = options.id ?? "reviews"
	const counts = options.counts ?? reviewCounts(options.reviews, max)
	const total = counts.reduce((a, b) => a + b, 0)
	const average = averageOf(counts)
	if (total === 0 || average === null) return h.view.key(base).children(h.text.style(s.empty).children(t(h, "reviewSummary.noReviews")))
	const filtered = options.stars === null ? options.reviews : options.reviews.filter((r) => Math.round(r.rating) === options.stars)
	const shown = Math.min(filtered.length, options.shown ?? filtered.length)
	// what's left counts the whole filter when the reviews are a page of them
	const matching = options.stars === null ? total : (counts[options.stars - 1] ?? 0)
	const left = Math.max(0, matching - shown)
	const score = formatNumber(average, locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
	// bars are drawn against the most common score, so the shape reads at a glance
	const highest = Math.max(...counts)
	const loading = options.loadingMore === true

	const bar = (stars: number) => {
		const n = counts[stars - 1] ?? 0
		const on = options.stars === stars
		const disabled = n === 0 && !on
		const starText = countLabel(h, stars, "star", locale)
		const share = highest === 0 ? 0 : n / highest
		return Pressable(h, disabled ? {} : { onPress: options.onStarsChange(on ? null : stars), props: { ...pressFeedback(s.pressed) } })
			.key(String(stars))
			.style(on ? { ...s.bar, ...s.barOn } : disabled ? { ...s.bar, ...s.disabled } : s.bar)
			.prop("role", "button")
			.prop("accessibilityLabel", t(h, "reviewSummary.bar", { stars: starText, count: countLabel(h, n, "review", locale) }))
			.prop("accessibilityState", a11yState({ selected: on, disabled }))
			.prop("testID", `${base}-bar-${stars}`)
			.children(
				h.text.style(on ? { ...s.barLabel, ...s.barLabelOn } : s.barLabel).children(starText),
				h.view.style(s.track).children(h.view.style({ ...s.fill, width: `${Math.round(share * 100)}%` })),
				h.text.style(s.barCount).children(formatNumber(n, locale)),
			)
	}

	return h.view.key(base).style(s.root).prop("testID", base).children(
		h.view.key("summary").style(s.summary).children(
			h.view.style(s.average).prop("accessible", true).prop("role", "img").prop("accessibilityLabel", t(h, "reviewSummary.outOf", { score, max: formatNumber(max, locale) })).children(
				h.text.style(s.score).children(score),
				Stars(h, theme, average, max, 20),
			),
			h.text.style(s.basedOn).children(t(h, "reviewSummary.basedOn", { count: countLabel(h, total, "review", locale) })),
			h.view.style(s.bars).prop("accessibilityLabel", t(h, "reviewSummary.filterByStars")).children(
				Array.from({ length: max }, (_, i) => bar(max - i)),
			),
		),
		h.view.key("reviews").style(s.list).prop("accessibilityLabel", t(h, "reviewSummary.reviews")).children(
			options.stars === null
				? null
				: h.view.key("note").style(s.note).children(
					h.text.style(s.noteText).prop("accessibilityLiveRegion", "polite").children(t(h, "reviewSummary.filtered", { count: countLabel(h, matching, "review", locale), stars: countLabel(h, options.stars, "star", locale) })),
					Button(h, { label: t(h, "reviewSummary.showAll"), size: "sm", emphasis: "ghost", onPress: options.onStarsChange(null), testID: `${base}-all` }),
				),
			...filtered.slice(0, shown).map((review) => ReviewItem(h, { review, max, ...(locale === undefined ? {} : { locale }) })),
			options.onMore !== undefined && left > 0
				? h.view.key("more").style(s.more).children(Button(h, {
					label: loading ? t(h, "reviewSummary.loading") : t(h, "reviewSummary.showMore", { n: formatNumber(left, locale) }),
					size: "sm", emphasis: "outline", busy: loading, onPress: options.onMore, testID: `${base}-more`,
				}))
				: null,
		),
	)
}
