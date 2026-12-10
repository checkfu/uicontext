import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Block, paragraph } from "../../src/Blocks.ts"
import { EditorArgs } from "../../src/EditorMount.ts"
import { leaveState } from "../../src/templates/shared/leave.ts"

// Every render compares a mount's args with the last ones, so on a long page each keystroke pays
// for that comparison. It must cost well under what walking the blocks through the schema does.
// The two are timed in turns, a few rounds each, and compared by their medians: a garbage
// collection or a busy runner during one 20-compare sample (a few milliseconds) can't decide it.

const page = (n: number, last: string): ReadonlyArray<Block> =>
	Array.from({ length: n }, (_, i) => ({
		...paragraph(`b${i}`),
		content: [{ text: "Some " }, { text: "bold", marks: ["bold"] }, { text: i === n - 1 ? last : ` words in line ${i}` }],
	}))

const cost = (compare: () => boolean) => {
	compare()
	const start = performance.now()
	for (let i = 0; i < 20; i++) compare()
	return performance.now() - start
}

const median = (xs: ReadonlyArray<number>) => [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)]!

/** The median cost of `compare` and of the schema walk, timed one after the other in each round. */
const against = (walk: () => boolean, compare: () => boolean) => {
	const walks: Array<number> = []
	const compares: Array<number> = []
	for (let round = 0; round < 5; round++) {
		walks.push(cost(walk))
		compares.push(cost(compare))
	}
	return { walk: median(walks), compare: median(compares) }
}

describe("a keystroke on a long page", () => {
	const a = page(400, "a")
	const b = page(400, "b")
	const walkBlocks = Schema.toEquivalence(Schema.Array(Block))
	const schemaWalk = () => walkBlocks(a, b)

	it("compares the editor's blocks cheaply", () => {
		const args = (blocks: ReadonlyArray<Block>): EditorArgs => ({ blocks, placeholder: "", emptyPlaceholder: "", menuOpen: false, trigger: null, slash: true, mentions: true, select: null, held: null, menuId: "m", toolbarId: "t", asideId: "a", layerId: "l", handles: true, gutterId: "g", dropId: "d", comments: [], bubblesId: "c", databasesId: "x", uploads: [], words: { contents: "", contentsEmpty: "", database: "", button: "", editButton: "", addRow: "", addColumn: "", uploading: "", cancel: "", retry: "", remove: "" } })
		const same = Schema.toEquivalence(EditorArgs)
		const left = args(a)
		const right = args(b)
		expect(same(left, right)).toBe(false)
		expect(same(left, args(page(400, "a")))).toBe(true)
		const { walk, compare } = against(schemaWalk, () => same(left, right))
		expect(compare).toBeLessThan(walk / 2)
	})

	it("compares what a page saves on leaving cheaply", () => {
		const state = leaveState(Schema.Struct({ id: Schema.String, patch: Schema.NullOr(Schema.Struct({ blocks: Schema.Array(Block) })) }))
		const same = Schema.toEquivalence(state)
		const left = { id: "p", patch: { blocks: a } }
		const right = { id: "p", patch: { blocks: b } }
		expect(same(left, left)).toBe(true)
		const { walk, compare } = against(schemaWalk, () => same(left, right))
		expect(compare).toBeLessThan(walk / 2)
	})
})
