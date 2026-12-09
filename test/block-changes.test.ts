import { describe, expect, it } from "vitest"
import { type Block, paragraph, plainText } from "../src/Blocks.ts"
import { alignBlocks, applyBlockChange, blockChanges, conflictOf } from "../src/domain/BlockChanges.ts"
import { pagesSeed, suggestionsSeed } from "../src/templates/doc-workspace/services/seed.ts"
import { sampleTimeAt } from "../src/templates/shared/sample.ts"

// Suggested edits: a model's new body lined up with the page, the changes listed in order, and each
// one taken into the page as it is now, or a conflict when the page moved under it.

const base: ReadonlyArray<Block> = [
	paragraph("a", "Your laptop arrives at least two days before you start."),
	paragraph("b", "Meet your buddy."),
	paragraph("c", "Have lunch on us."),
	paragraph("d", "Read the handbook."),
]
// what a model writes: every id new
const proposed: ReadonlyArray<Block> = [
	paragraph("x1", "Your laptop arrives two days before you start."),
	paragraph("x2", "Meet your buddy."),
	paragraph("x3", "Pick your benefits by Friday."),
	paragraph("x4", "Read the handbook."),
]
const texts = (blocks: ReadonlyArray<Block> | null) => (blocks ?? []).map((b) => plainText(b.content))

describe("block changes", () => {
	it("keeps the ids of unchanged and rewritten blocks", () => {
		expect(alignBlocks(base, proposed).map((b) => b.id)).toEqual(["a", "b", "x3", "d"])
	})

	it("lists a rewrite, an addition and a removal in page order", () => {
		const changes = blockChanges(base, alignBlocks(base, proposed))
		expect(changes.map((c) => [c.index, c.kind, c.block])).toEqual([[0, "changed", "a"], [1, "added", "x3"], [2, "removed", "c"]])
		expect(changes[1]!.after).toBe("b")
	})

	it("takes one change into the page, and calls a block edited since a conflict", () => {
		const [rewrite, addition, removal] = blockChanges(base, alignBlocks(base, proposed))
		expect(texts(applyBlockChange(base, addition!).blocks)).toEqual([...texts(base.slice(0, 2)), "Pick your benefits by Friday.", ...texts(base.slice(2))])
		expect(texts(applyBlockChange(base, removal!).blocks)).not.toContain("Have lunch on us.")
		const edited = base.map((b) => (b.id === "a" ? paragraph("a", "Laptops arrive on day one.") : b))
		expect(conflictOf(edited, rewrite!)).toBe("edited")
		expect(texts(applyBlockChange(edited, rewrite!, true).blocks)[0]).toBe("Your laptop arrives two days before you start.")
		expect(conflictOf(base.filter((b) => b.id !== "a"), rewrite!)).toBe("gone")
	})

	it("seeds the company brain's suggestion as three changes to onboarding", () => {
		const [suggestion] = suggestionsSeed(pagesSeed(sampleTimeAt(Date.parse("2026-12-01T00:00:00Z"))), "2026-12-01T00:00:00Z")
		expect(suggestion!.changes.map((c) => c.change.kind)).toEqual(["changed", "changed", "added"])
	})
})
