import { describe, expect, it } from "vitest"
import { type Block, mergeBlocks, paragraph } from "../src/Blocks.ts"
import { blockMenuEntries, Editor } from "../src/Editor.ts"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { ssr } from "./kit-harness.ts"

// A 5,000-block page: what runs on every key, or when every block is chosen, must grow with the
// page, never with its square. Each check times a page ten times longer than another: linear work
// costs about ten times more, square work about a hundred.

const page = (n: number): ReadonlyArray<Block> =>
	Array.from({ length: n }, (_, i) => ({ ...paragraph(`b${i}`), content: [{ text: `Line ${i} with ` }, { text: "bold", marks: ["bold"] }] }))

/** The fastest of a few runs: a busy machine slows some runs, never speeds one up. */
const cost = (run: () => unknown) => {
	run()
	let best = Number.POSITIVE_INFINITY
	for (let i = 0; i < 7; i++) {
		const start = performance.now()
		run()
		best = Math.min(best, performance.now() - start)
	}
	return best
}

/** How much more `run` costs on a page ten times longer. */
const growth = (run: (blocks: ReadonlyArray<Block>) => unknown) => {
	const small = page(500)
	const large = page(5_000)
	return cost(() => run(large)) / Math.max(cost(() => run(small)), 0.02)
}

describe("a long page", () => {
	it("draws only its first screens before the editor is live, not every block twice", async () => {
		const blocks = page(5_000)
		const view = Html.component({ name: "LongPage", model: Schema.Struct({}), message: Schema.Never })
			.make({ init: () => ({}), update: ($) => $.model, view: (h) => Editor(h as never, { key: "e", props: { id: "e", label: "Page", blocks } }) as never })
		const html = await ssr(view, {})
		expect(html).toContain("Line 0 with")
		expect(html).not.toContain("Line 4999 with")
	})

	it("builds the block menu for every block chosen in linear time", () => {
		const menu = (blocks: ReadonlyArray<Block>) => blockMenuEntries({ id: "e", label: "Page", blocks }, blocks.map((b) => b.id))
		expect(growth(menu)).toBeLessThan(40)
	})

	it("merges an unchanged page by reference, not by printing every block", () => {
		const base = page(5_000)
		const mine = [...base.slice(0, 2_500), { ...base[2_500]!, content: [{ text: "edited" }] }, ...base.slice(2_501)]
		// warm the blocks' prints, as the page's earlier keys have
		mergeBlocks(base, mine, base)
		const merge = cost(() => mergeBlocks(base, mine, base))
		const print = cost(() => base.map((b) => JSON.stringify(b)))
		expect(mergeBlocks(base, mine, base)).toBe(mine)
		expect(merge).toBeLessThan(print / 2)
	})
})
