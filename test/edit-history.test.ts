import { describe, expect, it } from "vitest"
import { changeOf, describeChange, emptyHistory, pushChange, redoChange, undoChange } from "../src/domain/EditHistory.ts"
import type { Item, Property } from "../src/domain/Record.ts"

// Undo for record edits: a gesture's edits are one change, read before they land; undo asks for the old
// values back and redo for the new ones again.

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "done", label: "Done" }] },
	{ key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High" }, { value: "low", label: "Low" }] },
]
const records: ReadonlyArray<Item> = [
	{ id: "a", title: "Alpha", prefix: "T-1", values: { status: "todo", priority: "low" } },
	{ id: "b", title: "Bravo", prefix: "T-2", values: { status: "todo", priority: "low" } },
]

describe("EditHistory", () => {
	it("reads a change before it lands, leaving out no-ops and unknown records", () => {
		const change = changeOf([
			{ item: "a", key: "status", value: "done" },
			{ item: "a", key: "priority", value: "low" },
			{ item: "z", key: "status", value: "done" },
		], records)
		expect(change).toEqual([{ item: "a", key: "status", before: "todo", after: "done" }])
	})

	it("undoes and redoes the newest change, and a new change clears redo", () => {
		const first = changeOf([{ item: "a", key: "status", value: "done" }, { item: "a", key: "priority", value: "high" }], records)
		const history = pushChange(emptyHistory, first)
		const undone = undoChange(history)
		expect(undone.edits).toEqual([{ item: "a", key: "status", value: "todo" }, { item: "a", key: "priority", value: "low" }])
		expect(undone.history.done).toEqual([])
		const redone = redoChange(undone.history)
		expect(redone.edits).toEqual([{ item: "a", key: "status", value: "done" }, { item: "a", key: "priority", value: "high" }])
		expect(pushChange(undone.history, changeOf([{ item: "b", key: "status", value: "done" }], records)).undone).toEqual([])
		expect(undoChange(emptyHistory).edits).toEqual([])
	})

	it("says what a change did", () => {
		expect(describeChange(changeOf([{ item: "a", key: "status", value: "done" }, { item: "a", key: "priority", value: "high" }], records), fields, records)).toBe("T-1: Status Done, Priority High")
		const both = changeOf([{ item: "a", key: "status", value: "done" }, { item: "b", key: "status", value: "done" }], records)
		expect(describeChange(both, fields, records, { one: "issue", other: "issues" })).toBe("2 issues: Status Done")
		expect(describeChange(changeOf([{ item: "a", key: "priority", value: null }], records), fields, records)).toBe("T-1: Priority cleared")
	})
})
