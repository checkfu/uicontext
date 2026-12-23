import { describe, expect, it } from "vitest"
import { sameSort, tabStopOf } from "../src/TabStop.ts"

// What the lists that draw only the rows near the view share. An app that writes its view inline
// hands a new, equal sort at every render: that's no new order, and the list must stay where it is.

describe("another order", () => {
	it("is another field or direction, not another array saying the same", () => {
		const by = (direction: "asc" | "desc", key = "size") => ({ sort: [{ key, direction }] })
		expect(sameSort(by("asc"), by("asc"))).toBe(true)
		expect(sameSort(undefined, { sort: [] })).toBe(true)
		expect(sameSort(by("asc"), by("desc"))).toBe(false)
		expect(sameSort(by("asc"), by("asc", "title"))).toBe(false)
		expect(sameSort(by("asc"), undefined)).toBe(false)
	})
})

describe("the row Tab stops at", () => {
	it("is the current one while it's drawn, else the first that is", () => {
		expect(tabStopOf([4, 5, 6], 5)).toBe(5)
		expect(tabStopOf([4, 5, 6], 0)).toBe(4)
		expect(tabStopOf([], 0)).toBe(0)
	})
})
