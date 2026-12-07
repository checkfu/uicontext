import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { caseShown, EvalCompare, type EvalCase, variantSummary } from "../src/EvalCompare.ts"
import { lineAmount, LineItems, LineItemsEvents, lineTotals, parseAmount } from "../src/LineItems.ts"
import { activeSegment, clock, talkTime, TranscriptPlayer } from "../src/TranscriptPlayer.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

describe("line items", () => {
	it("reads amounts the way people type them", () => {
		expect(parseAmount("1,200.50")).toBe(1200.5)
		expect(parseAmount("$40")).toBe(40)
		expect(parseAmount("12,50")).toBe(12.5)
		expect(parseAmount(" 3.5 ")).toBe(3.5)
		expect(parseAmount("")).toBeNull()
		expect(parseAmount("abc")).toBeNull()
	})

	it("rounds each line to cents and taxes each rate's sum", () => {
		expect(lineAmount({ quantity: 3, unitPrice: 0.335 })).toBe(1.01)
		const t = lineTotals([
			{ description: "a", quantity: 2, unitPrice: 10, taxRate: 0.2 },
			{ description: "b", quantity: 1, unitPrice: 5.55, taxRate: 0.2 },
			{ description: "c", quantity: 1, unitPrice: 100, taxRate: 0.05 },
			{ description: "d", quantity: 1, unitPrice: 9 },
		])
		expect(t.subtotal).toBe(134.55)
		expect(t.taxes).toEqual([{ rate: 0.05, base: 100, amount: 5 }, { rate: 0.2, base: 25.55, amount: 5.11 }])
		expect(t.total).toBe(144.66)
	})

	it("labels every field by its line and shows the total", async () => {
		const html = await ssr(page((h) => LineItems(h, { props: { label: "Bill", currency: "USD", locale: "en-US", value: [{ description: "Hours", quantity: 3, unitPrice: 120 }] } })), {})
		expect(html).toContain("aria-label=\"Quantity, line 1, Hours\"")
		expect(textOf(html)).toContain("$360.00")
		expect(html).not.toContain("Tax,")
	})

	it("hands back lines an app's own schema takes, with or without undefined in an optional rate", () => {
		const Exact = Schema.Struct({ description: Schema.String, quantity: Schema.Number, unitPrice: Schema.Number, taxRate: Schema.optionalKey(Schema.Number) })
		const Loose = Schema.Struct({ description: Schema.String, quantity: Schema.Number, unitPrice: Schema.Number, taxRate: Schema.optional(Schema.Number) })
		const event = LineItemsEvents.RequestedChange({ value: [{ description: "Hours", quantity: 1, unitPrice: 10 }], total: 10 })
		const exact: ReadonlyArray<typeof Exact.Type> = event.value
		const loose: ReadonlyArray<typeof Loose.Type> = event.value
		expect([exact.length, loose.length]).toEqual([1, 1])
	})
})

describe("transcript player", () => {
	const segs = [
		{ start: 0, end: 4, speaker: "A", text: "one" },
		{ start: 5, end: 11, speaker: "B", text: "two" },
		{ start: 12, end: 14, speaker: "A", text: "three" },
	]

	it("finds the spoken line, and none in a pause", () => {
		expect(activeSegment(segs, 6)).toBe(1)
		expect(activeSegment(segs, 4.5)).toBe(-1)
	})

	it("shares out the talking, most first", () => {
		expect(talkTime(segs)).toEqual([{ speaker: "A", seconds: 6, share: 0.5 }, { speaker: "B", seconds: 6, share: 0.5 }])
	})

	it("writes clock times", () => {
		expect(clock(7.9)).toBe("0:07")
		expect(clock(760)).toBe("12:40")
		expect(clock(3725)).toBe("1:02:05")
	})

	it("lists each line with a button to play from it", async () => {
		const html = await ssr(page((h) => TranscriptPlayer(h, { props: { label: "Call", src: "a.mp3", segments: segs, locale: "en" } })), {})
		expect(html).toContain("aria-label=\"Play from 0:05, B\"")
		expect(html).toContain("Transcript, 3 lines")
	})
})

describe("eval compare", () => {
	const variants = [{ id: "a", name: "A" }, { id: "b", name: "B" }]
	const cases: ReadonlyArray<EvalCase> = [
		{ id: "1", input: "x", outputs: { a: { text: "", pass: true, score: 1, latencyMs: 100 }, b: { text: "", pass: false, score: 0.5, latencyMs: 300 } } },
		{ id: "2", input: "y", outputs: { a: { text: "", pass: true, score: 0.5 }, b: { text: "", pass: true } } },
	]

	it("sums up each variant", () => {
		const [a, b] = variantSummary(variants, cases, { "1": "a", "2": "tie" })
		expect(a).toEqual({ id: "a", passed: 2, checked: 2, meanScore: 0.75, meanLatencyMs: 100, wins: 1 })
		expect(b!.passed).toBe(1)
		expect(b!.wins).toBe(0)
	})

	it("filters to disagreements, failures and unjudged cases", () => {
		expect(cases.filter((c) => caseShown(c, variants, {}, "differ")).map((c) => c.id)).toEqual(["1"])
		expect(cases.filter((c) => caseShown(c, variants, {}, "failing")).map((c) => c.id)).toEqual(["1"])
		expect(cases.filter((c) => caseShown(c, variants, { "1": "a" }, "unjudged")).map((c) => c.id)).toEqual(["2"])
	})

	it("gives each case a group of choices named Better answer", async () => {
		const html = await ssr(page((h) => EvalCompare(h, { props: { label: "Run", variants, cases, value: { "1": "b" } } })), {})
		expect(html.match(/<fieldset/g)?.length).toBe(2)
		expect(html.match(/type="radio"/g)?.length).toBe(6)
		expect(textOf(html)).toContain("1 of 2 cases judged")
	})
})
