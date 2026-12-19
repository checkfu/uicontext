import { HtmlCommand } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { Board, BoardEvents, BoardMessage } from "../src/Board.ts"
import { choiceDigits, digitPick, NEW_CHOICE, newChoiceItem } from "../src/ChoicePicker.ts"
import { Detail, DetailEvents, DetailMessage } from "../src/Detail.ts"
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
		s.emitted(RecordListEvents.RequestedEdit({ request: s.model.pending[0]!.request, item: "i1", key: "status", value: "done", before: "todo" }))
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

describe("new choices", () => {
	const labels: Property = { key: "labels", label: "Labels", kind: "multiSelect", create: "New label", options: [{ value: "bug", label: "Bug" }] }
	const tasks: ReadonlyArray<Item> = [{ id: "i1", title: "One", values: { status: "todo", labels: ["bug"] } }, { id: "i2", title: "Two", values: { status: "todo", labels: [] } }]

	it("offer the typed name when the field takes new ones and no choice has it", () => {
		expect(newChoiceItem(labels, "  Slow pages ")).toEqual([{ value: NEW_CHOICE, label: "Slow pages", create: "New label" }])
		expect(newChoiceItem(labels, "bug")).toEqual([])
		expect(newChoiceItem(labels, "  ")).toEqual([])
		expect(newChoiceItem({ ...labels, create: undefined }, "perf")).toEqual([])
		// the row carries no digit, so the choices keep theirs
		expect(choiceDigits([...newChoiceItem(labels, "perf"), { value: "bug", label: "Bug" }], ":none").get("bug")).toBe("1")
	})

	it("in a list's picker, ask the app to add the name for the selected rows and keep the picker open", () => {
		const s = Story.start(RecordList, { label: "Tasks", records: tasks, fields: [status, labels] })
		s.send(RecordListMessage.ClickedCell({ item: "i1", key: "labels" }))
		s.send(RecordListMessage.RequestedEditorQuery({ query: "Slow pages" }))
		s.send(RecordListMessage.PickedEditorOption({ value: NEW_CHOICE, checked: undefined }))
		s.emitted(RecordListEvents.RequestedNewChoice({ key: "labels", label: "Slow pages", items: ["i1"] }))
		expect(s.model.editing).not.toBeNull()
		expect(s.model.query).toBe("")
	})

	it("in a board's picker, ask for the focused card", () => {
		const s = Story.start(Board, { label: "Tasks", records: tasks, fields: [status, labels], view: { groupBy: "status" }, shortcuts: [{ key: "l", field: "labels" }] })
		s.send(BoardMessage.FocusedCard({ item: "i2" }))
		s.send(BoardMessage.PressedKey({ key: "l", shift: false, alt: false, mod: false }))
		s.send(BoardMessage.RequestedQueryShortcutMenu({ query: "perf" }))
		s.send(BoardMessage.PickedShortcutMenuChoice({ value: NEW_CHOICE, checked: undefined }))
		s.emitted(BoardEvents.RequestedNewChoice({ key: "labels", label: "perf", items: ["i2"] }))
	})

	it("in a record's panel, ask for the record", () => {
		const s = Story.start(Detail, { record: tasks[0]!, fields: [status, labels] })
		s.send(DetailMessage.ClickedProperty({ key: "labels" }))
		s.send(DetailMessage.RequestedEditorQuery({ query: "perf" }))
		s.send(DetailMessage.PickedEditorOption({ value: NEW_CHOICE, checked: undefined }))
		s.emitted(DetailEvents.RequestedNewChoice({ key: "labels", label: "perf", items: ["i1"] }))
	})
})
