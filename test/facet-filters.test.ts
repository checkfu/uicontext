import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { choicesOn, type Facet, FacetFilters, rangeOf, ticked, withoutChoice } from "../src/FacetFilters.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

const price: Extract<Facet, { kind: "range" }> = { kind: "range", id: "price", label: "Price", min: 0, max: 200, currency: "USD" }
const colors = ["Red", "Blue", "Green", "Black", "White", "Grey", "Pink", "Teal"].map((c, i) => ({ value: c.toLowerCase(), label: c, count: i }))
const facets: ReadonlyArray<Facet> = [{ kind: "options", id: "color", label: "Color", options: colors }, price]

describe("facet filters", () => {
	it("reads, counts and removes choices", () => {
		const value = { color: ["red", "teal"], price: [20, 80] as const }
		expect(ticked(value, "color")).toEqual(["red", "teal"])
		expect(ticked(value, "price")).toEqual([])
		expect(rangeOf(value, price)).toEqual([20, 80])
		expect(rangeOf({ price: [0, 200] }, price)).toBeNull()
		expect(choicesOn(facets, value)).toBe(3)
		expect(withoutChoice(value, "color", "red")).toEqual({ color: ["teal"], price: [20, 80] })
		expect(withoutChoice({ color: ["red"] }, "color", "red")).toEqual({})
		expect(withoutChoice(value, "price", "")).toEqual({ color: ["red", "teal"] })
	})

	it("shows six, then Show more, keeping a ticked option in view", async () => {
		const html = await ssr(page((h) => FacetFilters(h, { props: { facets, value: { color: ["teal"] }, locale: "en-US" } })), {})
		const text = textOf(html)
		expect(text).toContain("Grey")
		expect(text).not.toContain("Pink")
		expect(text).toContain("Teal")
		expect(text).toContain("Show 1 more")
		expect(html).toContain("aria-label=\"Remove filter: Teal\"")
		expect(html).toContain("aria-label=\"Color, 1 selected\"")
		expect(text).toContain("Clear all")
	})

	it("writes a range chip in its currency and turns off options that match nothing", async () => {
		const html = await ssr(page((h) => FacetFilters(h, { props: { facets, value: { price: [20, 80] }, locale: "en-US" } })), {})
		expect(textOf(html)).toContain("Price: $20–$80")
		// Red counts 0 and isn't ticked
		expect(html).toMatch(/<button[^>]*disabled[^>]*>/u)
	})
})
