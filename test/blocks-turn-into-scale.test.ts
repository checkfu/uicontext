import { describe, expect, it } from "vitest"
import { type Block, colorBlocks, setTypes } from "../src/Blocks.ts"

// Turning a whole 5,000-block page into headings, or coloring it, looked each chosen block up and
// copied the page once per block: 2 and 4 seconds. Both now take one pass.

const page: ReadonlyArray<Block> = Array.from({ length: 5000 }, (_, i) => ({
	id: `b${i}`,
	type: i % 100 === 0 ? "divider" : "paragraph",
	content: i % 100 === 0 ? [] : [{ text: `Line ${i}` }],
}))
const all = page.map((b) => b.id)

describe("many chosen blocks at once", () => {
	it("turns them all into another type in one pass", () => {
		const t0 = performance.now()
		const out = setTypes(page, all, "heading2")
		expect(performance.now() - t0).toBeLessThan(150)
		expect(out.filter((b) => b.type === "heading2")).toHaveLength(4950)
		// a divider isn't text, so it stays a divider
		expect(out[0]!.type).toBe("divider")
		expect(out[1]).toMatchObject({ id: "b1", type: "heading2", content: [{ text: "Line 1" }] })
		// nothing to turn: the same page back
		expect(setTypes(page, ["b0", "missing"], "heading2")).toBe(page)
	})

	it("colors them all in one pass, and only them", () => {
		const t0 = performance.now()
		const out = colorBlocks(page, all.slice(0, 4000), "red")
		expect(performance.now() - t0).toBeLessThan(150)
		expect(out.filter((b) => b.color === "red")).toHaveLength(4000)
		expect(out[4000]).toBe(page[4000])
		expect(colorBlocks(out, ["b1"], undefined)[1]).not.toHaveProperty("color")
	})
})
