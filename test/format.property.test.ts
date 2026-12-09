import { describe, expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { formatCount, formatMoney, formatNumber, formatPercent, initials, middleTruncate } from "../src/domain/Format.ts"

const Finite = Schema.Finite
// Words that read as names: a letter first, and none of the suffixes initials skip (Jr, Sr, II).
const Word = Schema.String.check(
	Schema.isPattern(/^[A-Za-z][a-z]{2,6}$/u),
	Schema.makeFilter((word) => !["jr", "sr", "ii", "iii", "iv", "phd", "md", "esq"].includes(word.toLowerCase())),
)

describe("format", () => {
	it.prop("formats any finite number as text", [Finite], ([n]) => {
		for (const text of [formatNumber(n), formatMoney(n), formatPercent(n), formatCount(n, "task")]) {
			expect(text.length).toBeGreaterThan(0)
		}
	})

	it.prop("initials are at most two letters for any name", [Schema.String], ([name]) => {
		expect(Array.from(new Intl.Segmenter().segment(initials(name))).length).toBeLessThanOrEqual(2)
	})

	it.prop("initials take the first and last word of a name", [Schema.NonEmptyArray(Word)], ([names]) => {
		const first = names[0].charAt(0).toUpperCase()
		const last = names.length === 1 ? "" : (names.at(-1) ?? "").charAt(0).toUpperCase()
		expect(initials(names.join(" "))).toBe(first + last)
	})

	it.prop("middle truncation fits the limit and keeps short text", [Schema.String, Schema.Int], ([text, limit]) => {
		const max = 14 + (Math.abs(limit) % 80)
		expect(Array.from(middleTruncate(`${text}${"abcdefghij".repeat(10)}.pdf`, max)).length).toBeLessThanOrEqual(max)
		const short = middleTruncate(text, max)
		expect(Array.from(short).length).toBeLessThanOrEqual(max)
		if (Array.from(text).length <= max) expect(short).toBe(text)
	})
})
