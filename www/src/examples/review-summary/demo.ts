import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { type Review, ReviewSummary } from "../../../../src/ReviewSummary.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 56rem)" } })

// a jacket's reviews, newest first
const reviews: ReadonlyArray<Review> = [
	{ id: "r1", author: "Maya R.", rating: 5, title: "Warm without the bulk", body: "Wore it through a week of sleet in Chicago. Dry every day, and it packs into its own pocket.", date: "2026-11-30", verified: true, notes: ["Bought M"] },
	{ id: "r2", author: "Daniel K.", rating: 4, title: "Runs a little long", body: "Great shell. The sleeves come past my wrists, so size down if you're between sizes.", date: "2026-11-24", verified: true, notes: ["Bought L"] },
	{ id: "r3", author: "Priya S.", rating: 5, title: "Third one I've bought", body: "The zips still work after two winters, which is more than I can say for anything else I own.", date: "2026-11-19", verified: true, notes: ["Bought S"] },
	{ id: "r4", author: "Tom", rating: 2, title: "Hood doesn't stay up", body: "Fine in the rain, but the hood blows back in any wind at all.", date: "2026-11-12" },
	{ id: "r5", author: "Ana Lucía P.", rating: 5, body: "Perfect.", date: "2026-11-02", verified: true },
	{ id: "r6", author: "Kwame M.", rating: 4, title: "Good, not great pockets", body: "Love the fit. The chest pocket is too small for a phone.", date: "2026-10-28", verified: true, notes: ["Bought XL"] },
	{ id: "r7", author: "Lena F.", rating: 3, title: "Colour is darker than the photos", body: "Expected a lighter green. Keeping it, but check the colour in daylight.", date: "2026-10-20" },
	{ id: "r8", author: "James W.", rating: 5, title: "Worth it", body: "Expensive, but I've stopped carrying an umbrella.", date: "2026-10-11", verified: true },
	{ id: "r9", author: "Yuki T.", rating: 1, title: "Seam leaked", body: "The shoulder seam let water in on the first wet day. Sent it back; the refund was quick.", date: "2026-10-02", verified: true },
]

const PAGE = 4

const Message = UiSchema.TaggedEnum({
	FilteredReviews: { stars: Schema.NullOr(Schema.Number) },
	ClickedMoreReviews: {},
})

export const JacketReviews = Html.component({
	name: "JacketReviews",
	model: Schema.Struct({ stars: Schema.NullOr(Schema.Number), shown: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ stars: null, shown: PAGE }),
	update: {
		FilteredReviews: ($, { stars }) => $.evolve({ stars, shown: PAGE }),
		ClickedMoreReviews: ($) => $.evolve({ shown: (n) => n + PAGE }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			ReviewSummary(h, {
				reviews,
				stars: model.stars,
				shown: model.shown,
				onStarsChange: (stars) => Message.FilteredReviews({ stars }),
				onMore: Message.ClickedMoreReviews(),
				locale: "en-US",
			}),
		),
})

export const example = { title: "A product's reviews", description: "A bar filters the list to its stars; press it again, or Show all, for every review. Show more adds a page." }
