import { describe, expect, it } from "vitest"
import { parsePeriod, periodEnd } from "../src/dates/Periods.ts"

const today = "2026-12-09"

describe("date periods", () => {
	it("ends each period on its last day", () => {
		expect(periodEnd("2027-05-20", "day")).toBe("2027-05-20")
		expect(periodEnd("2027-05-20", "month")).toBe("2027-05-31")
		expect(periodEnd("2027-05-20", "quarter")).toBe("2027-06-30")
		expect(periodEnd("2027-05-20", "half")).toBe("2027-06-30")
		expect(periodEnd("2027-08-02", "half")).toBe("2027-12-31")
		expect(periodEnd("2027-05-20", "year")).toBe("2027-12-31")
	})

	it("reads quarters, halves, months and years, the next one when there's no year", () => {
		expect(parsePeriod("Q4", { today })).toEqual({ value: "2026-12-31", period: "quarter" })
		expect(parsePeriod("q1", { today })).toEqual({ value: "2027-03-31", period: "quarter" })
		expect(parsePeriod("Q2 2027", { today })).toEqual({ value: "2027-06-30", period: "quarter" })
		expect(parsePeriod("2027-Q3", { today })).toEqual({ value: "2027-09-30", period: "quarter" })
		expect(parsePeriod("H1", { today })).toEqual({ value: "2027-06-30", period: "half" })
		expect(parsePeriod("h2 27", { today })).toEqual({ value: "2027-12-31", period: "half" })
		expect(parsePeriod("May", { today })).toEqual({ value: "2027-05-31", period: "month" })
		expect(parsePeriod("May 2027", { today })).toEqual({ value: "2027-05-31", period: "month" })
		expect(parsePeriod("dec", { today })).toEqual({ value: "2026-12-31", period: "month" })
		expect(parsePeriod("2028", { today })).toEqual({ value: "2028-12-31", period: "year" })
	})

	it("leaves days and words to the day parser", () => {
		for (const text of ["05/20/2027", "May 20", "tomorrow", "next fri", "H3", "Q5", "", "may be"]) expect(parsePeriod(text, { today })).toBeNull()
	})
})

it("reads no period in the year 0000, which doesn't exist", () => {
	for (const text of ["0000", "Q4 0000", "H1 0000", "may 0000"]) expect(parsePeriod(text, { today: "2026-12-04" })).toBeNull()
})
