import type { Html } from "effect/ui/html"
import { type Review, ReviewSummary } from "../../../../src/ReviewSummary.ts"

export const Reviews = <M>(h: Html.H<M>, reviews: ReadonlyArray<Review>, stars: number | null, filter: (stars: number | null) => M) =>
	ReviewSummary(h, { reviews, stars, onStarsChange: filter })
