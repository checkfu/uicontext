import { describe, expect, it } from "vitest"
import { type Block, chosenBlocks, duplicateBlocks, topmostOf, withChildren } from "../src/Blocks.ts"

// A whole 5,000-block page chosen and copied (Mod+A twice, Mod+C) took over three minutes: each block
// looked the page up once per chosen block. Copying and duplicating it now takes one pass.

const page: ReadonlyArray<Block> = Array.from({ length: 5000 }, (_, i) => ({
	id: `b${i}`,
	type: "paragraph",
	content: [{ text: `Line ${i}` }],
	...(i % 5 === 0 ? {} : { indent: 1 }),
}))
const all = page.map((b) => b.id)

describe("choosing a whole long page", () => {
	it("copies its blocks, as many as before, in a blink", () => {
		const t0 = performance.now()
		const part = chosenBlocks(page, all)
		expect(performance.now() - t0).toBeLessThan(200)
		expect(part).toHaveLength(5000)
		// the same as the blocks under the chosen ones, in order
		expect(chosenBlocks(page, ["b5", "b10"]).map((b) => b.id)).toEqual(withChildren(page, ["b5", "b10"]))
		expect(chosenBlocks(page, ["b7"]).map((b) => b.id)).toEqual(["b7"])
	})

	it("finds the top blocks of a duplicate, not the ones nested under them", () => {
		const copy = duplicateBlocks(page, all)
		const t0 = performance.now()
		const top = topmostOf(copy.blocks, copy.ids)
		expect(performance.now() - t0).toBeLessThan(200)
		expect(top).toHaveLength(1000)
		expect(topmostOf(page, ["b0", "b1", "b6", "b10"])).toEqual(["b0", "b6", "b10"])
	})
})
