import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Review, ReviewSummary } from "../../../../src/ReviewSummary.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 56rem)" } })

// an app in a directory with 12,480 reviews: the server sends the totals and a page at a time
const counts = [612, 388, 1004, 3226, 7250]
const authors = ["Sam", "Riley", "Noor", "Mateo", "Ines", "Kai", "Zara", "Felix"]
const bodies = ["Does exactly what it says.", "Syncing got much faster in the last update.", "Wish it had a dark mode on the web.", "Support answered in an hour.", "Crashes when I attach big files."]

const pageOf = (stars: number | null, from: number): ReadonlyArray<Review> =>
	Array.from({ length: 5 }, (_, i) => {
		const n = from + i
		const rating = stars ?? [5, 5, 4, 5, 3, 5, 4, 2, 5, 1][n % 10]!
		return { id: `${stars ?? "all"}-${n}`, author: authors[n % authors.length]!, rating, body: bodies[n % bodies.length]!, date: `2026-11-${String(28 - (n % 27)).padStart(2, "0")}` }
	})

const Message = UiSchema.TaggedEnum({
	FilteredReviews: { stars: Schema.NullOr(Schema.Number) },
	ClickedMoreReviews: {},
	LoadedReviews: { stars: Schema.NullOr(Schema.Number), reviews: Schema.Array(Review) },
})

// stands in for the API
const LoadReviews = Command.make("ReviewsPaged.LoadReviews", { args: { stars: Schema.NullOr(Schema.Number), from: Schema.Number } }, ({ stars, from }) =>
	Effect.sleep(500).pipe(Effect.as(Message.LoadedReviews({ stars, reviews: pageOf(stars, from) }))),
)

export const AppReviews = Html.component({
	name: "AppReviews",
	model: Schema.Struct({ stars: Schema.NullOr(Schema.Number), reviews: Schema.Array(Review), loading: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ stars: null, reviews: pageOf(null, 0), loading: false }),
	update: {
		FilteredReviews: ($, { stars }) => $.evolve({ stars, reviews: [], loading: true }).run(LoadReviews.make({ stars, from: 0 })),
		ClickedMoreReviews: ($) => $.evolve({ loading: true }).run(LoadReviews.make({ stars: $.model.stars, from: $.model.reviews.length })),
		LoadedReviews: ($, { stars, reviews }) => (stars === $.model.stars ? $.evolve({ reviews: [...$.model.reviews, ...reviews], loading: false }) : $.model),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			ReviewSummary(h, {
				reviews: model.reviews,
				counts,
				stars: model.stars,
				onStarsChange: (stars) => Message.FilteredReviews({ stars }),
				onMore: Message.ClickedMoreReviews(),
				loadingMore: model.loading,
				id: "app-reviews",
				locale: "en-US",
			}),
		),
})

export const example = { title: "A page at a time", description: "`counts` gives the totals while `reviews` holds only the pages loaded so far; a filter asks the server again.", order: 1 }
