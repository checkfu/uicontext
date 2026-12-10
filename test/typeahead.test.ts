import { describe, expect, it } from "vitest"
import { treeKey, type TreeNode, visibleRows } from "../src/TreeView.ts"
import { treeTableKey, type TreeTableRow, visibleEntries } from "../src/TreeTable.ts"
import { Typeahead, typeTo } from "../src/Typeahead.core.ts"

const people = [{ label: "Ada" }, { label: "Bea" }, { label: "Bo", disabled: true }, { label: "Bram" }, { label: "Cy" }]
const label = (p: (typeof people)[number]) => p

describe("type to jump", () => {
	it("lands on the next item that starts with what was typed", () => {
		const first = typeTo(Typeahead.initial, "b", people, 0, label)
		expect(first.hit?.label).toBe("Bea")
		const more = typeTo(first.state, "r", people, 1, label)
		expect(more.hit?.label).toBe("Bram")
	})

	it("cycles through items that share a letter, skipping disabled ones", () => {
		const once = typeTo(Typeahead.initial, "b", people, 0, label)
		const twice = typeTo(once.state, "b", people, 1, label)
		expect(twice.hit?.label).toBe("Bram")
		expect(typeTo(twice.state, "b", people, 3, label).hit?.label).toBe("Bea")
	})

	it("starts over once the pause clears what was typed", () => {
		const typed = typeTo(Typeahead.initial, "b", people, 0, label).state
		expect(Typeahead.isTyping(typed)).toBe(true)
		const cleared = Typeahead.reset(typed)
		expect(typeTo(cleared, "c", people, 1, label).hit?.label).toBe("Cy")
	})

	it("finds nothing for a letter no item starts with", () => {
		expect(typeTo(Typeahead.initial, "z", people, 0, label).hit).toBeUndefined()
	})

	it("is the same in a tree and a tree grid", () => {
		const nodes: ReadonlyArray<TreeNode> = [
			{ id: "a", parent: null, label: "Ada" },
			{ id: "b", parent: null, label: "Bea" },
			{ id: "r", parent: null, label: "Bram" },
		]
		const rows = visibleRows(nodes, [])
		const tree = treeKey(rows, [], "a", "b")
		expect(tree.focus).toBe("b")
		expect(treeKey(rows, [], "b", "b", tree.typeahead).focus).toBe("r")
		const grid: ReadonlyArray<TreeTableRow> = nodes.map((n) => ({ id: n.id, parent: null, cells: { name: n.label } }))
		const entries = visibleEntries(grid, [])
		const cell = treeTableKey(entries, [], { id: "a", column: -1 }, "b", { columns: 1, first: "name" })
		expect(cell.focus).toEqual({ id: "b", column: -1 })
		expect(treeTableKey(entries, [], { id: "b", column: -1 }, "b", { columns: 1, first: "name", ...(cell.typeahead === undefined ? {} : { typeahead: cell.typeahead }) }).focus).toEqual({ id: "r", column: -1 })
	})
})
