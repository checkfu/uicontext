import { HtmlCommand } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { DataGrid, DataGridMessage, type DataGridProps } from "../src/DataGrid.ts"
import { Item, type Property } from "../src/Property.ts"
import { showToast, ToastProvider } from "../src/Toast.ts"

// Escape in a cell's editor put back what the cell showed and nothing brought the typed words back.
// With `droppedNotice` the words are kept: a toast says so, and Mod+Z on that cell, before anything
// else is edited or focus moves, opens its editor with them again.

const { FocusedCell, PressedKey, PressedEditorKey, UpdatedDraft } = DataGridMessage
const fields: ReadonlyArray<Property> = [{ key: "summary", label: "Summary", kind: "text" }]
const items: ReadonlyArray<Item> = [1, 2, 3].map((n) => ({ id: `p${n}`, title: `Project ${n}`, values: { summary: n === 1 ? "Kept" : null } }))
const notice = "Dropped what you typed. Mod+Z brings it back."
const grid = (extra: Partial<DataGridProps> = {}): DataGridProps => ({ label: "Projects", records: items, fields, title: { label: "Project" }, ...extra })
const focused = { found: true }
const undo = PressedKey({ key: "z", shift: false, alt: false, mod: true })

type GridStory = Story.Steps<typeof DataGrid>

/** Focuses `item`'s summary cell and opens its editor. */
const open = (s: GridStory, item: string) => {
	s.send(FocusedCell({ item, key: "summary" })).send(PressedKey({ key: "F2", shift: false, alt: false, mod: false }))
	s.resolve(HtmlCommand.Focus, focused)
}

describe("words Escape drops from a cell's editor", () => {
	it("are kept and said, and Mod+Z on the cell opens its editor with them", () => {
		const s = Story.start(DataGrid, grid({ droppedNotice: notice }))
		s.shared(ToastProvider, {} as never)
		open(s, "p2")
		const { nonce } = s.model
		s.send(UpdatedDraft({ text: "Notes" })).send(PressedEditorKey({ key: "Escape", shift: false }))
		expect(s.model.editing).toBeNull()
		expect(s.model.dropped).toEqual({ item: "p2", key: "summary", text: "Notes" })
		s.sent(ToastProvider, showToast({ id: `dropped:${nonce}.0`, title: notice }))
		s.resolve(HtmlCommand.Focus, focused)
		s.send(undo)
		expect(s.model.editing).toEqual({ item: "p2", key: "summary", seen: null, byKey: true })
		expect(s.model.draft).toBe("Notes")
		// spent on that editor: the next Mod+Z is the grid's undo again
		expect(s.model.dropped).toBeNull()
	})

	it("are not kept when they don't differ from what the cell showed, or with no notice", () => {
		const s = Story.start(DataGrid, grid({ droppedNotice: notice }))
		s.shared(ToastProvider, {} as never)
		// nothing typed
		open(s, "p1")
		s.send(PressedEditorKey({ key: "Escape", shift: false }))
		s.resolve(HtmlCommand.Focus, focused)
		expect(s.model.dropped).toBeNull()
		// typed, then put back to what the cell showed
		open(s, "p1")
		s.send(UpdatedDraft({ text: "Elsewhere" })).send(UpdatedDraft({ text: "Kept" })).send(PressedEditorKey({ key: "Escape", shift: false }))
		s.resolve(HtmlCommand.Focus, focused)
		expect(s.model.dropped).toBeNull()
		expect(s.current.sent).toEqual([])
		const quiet = Story.start(DataGrid, grid())
		quiet.shared(ToastProvider, {} as never)
		open(quiet, "p2")
		quiet.send(UpdatedDraft({ text: "Notes" })).send(PressedEditorKey({ key: "Escape", shift: false }))
		quiet.resolve(HtmlCommand.Focus, focused)
		expect(quiet.model.dropped).toBeNull()
		expect(quiet.current.sent).toEqual([])
	})

	it("are forgotten by an edit or a move of the focus, and brought back only by Mod+Z", () => {
		const s = Story.start(DataGrid, grid({ droppedNotice: notice }))
		s.shared(ToastProvider, {} as never)
		open(s, "p2")
		const { nonce } = s.model
		s.send(UpdatedDraft({ text: "Notes" })).send(PressedEditorKey({ key: "Escape", shift: false }))
		s.sent(ToastProvider, showToast({ id: `dropped:${nonce}.0`, title: notice }))
		s.resolve(HtmlCommand.Focus, focused)
		// Mod+Shift+Z is a redo, not a way back
		s.send(PressedKey({ key: "z", shift: true, alt: false, mod: true }))
		expect(s.model.editing).toBeNull()
		expect(s.model.dropped).toEqual({ item: "p2", key: "summary", text: "Notes" })
		// focus moves to another cell
		s.send(FocusedCell({ item: "p3", key: "summary" }))
		expect(s.model.dropped).toBeNull()
		s.send(undo)
		expect(s.model.editing).toBeNull()
		// an edit opens on the same cell
		open(s, "p2")
		s.send(UpdatedDraft({ text: "More" })).send(PressedEditorKey({ key: "Escape", shift: false }))
		s.sent(ToastProvider, showToast({ id: `dropped:${nonce}.0`, title: notice }))
		s.resolve(HtmlCommand.Focus, focused)
		expect(s.model.dropped).toEqual({ item: "p2", key: "summary", text: "More" })
		s.send(PressedKey({ key: "a", shift: false, alt: false, mod: false }))
		expect(s.model.draft).toBe("a")
		expect(s.model.dropped).toBeNull()
	})
})
