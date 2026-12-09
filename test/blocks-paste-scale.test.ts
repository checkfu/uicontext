import { describe, expect, it } from "vitest"
import { type Block, replaceRange, settleColumns } from "../src/Blocks.ts"

// Pasting 5,000 blocks into a 5,000-block page was one 830ms task, half of it settling which pasted
// blocks join a column: each looked down the rest of the page. It now takes one pass.

const line = (id: string, column?: number): Block => ({ id, type: "paragraph", content: [{ text: id }], ...(column === undefined ? {} : { column }) })
const page = Array.from({ length: 5000 }, (_, i) => line(`b${i}`))
const copied = Array.from({ length: 5000 }, (_, i) => line(`c${i}`))

describe("pasting a long page into a long page", () => {
	it("settles the pasted blocks' columns in one pass", () => {
		const pasted = replaceRange(page, { anchor: { block: "b4999", offset: 5 }, focus: { block: "b4999", offset: 5 } }, copied).blocks
		const t0 = performance.now()
		const out = settleColumns(page, pasted)
		expect(performance.now() - t0).toBeLessThan(100)
		expect(out).toHaveLength(pasted.length)
	})

	it("still puts a block pasted between two of a column's blocks in that column", () => {
		const before = [line("a", 0), line("b", 0), line("c")]
		const after = [line("a", 0), line("x"), line("y"), line("b", 0), line("c"), line("z")]
		expect(settleColumns(before, after).map((b) => `${b.id}${b.column === undefined ? "" : `@${b.column}`}`)).toEqual(["a@0", "x@0", "y@0", "b@0", "c", "z"])
	})
})
