import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { averageOf, type Review, ReviewSummary, reviewCounts } from "../src/ReviewSummary.ts"
import { ssr, textOf } from "./kit-harness.ts"

const reviews: ReadonlyArray<Review> = [
	{ id: "a", author: "Maya", rating: 5, title: "Warm", body: "Dry all week.", date: "2026-11-30", verified: true, notes: ["Bought M"] },
	{ id: "b", author: "Tom", rating: 2, body: "Hood blows back.", date: "2026-11-12" },
	{ id: "c", author: "Ana", rating: 5, body: "Perfect.", date: "2026-11-02" },
]

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

describe("review summary", () => {
	it("counts each star and averages them", () => {
		expect(reviewCounts(reviews)).toEqual([0, 1, 0, 0, 2])
		expect(averageOf([0, 1, 0, 0, 2])).toBe(4)
		expect(averageOf([0, 0, 0, 0, 0])).toBeNull()
	})

	it("shows the average, a bar per star, and the reviews", async () => {
		const html = await ssr(page((h) => ReviewSummary(h, { reviews, stars: null, onStarsChange: () => undefined as never, locale: "en-US" })), {})
		const text = textOf(html)
		expect(html).toContain('aria-label="4.0 out of 5 stars"')
		expect(text).toContain("Based on 3 reviews")
		expect(textOf(html)).toContain("5 stars: 2 reviews")
		expect(textOf(html)).toContain("1 star: 0 reviews")
		expect((html.match(/aria-pressed="false"/gu) ?? []).length).toBe(5)
		expect(text).toContain("Verified buyer")
		expect(text).toContain("Nov 30, 2026")
		expect(text).toContain("5 of 5 stars")
	})

	it("filters to a star, counts what's left, and says when there are none", async () => {
		const html = await ssr(page((h) => ReviewSummary(h, { reviews, stars: 5, shown: 1, onStarsChange: () => undefined as never, onMore: "more" as never, locale: "en-US" })), {})
		expect(html).toContain('aria-pressed="true"')
		expect(textOf(html)).toContain("2 reviews with 5 stars")
		expect(textOf(html)).toContain("Show more reviews (1 left)")
		expect(textOf(html)).not.toContain("Hood blows back.")
		expect(textOf(await ssr(page((h) => ReviewSummary(h, { reviews: [], stars: null, onStarsChange: () => undefined as never })), {}))).toContain("No reviews yet.")
	})
})
