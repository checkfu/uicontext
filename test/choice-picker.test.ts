import { HtmlCommand } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { Board, BoardEvents, BoardMessage } from "../src/Board.ts"
import { choiceDigits, digitPick } from "../src/ChoicePicker.ts"
import { RecordList, RecordListEvents, RecordListMessage } from "../src/RecordList.ts"
import type { Item, Property } from "../src/Property.ts"

// A field's picker numbers its choices (the empty one 0, the rest from 1), and a digit typed into its
// empty search picks that choice at once.

const status: Property = { key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "doing", label: "In Progress" }, { value: "done", label: "Done" }] }
const priority: Property = { key: "priority", label: "Priority", kind: "select", empty: "No priority", options: [{ value: "high", label: "High" }, { value: "low", label: "Low" }] }
const records: ReadonlyArray<Item> = [{ id: "i1", title: "One", values: { status: "todo", priority: "high" } }, { id: "i2", title: "Two", values: { status: "doing", priority: null } }]

describe("choice digits", () => {
	it("number the empty choice 0 and the rest from 1, up to 9", () => {
		const items = [{ value: ":none", label: "No priority" }, ...Array.from({ length: 11 }, (_, n) => ({ value: `c${n}`, label: `C${n}` }))]
		const digits = choiceDigits(items, ":none")
		expect([digits.get(":none"), digits.get("c0"), digits.get("c8"), digits.get("c9")]).toEqual(["0", "1", "9", undefined])
	})

	it("pick only for one digit typed into an empty search", () => {
		const items = [{ value: "todo", label: "Todo" }, { value: "doing", label: "In Progress" }]
		expect(digitPick(items, ":none", "", "2")).toBe("doing")
		expect(digitPick(items, ":none", "", "7")).toBeUndefined()
		expect(digitPick(items, ":none", "d", "d2")).toBeUndefined()
		expect(digitPick(items, ":none", "", "in")).toBeUndefined()
	})
})

describe("digit picks", () => {
	it("in a list's picker, set the row at once", () => {
		const s = Story.start(RecordList, { label: "Tasks", records, fields: [status, priority] })
		s.send(RecordListMessage.ClickedCell({ item: "i1", key: "status" }))
		s.send(RecordListMessage.RequestedEditorQuery({ query: "3" }))
		s.emitted(RecordListEvents.RequestedEdit({ request: s.model.pending[0]!.request, item: "i1", key: "status", value: "done" }))
		expect(s.model.editing).toBeNull()
		s.expectExact(HtmlCommand.Focus).resolve(HtmlCommand.Focus, { found: true })
	})

	it("in a board's picker, 0 empties the field", () => {
		const s = Story.start(Board, { label: "Tasks", records, fields: [status, priority], view: { groupBy: "status" }, shortcuts: [{ key: "p", field: "priority" }] })
		s.send(BoardMessage.FocusedCard({ item: "i1" }))
		s.send(BoardMessage.PressedKey({ key: "p", shift: false, alt: false, mod: false }))
		s.send(BoardMessage.RequestedQueryShortcutMenu({ query: "0" }))
		s.emitted(BoardEvents.RequestedEdit({ request: s.model.pending[0]!.request, item: "i1", key: "priority", value: null }))
	})
})
