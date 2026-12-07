import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { FeedbackSurvey, netPromoterScore, npsGroup, scoresOf } from "../src/FeedbackSurvey.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

describe("feedback survey", () => {
	it("scores a Net Promoter Score", () => {
		expect(scoresOf("recommend")).toHaveLength(11)
		expect(scoresOf("satisfied")).toEqual([1, 2, 3, 4, 5])
		expect([0, 6, 7, 8, 9, 10].map(npsGroup)).toEqual(["detractor", "detractor", "passive", "passive", "promoter", "promoter"])
		expect(netPromoterScore([])).toBeNull()
		expect(netPromoterScore([10, 9, 8, 3])).toBe(25)
		expect(netPromoterScore([0, 0])).toBe(-100)
	})

	it("asks 0 to 10 with the end scores named", async () => {
		const html = await ssr(page((h) => FeedbackSurvey(h, { props: { open: true, inline: true, locale: "en-US" } })), {})
		expect(textOf(html)).toContain("How likely are you to recommend us")
		expect((html.match(/type="radio"/gu) ?? []).length).toBe(11)
		expect(html).toContain("aria-label=\"0, Not likely\"")
		expect(html).toContain("aria-label=\"10, Very likely\"")
		expect(textOf(html)).not.toContain("Send")
	})

	it("thanks once sent, and draws nothing when closed", async () => {
		expect(textOf(await ssr(page((h) => FeedbackSurvey(h, { props: { open: true, sent: true, scale: "satisfied" } })), {}))).toContain("Thanks for telling us.")
		expect(textOf(await ssr(page((h) => FeedbackSurvey(h, { props: { open: false } })), {}))).toBe("")
	})
})
