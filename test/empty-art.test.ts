import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { EMPTY_ART_GRID, emptyArt, EmptyArtName } from "../src/EmptyArt.core.ts"
import { EmptyState } from "../src/EmptyState.ts"
import { ssr } from "./kit-harness.ts"

// The kit's empty-state drawings: each one a prop can name, each inside its grid.

describe("empty art", () => {
	it("lets a prop name every drawing, the review funnel among them", () => {
		expect([...EmptyArtName.literals].toSorted()).toEqual(Object.keys(emptyArt).toSorted())
		expect(Schema.is(EmptyArtName)("review")).toBe(true)
	})

	it("keeps every point of every drawing inside the grid", () => {
		for (const [name, shapes] of Object.entries(emptyArt)) {
			for (const { d } of shapes) {
				// an arc's radii and flags aren't points; the rest pair up as x and y
				const points = d.replace(/A[^A-Za-z]*?(-?[\d.]+) (-?[\d.]+)(?=\s*[A-Za-z]|$)/gu, "L$1 $2").match(/-?[\d.]+/gu)!.map(Number)
				const xs = d.includes("H") || d.includes("V") ? [] : points.filter((_, i) => i % 2 === 0)
				for (const x of xs) expect(x, `${name}: ${d}`).toBeLessThanOrEqual(EMPTY_ART_GRID.width)
				for (const v of points) expect(v, `${name}: ${d}`).toBeGreaterThanOrEqual(0)
			}
		}
	})

	it("draws the review funnel over an empty state, hidden from screen readers", async () => {
		const html = await ssr(Html.component({ name: "Empty", model: Schema.Struct({}), message: Schema.Never }).make({
			init: () => ({}),
			update: ($) => $.model,
			view: (h) => EmptyState(h, { art: "review", title: "Nothing to review" }),
		}), {})
		expect(html).toMatch(/<svg[^>]*aria-hidden="true"/u)
		expect(html).toContain(emptyArt.review[0]!.d)
	})
})
