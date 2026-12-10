import { describe, expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { addDays, addMonths, epochDay, fromEpochDay, isoOf, partsOf } from "../src/dates/DateMath.ts"

// Days between 0001-01-01 and 9999-12-31, the range the ISO day schema accepts.
const Day = Schema.Int.check(Schema.isBetween({ minimum: -719_162, maximum: 2_932_896 }))
const Span = Schema.Int.check(Schema.isBetween({ minimum: -20_000, maximum: 20_000 }))
const Months = Schema.Int.check(Schema.isBetween({ minimum: -600, maximum: 600 }))

describe("date math", () => {
	it.prop("an epoch day and its ISO day convert both ways", [Day], ([day]) => {
		const iso = fromEpochDay(day)
		expect(epochDay(iso)).toBe(day)
		const parts = partsOf(iso)
		expect(parts === null ? null : isoOf(parts.year, parts.month, parts.day)).toBe(iso)
	})

	it.prop("adding days then subtracting them returns the start", [Day, Span], ([day, span]) => {
		if (day + span < -719_162 || day + span > 2_932_896) return
		const iso = fromEpochDay(day)
		expect(addDays(addDays(iso, span), -span)).toBe(iso)
		expect(epochDay(addDays(iso, span)) - day).toBe(span)
	})

	it.prop("months add up when the day exists in every month", [Day, Months, Months], ([day, first, second]) => {
		const iso = fromEpochDay(day)
		if ((partsOf(iso)?.day ?? 99) > 28) return
		const year = partsOf(iso)?.year ?? 0
		// both steps can move up to 50 years each, and every month on the way must lie in years 1 to 9999
		if (year < 101 || year > 9898) return
		expect(addMonths(addMonths(iso, first), second)).toBe(addMonths(iso, first + second))
	})
})
