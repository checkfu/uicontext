import { Schema } from "effect"

// A review of a product, a place or an app, and the arithmetic ReviewSummary does on every host.

export const Review = /* @__PURE__ */ Schema.Struct({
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

const dates = new Map<string, Intl.DateTimeFormat>()

/** The day a review was written, in the reader's words: "Nov 30, 2026". */
export const reviewDate = (iso: string, locale: string | undefined): string => {
	let f = dates.get(locale ?? "")
	if (f === undefined) {
		f = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" })
		dates.set(locale ?? "", f)
	}
	const at = Date.parse(`${iso.slice(0, 10)}T12:00:00Z`)
	return Number.isNaN(at) ? iso : f.format(at)
}
