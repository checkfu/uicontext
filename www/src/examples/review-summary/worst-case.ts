import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { type Review, ReviewSummary } from "../../../../src/ReviewSummary.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { aleksandra, christopher, germanLabel, longTitle, xiuying } from "../_shared/worst-data.ts"

const styles = stylex.create({ stack: { display: "grid", gap: space.xxl, inlineSize: "min(100%, 56rem)" } })

// a title and a body with nowhere to break, the longest names, no title, a one-word review, every
// review at one star but one, a count of 1,284, and the same summary in Arabic, right to left
const long = "Abcdefghijklmnopqrstuvwxyz".repeat(6)
const reviews: ReadonlyArray<Review> = [
	{ id: "w1", author: christopher.name, rating: 1, title: longTitle, body: `${long}\n\nSecond paragraph after a blank line.`, date: "2026-11-30", verified: true, notes: [germanLabel, "Bought XXXL (Tall)"] },
	{ id: "w2", author: aleksandra.name, rating: 1, body: "x", date: "2026-11-29" },
	{ id: "w3", author: xiuying.name, rating: 5, title: "很好", body: "质量很好，物流也很快。", date: "2026-11-28", verified: true },
	...Array.from({ length: 1281 }, (_, i) => ({ id: `w-${i}`, author: "J", rating: 1, body: "Broke.", date: "2026-11-01" })),
]
const arabic: ReadonlyArray<Review> = [
	{ id: "a1", author: "ليلى حداد", rating: 4, title: "جيد جدًا", body: "المقاس مناسب والقماش ممتاز، لكن التوصيل تأخر يومين.", date: "2026-11-20", verified: true, notes: ["المقاس M"] },
	{ id: "a2", author: "عمر فاروق", rating: 2, body: "اللون مختلف عن الصور.", date: "2026-11-10" },
]

const Message = UiSchema.TaggedEnum({ FilteredReviews: { which: Schema.String, stars: Schema.NullOr(Schema.Number) }, ClickedMoreReviews: {} })

export const ReviewSummaryWorstCase = Html.component({
	name: "ReviewSummaryWorstCase",
	model: Schema.Struct({ stars: Schema.NullOr(Schema.Number), arStars: Schema.NullOr(Schema.Number), shown: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ stars: null, arStars: null, shown: 3 }),
	update: {
		FilteredReviews: ($, { which, stars }) => (which === "ar" ? $.evolve({ arStars: stars }) : $.evolve({ stars, shown: 3 })),
		ClickedMoreReviews: ($) => $.evolve({ shown: (n) => n + 3 }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.stack)).children(
			ReviewSummary(h, { reviews, stars: model.stars, shown: model.shown, onStarsChange: (stars) => Message.FilteredReviews({ which: "long", stars }), onMore: Message.ClickedMoreReviews(), id: "worst-reviews" }),
			h.div.attrs({ dir: "rtl", lang: "ar" }).children(
				ReviewSummary(h, { reviews: arabic, stars: model.arStars, onStarsChange: (stars) => Message.FilteredReviews({ which: "ar", stars }), id: "worst-reviews-ar", locale: "ar-EG" }),
			),
		),
})

export const example = { title: "Worst case" }
