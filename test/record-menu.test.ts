import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { Board, BoardEvents, BoardMessage, type BoardProps } from "../src/Board.ts"
import { MenuEvents } from "../src/Menu.core.ts"
import { RecordList, RecordListEvents, RecordListMessage, type RecordListProps } from "../src/RecordList.ts"
import { choiceEdits, recordMenuEntries, recordMenuPick } from "../src/RecordMenu.core.ts"
import type { Item, Property } from "../src/Property.ts"

// A record's right-click menu: a submenu per field, numbered, with the current value marked; the
// app's entries after them; and a pick that applies to the selection when the record is in it.

const fields: ReadonlyArray<Property> = [
	{
		key: "status",
		label: "Status",
		kind: "select",
		options: [
			{ value: "todo", label: "Todo" },
			{ value: "doing", label: "In Progress" },
			{ value: "done", label: "Done" },
		],
	},
	{ key: "priority", label: "Priority", kind: "select", empty: "No priority", options: [{ value: "high", label: "High" }, { value: "low", label: "Low" }] },
	{ key: "labels", label: "Labels", kind: "multiSelect", options: [{ value: "bug", label: "Bug" }, { value: "ui", label: "UI" }] },
]

const record = (n: number, status: string, labels: ReadonlyArray<string> = []): Item => ({ id: `i${n}`, title: `Task ${n}`, values: { status, priority: null, labels: [...labels] } })
const records = [record(1, "todo", ["bug"]), record(2, "todo", ["bug", "ui"]), record(3, "doing")]
const shortcuts = [{ key: "s", field: "status" }, { key: "p", field: "priority" }, { key: "l", field: "labels" }]
const menu = { entries: [{ _tag: "Item" as const, value: "pin", label: "Pin to top", shortcut: "shift+p" }] }
const shown = (item: Item, key: string) => item.values[key] ?? null

describe("record menu entries", () => {
	it("leads with each field's choices, numbered, the shared value marked, then the app's entries", () => {
		const entries = recordMenuEntries({ fields, shortcuts, menu, targets: [records[0]!, records[1]!], shown })
		expect(entries.map((e) => e._tag)).toEqual(["Submenu", "Submenu", "Submenu", "Separator", "Item"])
		const [status, priority, labels] = entries
		expect(status).toMatchObject({ label: "Status", shortcut: "s" })
		// both are Todo: it's marked; the choices count from 1
		expect(status?._tag === "Submenu" && status.entries[0]).toMatchObject({
			_tag: "Radio",
			value: "todo",
			options: [{ label: "Todo", shortcut: "1" }, { label: "In Progress", shortcut: "2" }, { label: "Done", shortcut: "3" }],
		})
		// an empty choice comes first, as 0, and is the shared value
		expect(priority?._tag === "Submenu" && priority.entries[0]).toMatchObject({ value: ":none", options: [{ label: "No priority", shortcut: "0" }, { label: "High", shortcut: "1" }, { label: "Low", shortcut: "2" }] })
		// a choice every record holds is ticked; one only some hold isn't
		expect(labels?._tag === "Submenu" && labels.entries.map((e) => e._tag === "Checkbox" && [e.label, e.checked])).toEqual([["Bug", true], ["UI", false]])
	})

	it("marks no value when the records differ", () => {
		const [status] = recordMenuEntries({ fields, shortcuts, menu: {}, targets: [records[0]!, records[2]!], shown })
		expect(status?._tag === "Submenu" && status.entries[0]).toMatchObject({ value: null })
	})

	it("reads a field's pick as edits, and anything else as the app's action", () => {
		const pick = recordMenuPick(MenuEvents.RequestedPickRadio({ group: "field:status", value: "done" }))
		expect(pick).toEqual({ _tag: "Choice", key: "status", choice: "done" })
		expect(pick._tag === "Choice" && choiceEdits(fields[0]!, records, shown, pick)).toEqual([
			{ item: "i1", value: "done" },
			{ item: "i2", value: "done" },
			{ item: "i3", value: "done" },
		])
		expect(recordMenuPick(MenuEvents.RequestedPick({ value: "pin" }))).toEqual({ _tag: "Action", action: "pin" })
	})
})

const listProps = (extra: Partial<RecordListProps> = {}): RecordListProps => ({ label: "Tasks", records, fields, shortcuts, menu, ...extra })

describe("List right-click menu", () => {
	it("applies a choice to the whole selection when the row is in it, and closes", () => {
		const s = Story.start(RecordList, listProps())
		s.send(RecordListMessage.RequestedSelection({ items: ["i1", "i3"] })).emitted(RecordListEvents.Selected({ items: ["i1", "i3"] }))
		s.send(RecordListMessage.ChangedRowMenu({ menu: { open: true, target: "row", submenu: null } }))
		s.send(RecordListMessage.PickedRowMenu({ item: "i3", event: MenuEvents.RequestedPickRadio({ group: "field:status", value: "done" }) }))
		const [first, second] = s.model.pending
		s.emitted(
			RecordListEvents.RequestedEdit({ request: first!.request, item: "i1", key: "status", value: "done", before: "todo" }),
			RecordListEvents.RequestedEdit({ request: second!.request, item: "i3", key: "status", value: "done", before: "doing" }),
		)
		expect(s.model.rowMenu.open).toBe(false)
	})

	it("applies to the row alone when it isn't selected, and asks the app for its own entries", () => {
		const s = Story.start(RecordList, listProps())
		s.send(RecordListMessage.RequestedSelection({ items: ["i1"] })).emitted(RecordListEvents.Selected({ items: ["i1"] }))
		s.send(RecordListMessage.PickedRowMenu({ item: "i2", event: MenuEvents.RequestedPick({ value: "pin" }) }))
		s.emitted(RecordListEvents.RequestedAction({ action: "pin", items: ["i2"] }))
	})

	it("keeps the menu open while labels are ticked", () => {
		const s = Story.start(RecordList, listProps())
		s.send(RecordListMessage.ChangedRowMenu({ menu: { open: true, target: "row", submenu: "field:labels" } }))
		s.send(RecordListMessage.PickedRowMenu({ item: "i3", event: MenuEvents.RequestedToggle({ value: "field:labels\u0001ui", checked: true }) }))
		s.emitted(RecordListEvents.RequestedEdit({ request: s.model.pending[0]!.request, item: "i3", key: "labels", value: ["ui"], before: [] }))
		expect(s.model.rowMenu.open).toBe(true)
	})
})

const boardProps = (extra: Partial<BoardProps> = {}): BoardProps => ({ label: "Tasks", records, fields, view: { groupBy: "status" }, shortcuts, menu, selectable: true, ...extra })

describe("Board right-click menu", () => {
	it("applies a choice to the selected cards and an action to the card alone", () => {
		const s = Story.start(Board, boardProps())
		s.send(BoardMessage.RequestedSelection({ items: ["i1", "i2"] })).emitted(BoardEvents.Selected({ items: ["i1", "i2"] }))
		s.send(BoardMessage.PickedCardMenu({ item: "i2", event: MenuEvents.RequestedPickRadio({ group: "field:priority", value: "high" }) }))
		const [first, second] = s.model.pending
		s.emitted(
			BoardEvents.RequestedEdit({ request: first!.request, item: "i1", key: "priority", value: "high" }),
			BoardEvents.RequestedEdit({ request: second!.request, item: "i2", key: "priority", value: "high" }),
		)
		s.send(BoardMessage.PickedCardMenu({ item: "i3", event: MenuEvents.RequestedPick({ value: "pin" }) }))
		s.emitted(BoardEvents.RequestedAction({ action: "pin", items: ["i3"] }))
	})
})
