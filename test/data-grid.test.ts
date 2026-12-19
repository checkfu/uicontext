import { UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlServer } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import * as Agent from "../src/agent/Agent.ts"
import { makeTools } from "../src/agent/AgentPage.ts"
import { calculate, calculationsFor } from "../src/domain/Calculation.ts"
import { viewOf } from "../src/domain/Record.ts"
import { Item, Outcome, type Property, Value } from "../src/Property.ts"
import { DataGrid, DataGridEvents, DataGridMessage, type DataGridProps } from "../src/DataGrid.ts"
import { showToast, ToastProvider } from "../src/Toast.ts"
import { ssr } from "./kit-harness.ts"

// K-TABLE: its logic as Stories, its server-rendered HTML, and its agent contract on TestHost.

const properties: ReadonlyArray<Property> = [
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
	{ key: "budget", label: "Budget", kind: "number" },
	{ key: "days", label: "Days", kind: "number", readOnly: "Computed from Due" },
	{ key: "summary", label: "Summary", kind: "text" },
	{ key: "shipped", label: "Shipped", kind: "checkbox" },
]

const item = (n: number, status: string): Item => ({
	id: `p${n}`,
	title: `Project ${n}`,
	values: { status, budget: n * 100, days: n, summary: null, shipped: false },
	cells: n === 2 ? { summary: { action: { id: "run", label: "Run agent" } } } : {},
})

const items = [item(1, "todo"), item(2, "doing"), item(3, "todo"), item(4, "done")]

const props = (extra: Partial<DataGridProps> = {}): DataGridProps => ({
	label: "Projects",
	records: items,
	fields: properties,
	title: { label: "Project", editable: true },
	resizable: true,
	actions: [
		{ id: "duplicate", label: "Duplicate" },
		{ id: "trash", label: "Delete", tone: "danger", consequential: true },
	],
	...extra,
})

const key = (k: string, extra: Partial<{ shift: boolean; alt: boolean; mod: boolean }> = {}) =>
	DataGridMessage.PressedKey({ key: k, shift: false, alt: false, mod: false, ...extra })

describe("Table logic", () => {
	it("focuses a cell on the first click and edits it on the second", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.PressedCell({ item: "p1", key: "status" }))
		s.send(DataGridMessage.FocusedCell({ item: "p1", key: "status" }))
		s.send(DataGridMessage.ClickedCell({ item: "p1", key: "status" }))
		expect(s.model.editing).toBeNull()
		s.send(DataGridMessage.PressedCell({ item: "p1", key: "status" }))
		s.send(DataGridMessage.ClickedCell({ item: "p1", key: "status" }))
		expect(s.model.editing).toEqual({ item: "p1", key: "status", seen: "todo", byKey: false })
		s.send(DataGridMessage.PickedEditorOption({ value: "done" }))
		const request = s.model.pending[0]!.request
		s.emitted(DataGridEvents.RequestedEdit({ request, item: "p1", key: "status", value: "done", before: "todo" }))
		expect(s.model.editing).toBeNull()
		s.expectExact(HtmlCommand.Focus).resolve(HtmlCommand.Focus, { found: true })
	})

	it("starts an edit with a typed character, and Tab saves and moves right", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.FocusedCell({ item: "p2", key: "budget" }))
		s.send(key("-"))
		s.resolve(HtmlCommand.Focus, { found: true })
		expect(s.model.editing).toEqual({ item: "p2", key: "budget", seen: 200, byKey: true })
		expect(s.model.draft).toBe("-")
		s.send(DataGridMessage.UpdatedDraft({ text: "-50" }))
		s.send(DataGridMessage.PressedEditorKey({ key: "Tab", shift: false }))
		const request = s.model.pending[0]!.request
		s.emitted(DataGridEvents.RequestedEdit({ request, item: "p2", key: "budget", value: -50, before: 200 }))
		expect(s.model.focus).toEqual({ item: "p2", key: "days" })
		expect(s.model.editing).toBeNull()
	})

	it("edits the title when it's editable, and clears a cell with Delete", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.FocusedCell({ item: "p3", key: "title" }))
		s.send(key("F2"))
		s.resolve(HtmlCommand.Focus, { found: true })
		expect(s.model.draft).toBe("Project 3")
		s.send(DataGridMessage.UpdatedDraft({ text: "Renamed" })).send(DataGridMessage.SubmittedDraft())
		const first = s.model.pending[0]!.request
		s.emitted(DataGridEvents.RequestedEdit({ request: first, item: "p3", key: "title", value: "Renamed", before: "Project 3" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(DataGridMessage.FocusedCell({ item: "p3", key: "budget" }))
		s.send(key("Delete"))
		const second = s.model.pending.at(-1)!.request
		s.emitted(DataGridEvents.RequestedEdit({ request: second, item: "p3", key: "budget", value: null, before: 300 }))
	})

	it("won't edit a computed column or a read-only table", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.FocusedCell({ item: "p1", key: "days" }))
		s.send(key("5"))
		expect(s.model.editing).toBeNull()
		const r = Story.start(DataGrid, props({ readOnly: "You can view this table, not edit it." }))
		r.send(DataGridMessage.FocusedCell({ item: "p1", key: "budget" }))
		r.send(key("Enter"))
		expect(r.model.editing).toBeNull()
		r.send(DataGridMessage.CommittedEdit({ item: "p1", key: "budget", value: 5 }))
		expect(r.model.pending).toEqual([])
	})

	it("pastes a block of tab-separated text, one request per cell, skipping read-only cells", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.FocusedCell({ item: "p1", key: "status" }))
		s.send(DataGridMessage.PastedText({ text: "Done\t700\t9\nin progress\t800\t9\n" }))
		const sent = s.model.pending.map((e) => [e.item, e.key, e.value])
		expect(sent).toEqual([
			["p1", "status", "done"],
			["p1", "budget", 700],
			["p2", "budget", 800],
		])
		expect(s.current.emitted).toHaveLength(3)
	})

	it("cycles a header's sort as a new view, and Shift adds a second key", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.ClickedHeader({ key: "budget" }))
		s.emitted(DataGridEvents.RequestedView({ view: viewOf({ sort: [{ key: "budget", direction: "asc" }] }) }))
		const sorted = Story.start(DataGrid, props({ view: { sort: [{ key: "budget", direction: "asc" }] } }))
		sorted.send(DataGridMessage.ClickedHeader({ key: "budget" }))
		sorted.emitted(DataGridEvents.RequestedView({ view: viewOf({ sort: [{ key: "budget", direction: "desc" }] }) }))
		sorted.send(DataGridMessage.ClickedHeader({ key: "status", shift: true }))
		sorted.emitted(
			DataGridEvents.RequestedView({
				view: viewOf({
					sort: [
						{ key: "budget", direction: "asc" },
						{ key: "status", direction: "asc" },
					],
				}),
			}),
		)
		const desc = Story.start(DataGrid, props({ view: { sort: [{ key: "budget", direction: "desc" }], hidden: ["days"] } }))
		desc.send(DataGridMessage.ClickedHeader({ key: "budget" }))
		// the rest of the view comes along
		desc.emitted(DataGridEvents.RequestedView({ view: viewOf({ sort: [], hidden: ["days"] }) }))
	})

	it("resizes a column by dragging or with Alt+Arrow, asking for the view's widths", () => {
		const s = Story.start(DataGrid, props({ view: { widths: { status: 200 } } }))
		s.send(DataGridMessage.PressedResize({ key: "budget", x: 300 }))
		s.send(DataGridMessage.MovedResize({ x: 340 }))
		expect(s.model.resizing?.width).toBe(172)
		s.send(DataGridMessage.ReleasedResize())
		s.emitted(DataGridEvents.RequestedView({ view: viewOf({ widths: { status: 200, budget: 172 } }) }))
		expect(s.model.resizing).toBeNull()
		s.send(DataGridMessage.FocusedCell({ item: ":header", key: "status" }))
		s.send(key("ArrowRight", { alt: true }))
		s.emitted(DataGridEvents.RequestedView({ view: viewOf({ widths: { status: 216 } }) }))
		// a press without a drag asks for nothing
		s.send(DataGridMessage.PressedResize({ key: "budget", x: 300 }))
		s.send(DataGridMessage.ReleasedResize())
		expect(s.current.emitted).toEqual([])
	})

	it("follows the view: hidden fields and their order, a filter, and Hide field from the menu", () => {
		const s = Story.start(
			DataGrid,
			props({
				hideable: true,
				view: {
					hidden: ["summary"],
					order: ["shipped", "status"],
					filter: { match: "all", conditions: [{ key: "status", op: "is", value: ["todo"] }] },
				},
			}),
		)
		s.send(DataGridMessage.ClickedHideColumn({ key: "budget" }))
		s.emitted(
			DataGridEvents.RequestedView({
				view: viewOf({
					hidden: ["summary", "budget"],
					order: ["shipped", "status"],
					filter: { match: "all", conditions: [{ key: "status", op: "is", value: ["todo"] }] },
				}),
			}),
		)
	})

	it("adds a column and runs a column's action", () => {
		const s = Story.start(
			DataGrid,
			props({ addColumn: "Add a field", columnActions: [{ id: "hide", label: "Hide field" }] }),
		)
		s.send(DataGridMessage.ClickedAddColumn())
		s.emitted(DataGridEvents.RequestedAddColumn())
		s.send(DataGridMessage.ToggledColumnMenu({ key: "budget", open: true }))
		expect(s.model.columnMenu).toBe("budget")
		s.send(DataGridMessage.ClickedColumnAction({ key: "budget", action: "hide" }))
		s.emitted(DataGridEvents.RequestedColumnAction({ key: "budget", action: "hide" }))
		expect(s.model.columnMenu).toBeNull()
		s.send(DataGridMessage.ClickedColumnAction({ key: "budget", action: "nope" }))
		expect(s.current.emitted).toEqual([])
	})

	it("groups rows under headers that fold with Left and open with Right, and adds into a group", () => {
		const s = Story.start(DataGrid, props({ view: { groupBy: "status" }, create: "Add a project" }))
		s.send(DataGridMessage.FocusedCell({ item: "g:todo", key: "title" }))
		s.send(key("ArrowLeft"))
		expect(s.model.collapsed).toEqual(["todo"])
		s.send(key("ArrowDown"))
		// the folded group's rows are skipped: the next entry is the next group's header
		expect(s.model.focus).toEqual({ item: "g:doing", key: "title" })
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(key("ArrowDown"))
		expect(s.model.focus).toEqual({ item: "p2", key: "title" })
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(DataGridMessage.FocusedCell({ item: "g:todo", key: "title" }))
		s.send(key("ArrowRight"))
		expect(s.model.collapsed).toEqual([])
		s.send(DataGridMessage.ClickedCreate({ group: "doing" }))
		s.emitted(DataGridEvents.RequestedCreate({ group: "doing" }))
		s.send(DataGridMessage.ClickedCreate({}))
		s.emitted(DataGridEvents.RequestedCreate({}))
	})

	it("pastes down the open rows only, past a folded group", () => {
		const s = Story.start(DataGrid, props({ view: { groupBy: "status" } }))
		s.send(DataGridMessage.ToggledGroup({ group: "doing" }))
		s.send(DataGridMessage.FocusedCell({ item: "p3", key: "budget" }))
		s.send(DataGridMessage.PastedText({ text: "1\n2\n" }))
		expect(s.model.pending.map((e) => [e.item, e.value])).toEqual([
			["p3", 1],
			["p4", 2],
		])
	})

	it("presses a cell's button, by click or Mod+Enter", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.ClickedCellAction({ item: "p2", key: "summary", action: "run" }))
		s.emitted(DataGridEvents.RequestedCellAction({ item: "p2", key: "summary", action: "run" }))
		s.send(DataGridMessage.FocusedCell({ item: "p2", key: "summary" }))
		s.send(key("Enter", { mod: true }))
		s.emitted(DataGridEvents.RequestedCellAction({ item: "p2", key: "summary", action: "run" }))
		s.send(DataGridMessage.ClickedCellAction({ item: "p1", key: "summary", action: "run" }))
		expect(s.current.emitted).toEqual([])
	})

	it("selects rows with Shift+Space and Mod+A, and moves into the header with ArrowUp", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.FocusedCell({ item: "p2", key: "title" }))
		s.send(key(" ", { shift: true }))
		s.emitted(DataGridEvents.Selected({ items: ["p2"] }))
		s.send(key("a", { mod: true }))
		s.emitted(DataGridEvents.Selected({ items: ["p1", "p2", "p3", "p4"] }))
		s.send(DataGridMessage.ClickedAction({ action: "trash" }))
		s.emitted(DataGridEvents.RequestedAction({ action: "trash", items: ["p1", "p2", "p3", "p4"] }))
		s.send(DataGridMessage.FocusedCell({ item: "p1", key: "budget" }))
		s.send(key("ArrowUp"))
		expect(s.model.focus).toEqual({ item: ":header", key: "budget" })
	})
})

// --- every field kind, the triage keys and Peek, on a small CRM base ---

const crmFields: ReadonlyArray<Property> = [
	{
		key: "stage",
		label: "Stage",
		kind: "select",
		options: [
			{ value: "lead", label: "Lead", tone: "gray" },
			{ value: "won", label: "Won", tone: "green" },
		],
	},
	{ key: "rating", label: "Rating", kind: "rating" },
	{
		key: "contact",
		label: "Primary contact",
		kind: "relation",
		relation: { target: "Contacts", multiple: true },
		options: [
			{ value: "c1", label: "Mina Park" },
			{ value: "c2", label: "Owen Diaz" },
		],
	},
	{ key: "files", label: "Contract files", kind: "attachment" },
	{ key: "email", label: "Email", kind: "email" },
	{ key: "arr", label: "ARR", kind: "number", format: { style: "currency", currency: "USD", decimals: 0 } },
	{ key: "deals", label: "Open deals", kind: "rollup", result: "number", rollup: { relation: "contact", field: "deals", aggregate: "count" } },
	{ key: "health", label: "Health", kind: "formula", formula: "if(prop(\"ARR\") > 0, \"Healthy\", \"At risk\")" },
	{ key: "won", label: "Won", kind: "checkbox" },
]

const company = (n: number, extra: Partial<Item["values"]> = {}): Item => ({
	id: `a${n}`,
	prefix: `CO-${n}`,
	title: ["Northwind Labs", "Bluefin Freight", "Harbor & Pine"][n - 1]!,
	values: {
		stage: "lead",
		rating: 2,
		contact: ["c1"],
		files: ["https://files.example.com/msa.pdf"],
		email: "ops@example.com",
		arr: 120000 * n,
		deals: n,
		health: "Healthy",
		won: false,
		...extra,
	},
	cells: n === 3 ? { health: { status: "error", note: "Division by zero" } } : {},
})

const crm = (extra: Partial<DataGridProps> = {}): DataGridProps => ({
	label: "Companies",
	records: [company(1), company(2), company(3)],
	fields: crmFields,
	shortcuts: [
		{ key: "s", field: "stage" },
		{ key: "r", field: "rating" },
		{ key: "w", field: "won" },
		{ key: "h", field: "health" },
	],
	...extra,
})

type TableStory = Story.Steps<typeof DataGrid>

/**
 * Sends `messages`, then acknowledges every event and settles every focus move they caused, as the
 * runtime would. Returns the edits requested among the events, as [row, field, value].
 */
const act = (s: TableStory, ...messages: ReadonlyArray<DataGridMessage>) => {
	const emitted: Array<DataGridEvents> = []
	const acknowledge = () => {
		const [first, ...rest] = s.current.emitted
		if (first === undefined) return
		emitted.push(first, ...rest)
		s.emitted(first, ...rest)
	}
	const settle = () => {
		acknowledge()
		while (s.current.pending.some((p) => p.command.name.startsWith("HtmlCommand"))) {
			s.resolve(HtmlCommand.Focus, { found: true })
			acknowledge()
		}
	}
	settle()
	for (const message of messages) {
		s.send(message)
		settle()
	}
	return emitted.flatMap((e) => (e._tag === "RequestedEdit" ? [[e.item, e.key, e.value]] : []))
}

describe("Table with every field kind", () => {
	it("picks a rating from its stars, or sets it with a digit", () => {
		const s = Story.start(DataGrid, crm())
		act(s, DataGridMessage.FocusedCell({ item: "a1", key: "rating" }), key("Enter"))
		expect(s.model.editing).toEqual({ item: "a1", key: "rating", seen: 2, byKey: true })
		expect(act(s, DataGridMessage.PickedEditorOption({ value: "4" }))).toEqual([["a1", "rating", 4]])
		expect(s.model.editing).toBeNull()
		expect(act(s, DataGridMessage.FocusedCell({ item: "a2", key: "rating" }), key("5"))).toEqual([["a2", "rating", 5]])
	})

	it("links several records from the relation's searchable menu, which stays open", () => {
		const s = Story.start(DataGrid, crm())
		act(s, DataGridMessage.FocusedCell({ item: "a1", key: "contact" }), key("O", { shift: true }))
		expect(s.model.editing).toEqual({ item: "a1", key: "contact", seen: ["c1"], byKey: true })
		expect(s.model.query).toBe("O")
		expect(act(s, DataGridMessage.PickedEditorOption({ value: "c2", checked: true }))).toEqual([
			["a1", "contact", ["c1", "c2"]],
		])
		expect(s.model.editing).toEqual({ item: "a1", key: "contact", seen: ["c1"], byKey: true })
		expect(act(s, DataGridMessage.PickedEditorOption({ value: "c1", checked: false }))).toEqual([
			["a1", "contact", ["c2"]],
		])
	})

	it("edits files as URLs, checks an email, and clears files with Delete", () => {
		const s = Story.start(DataGrid, crm())
		act(s, DataGridMessage.FocusedCell({ item: "a1", key: "files" }), key("F2"))
		expect(s.model.draft).toBe("https://files.example.com/msa.pdf")
		expect(
			act(
				s,
				DataGridMessage.UpdatedDraft({ text: "https://files.example.com/msa.pdf https://files.example.com/sow.docx" }),
				DataGridMessage.SubmittedDraft(),
			),
		).toEqual([["a1", "files", ["https://files.example.com/msa.pdf", "https://files.example.com/sow.docx"]]])
		expect(act(s, DataGridMessage.FocusedCell({ item: "a2", key: "files" }), key("Delete"))).toEqual([["a2", "files", []]])
		act(s, DataGridMessage.FocusedCell({ item: "a2", key: "email" }))
		expect(act(s, key("F2"), DataGridMessage.UpdatedDraft({ text: "not an address" }), DataGridMessage.SubmittedDraft())).toEqual(
			[],
		)
		expect(
			act(s, key("F2"), DataGridMessage.UpdatedDraft({ text: "billing@example.com" }), DataGridMessage.SubmittedDraft()),
		).toEqual([["a2", "email", "billing@example.com"]])
	})

	it("never edits a rollup or a formula", () => {
		const s = Story.start(DataGrid, crm())
		for (const field of ["deals", "health"]) {
			act(s, DataGridMessage.FocusedCell({ item: "a1", key: field }), key("Enter"), key("Delete"), key("7"))
			expect(s.model.editing).toBeNull()
			act(s, DataGridMessage.CommittedEdit({ item: "a1", key: field, value: 1 }))
		}
		expect(s.model.pending).toEqual([])
	})
})

describe("Table's triage keys and Peek", () => {
	it("moves with j and k, selects with x, and extends with Shift+J, without starting an edit", () => {
		const s = Story.start(DataGrid, crm())
		act(s, DataGridMessage.FocusedCell({ item: "a1", key: "email" }), key("j"))
		expect(s.model.focus).toEqual({ item: "a2", key: "email" })
		expect(s.model.editing).toBeNull()
		act(s, key("k"))
		expect(s.model.focus).toEqual({ item: "a1", key: "email" })
		s.send(key("x")).emitted(DataGridEvents.Selected({ items: ["a1"] }))
		s.send(key("J", { shift: true })).emitted(DataGridEvents.Selected({ items: ["a1", "a2"] }))
		s.resolve(HtmlCommand.Focus, { found: true })
		expect(s.model.focus).toEqual({ item: "a2", key: "email" })
		s.send(key("x")).emitted(DataGridEvents.Selected({ items: ["a1"] }))
		expect(s.model.editing).toBeNull()
	})

	it("opens a field's picker with its shortcut and applies the pick to every selected row", () => {
		const s = Story.start(DataGrid, crm())
		act(s, DataGridMessage.FocusedCell({ item: "a1", key: "email" }), key("x"), key("j"), key("x"), key("s"))
		expect(s.model.editing).toEqual({ item: "a2", key: "stage" })
		expect(s.model.shortcut).toEqual({ field: "stage", targets: ["a1", "a2"] })
		s.send(DataGridMessage.PickedEditorOption({ value: "won" }))
		const requests = s.current.emitted.flatMap((e) => (e._tag === "RequestedEdit" ? [e.request] : []))
		expect(new Set(requests).size).toBe(2)
		expect(act(s)).toEqual([
			["a1", "stage", "won"],
			["a2", "stage", "won"],
		])
		expect(s.model.shortcut).toBeNull()
		// focus goes back to the cell it was on
		expect(s.model.focus).toEqual({ item: "a2", key: "email" })
		// a checkbox's shortcut toggles it on every target; a computed field's does nothing
		expect(act(s, key("w"))).toEqual([
			["a1", "won", true],
			["a2", "won", true],
		])
		act(s, key("h"))
		expect(s.model.editing).toBeNull()
		// an unselected row's shortcut changes only that row
		act(s, key("j"), key("r"))
		expect(s.model.shortcut).toEqual({ field: "rating", targets: ["a3"] })
	})

	it("anchors a hidden field's picker on the row's title, and closing it returns focus", () => {
		const s = Story.start(DataGrid, crm({ view: { hidden: ["stage"] } }))
		act(s, DataGridMessage.FocusedCell({ item: "a2", key: "arr" }), key("s"))
		expect(s.model.editing).toEqual({ item: "a2", key: "title" })
		s.send(DataGridMessage.RequestedCloseEditor())
		expect(s.model.editing).toBeNull()
		expect(s.model.focus).toEqual({ item: "a2", key: "arr" })
		s.expectExact(HtmlCommand.Focus).resolve(HtmlCommand.Focus, { found: true })
	})

	it("peeks with Space, steps with j and k, and closes back onto the row's cell", () => {
		const s = Story.start(DataGrid, crm())
		act(s, DataGridMessage.FocusedCell({ item: "a1", key: "arr" }), key(" "))
		expect(s.model.peek).toBe("a1")
		act(s, DataGridMessage.SteppedPeek({ by: 1 }))
		expect(s.model.peek).toBe("a2")
		expect(s.model.focus).toEqual({ item: "a2", key: "arr" })
		act(s, DataGridMessage.SteppedPeek({ by: -1 }), DataGridMessage.SteppedPeek({ by: -1 }))
		expect(s.model.peek).toBe("a1")
		s.send(DataGridMessage.ClosedPeek())
		expect(s.model.peek).toBeNull()
		expect(s.model.focus).toEqual({ item: "a1", key: "arr" })
		s.expectExact(HtmlCommand.Focus).resolve(HtmlCommand.Focus, { found: true })
		// the row's Peek button opens it too; Space on a checkbox still toggles it
		act(s, DataGridMessage.ClickedPeek({ item: "a3" }))
		expect(s.model.peek).toBe("a3")
		act(s, DataGridMessage.ClosedPeek())
		expect(act(s, DataGridMessage.FocusedCell({ item: "a3", key: "won" }), key(" "))).toEqual([["a3", "won", true]])
		expect(s.model.peek).toBeNull()
	})

	it("peeks in a card that follows focus and the pointer, and Space or Escape closes it", () => {
		const s = Story.start(DataGrid, crm())
		act(s, DataGridMessage.FocusedCell({ item: "a1", key: "arr" }), key(" "))
		expect(s.model.peek).toBe("a1")
		// the grid keeps its keys: j moves focus, and the card goes with it
		act(s, key("j"))
		expect(s.model.focus).toEqual({ item: "a2", key: "arr" })
		expect(s.model.peek).toBe("a2")
		act(s, DataGridMessage.HoveredRow({ item: "a3" }))
		expect(s.model.peek).toBe("a3")
		// Space on the row it shows closes it; Escape closes it before it clears the selection
		act(s, DataGridMessage.FocusedCell({ item: "a3", key: "arr" }), key(" "))
		expect(s.model.peek).toBeNull()
		act(s, DataGridMessage.HoveredRow({ item: "a1" }))
		expect(s.model.peek).toBeNull()
		act(s, key("x"), key(" "), key("Escape"))
		expect(s.model.peek).toBeNull()
		expect(s.model.selected).toEqual(["a3"])
		// a sheet doesn't follow: it steps with j and k inside it
		const sheet = Story.start(DataGrid, crm({ peek: "sheet" }))
		act(sheet, DataGridMessage.FocusedCell({ item: "a1", key: "arr" }), key(" "), DataGridMessage.HoveredRow({ item: "a2" }))
		expect(sheet.model.peek).toBe("a1")
	})

	it("posts a refused edit as a toast once, and the old value comes back", () => {
		const s = Story.start(DataGrid, crm())
		act(s, DataGridMessage.FocusedCell({ item: "a1", key: "rating" }), key("3"))
		const request = s.model.pending[0]!.request
		s.props(crm({ outcomes: [{ _tag: "Refused", request, reason: "Ratings lock after a deal closes." }] }))
		expect(s.current.subscriptions().join(" ")).toContain(request)
		// a ToastProvider above the grid
		s.shared(ToastProvider, {} as never)
		s.send(DataGridMessage.RefusedEdits({ requests: [request] }))
		s.sent(
			ToastProvider,
			showToast({
				id: `refused:${request}`,
				title: "Couldn't change Rating",
				description: "CO-1 Northwind Labs: Ratings lock after a deal closes. The old value is back.",
				variant: "danger",
			}),
		)
		expect(s.model.toasted).toEqual([request])
		expect(s.current.subscriptions().some((k) => k.startsWith("refusal-toasts"))).toBe(false)
	})
})

// --- a page that owns the rows and answers edits, as an app does ---

const PageMessage = UiSchema.TaggedEnum({
	RequestedEditTable: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedCellActionTable: { item: Schema.String, key: Schema.String, action: Schema.String },
})

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({ refuse: Schema.Boolean, count: Schema.Number }),
	model: Schema.Struct({
		items: Schema.Array(Item),
		outcomes: Schema.Array(Outcome),
		ran: Schema.Array(Schema.String),
	}),
	message: PageMessage,
}).make({
	init: ($) => ({
		items: Array.from({ length: $.props.count }, (_, i) => item(i + 1, ["todo", "doing", "done"][i % 3]!)),
		outcomes: [],
		ran: [],
	}),
	update: {
		RequestedEditTable: ($, { request, item: id, key: k, value }) =>
			$.props.refuse
				? $.evolve({ outcomes: (o) => [...o, { _tag: "Refused" as const, request, reason: "A budget can't be negative." }] })
				: $.evolve({
						items: (all) => all.map((i) => (i.id === id ? { ...i, values: { ...i.values, [k]: value } } : i)),
					}),
		RequestedCellActionTable: ($, { item: id, key: k, action }) =>
			$.evolve({ ran: (r) => [...r, `${action}:${id}.${k}`] }),
	},
	view: (h, model) =>
		h.div.children(
			DataGrid(h, {
				props: {
					...props({
						records: model.items,
						outcomes: model.outcomes,
						view: { sort: [{ key: "budget", direction: "desc" }] },
					}),
					agentId: "projects",
				},
				onEmit: {
					RequestedEdit: (e) => PageMessage.RequestedEditTable(e),
					RequestedCellAction: (e) => PageMessage.RequestedCellActionTable(e),
					RequestedOpen: () => undefined,
					RequestedAction: () => undefined,
					RequestedCreate: () => undefined,
					RequestedView: () => undefined,
					RequestedReorder: () => undefined,
					RequestedAddColumn: () => undefined,
					RequestedColumnAction: () => undefined,
					Selected: () => undefined,
				},
			}),
			h.output.children(`ran=${model.ran.join("|")}`),
		),
})

const run = <A, E>(effect: Effect.Effect<A, E, TestHost.TestHost | Scope.Scope>) =>
	Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

const setup = (refuse: boolean) =>
	Effect.gen(function* () {
		const registry = Agent.makeRegistry()
		const tools = makeTools({
			registry,
			allow: { actions: ["DataGrid.*"] },
			policy: { decide: (step) => Effect.succeed(step.consequential ? "refuse" : "allow") },
		})
		const tool = (name: string) => (input: { readonly [key: string]: Agent.Json }) =>
			Effect.promise(() =>
				tools.find((t) => t.name === name)!.execute(input, new AbortController().signal),
			) as Effect.Effect<any>
		const root = yield* TestHost.mount(Page, { refuse, count: 4 }).pipe(
			Effect.provide(Layer.succeed(Agent.AgentRegistry, registry)),
		)
		yield* TestHost.settle
		return { root, tool }
	})

describe("Table's agent contract", () => {
	it("snapshots the columns and rows in the shown order", () =>
		run(
			Effect.gen(function* () {
				const { tool } = yield* setup(false)
				const snapshot = yield* tool("page_snapshot")({})
				const table = snapshot.components[0]
				expect(table.id).toBe("projects")
				expect(table.state.records).toBe(4)
				expect(table.state.columns[2]).toEqual({
					key: "days",
					label: "Days",
					kind: "number",
					readOnly: "Computed from Due",
				})
				expect(table.state.sort).toEqual([{ key: "budget", direction: "desc" }])
				expect(table.state.shown[0]).toEqual({
					id: "p4",
					title: "Project 4",
					values: { status: "Todo", budget: "400", days: "4", summary: "", shipped: "No" },
				})
			}),
		))

	it("edits a cell and waits for the value; a refusal puts the old one back", () =>
		run(
			Effect.gen(function* () {
				const ok = yield* setup(false)
				const done = yield* ok.tool("page_act")({
					steps: [{ id: "projects", action: "CommittedEdit", input: { item: "p1", key: "budget", value: 9000 } }],
				})
				expect(done.results[0].after.shown[0]).toMatchObject({ id: "p1", values: { budget: "9,000" } })
				const no = yield* setup(true)
				const refused = yield* no.tool("page_act")({
					steps: [{ id: "projects", action: "CommittedEdit", input: { item: "p1", key: "budget", value: -5 } }],
				})
				expect(refused.results[0].after.refused).toEqual([
					{ item: "p1", key: "budget", message: "A budget can't be negative." },
				])
				const locked = yield* no.tool("page_act")({
					steps: [{ id: "projects", action: "CommittedEdit", input: { item: "p1", key: "days", value: 2 } }],
				})
				expect(locked.results[0].error).toBe("Computed from Due")
			}),
		))

	it("presses a cell's button, and a destructive action waits for a person", () =>
		run(
			Effect.gen(function* () {
				const { tool, root } = yield* setup(false)
				yield* tool("page_act")({
					steps: [
						{ id: "projects", action: "ClickedCellAction", input: { item: "p2", key: "summary", action: "run" } },
					],
				})
				yield* TestHost.settle
				expect(root.text()).toContain("ran=run:p2.summary")
				const missing = yield* tool("page_act")({
					steps: [
						{ id: "projects", action: "ClickedCellAction", input: { item: "p1", key: "summary", action: "run" } },
					],
				})
				expect(missing.results[0].error).toContain("no run button")
				const refused = yield* tool("page_act")({
					steps: [
						{ id: "projects", action: "RequestedSelection", input: { items: ["p1"] } },
						{
							id: "projects",
							action: "ClickedAction",
							input: { action: "trash" },
							target: { selected: ["p1"] },
						},
					],
				})
				expect(refused.results[1].error).toContain("needs a person to confirm")
			}),
		))
})

describe("Table on the server", () => {
	it("renders a grid with a header, the first rows of a long table, and one Tab stop", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Page, { refuse: false, count: 2000 }))
		expect(html).toContain('role="grid"')
		expect(html).toContain('aria-label="Projects"')
		expect(html).toContain('aria-rowcount="2001"')
		expect(html).toContain('aria-sort="descending"')
		expect(html).toContain("Project 2000<")
		expect(html).not.toContain("Project 1<")
		expect(html.match(/tabindex="0"/gu)?.length ?? 0).toBeLessThanOrEqual(2)
		expect(html).toContain('aria-readonly="true"')
	})

	it("renders a grouped table as a treegrid with group rows", async () => {
		const html = await ssr(DataGrid, props({ view: { groupBy: "status" } }))
		expect(html).toContain('role="treegrid"')
		expect(html).toMatch(/aria-level="1"[^>]*aria-expanded="true"|aria-expanded="true"[^>]*aria-level="1"/u)
		expect(html).toContain('aria-label="Status: Todo, 2 rows"')
		expect(html).toContain('aria-level="2"')
	})

	it("shows the view's fields in its order, without hidden ones, and only the rows its filter keeps", async () => {
		const html = await ssr(
			DataGrid,
			props({
				view: {
					hidden: ["summary"],
					order: ["shipped", "status"],
					filter: { match: "all", conditions: [{ key: "status", op: "is", value: ["todo"] }] },
				},
			}),
		)
		const headers = [...html.matchAll(/role="columnheader"[^>]*>(?:<[^>]*>)*?<span[^>]*aria-hidden="true"[^>]*>[^<]*<\/span><span[^>]*>([^<]+)</gu)].map(
			(m) => m[1],
		)
		expect(headers).toEqual(["Project", "Shipped", "Status", "Budget", "Days"])
		expect(html).toContain("Project 1<")
		expect(html).not.toContain("Project 2<")
		expect(html).toContain("2 filtered out")
	})

	it("shows every kind: stars, a currency right-aligned, links, file chips and #ERROR", async () => {
		const html = await ssr(
			DataGrid,
			crm({ fields: crmFields.map((f) => (f.key === "deals" ? { ...f, error: "Unknown field Deal" } : f)) }),
		)
		expect(html).toContain('aria-label="2 of 5"')
		expect(html).toContain("$120,000")
		expect(html).toContain('href="mailto:ops@example.com"')
		expect(html).toContain(">msa.pdf<")
		expect(html).toContain("Mina Park")
		expect(html.match(/#ERROR/gu)?.length).toBe(4)
		expect(html).toContain('title="Division by zero"')
		expect(html).toContain('aria-label="Peek at Northwind Labs"')
	})
})

describe("Table ranges, fill, undo and columns", () => {
	type S = ReturnType<typeof Story.start<typeof DataGrid>>
	const focusDone = (s: S) => s.resolve(HtmlCommand.Focus, { found: true })
	const ack = (s: S) => {
		for (const event of [...s.current.emitted]) s.emitted(event)
	}

	it("stretches a range with Shift+Arrow and fills it from one pasted value", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.FocusedCell({ item: "p1", key: "budget" }))
		s.send(key("ArrowDown", { shift: true }))
		focusDone(s)
		s.send(key("ArrowDown", { shift: true }))
		focusDone(s)
		expect(s.model.range).toEqual({ item: "p1", key: "budget" })
		expect(s.model.focus).toEqual({ item: "p3", key: "budget" })
		s.send(DataGridMessage.PastedText({ text: "450\n" }))
		expect(s.model.pending.map((e) => [e.item, e.key, e.value])).toEqual([
			["p1", "budget", 450],
			["p2", "budget", 450],
			["p3", "budget", 450],
		])
		ack(s)
		// a plain arrow drops the range
		s.send(key("ArrowUp"))
		focusDone(s)
		expect(s.model.range).toBeNull()
	})

	it("stretches a range by Shift+click and by dragging across cells, and clears it with Delete", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.PressedCell({ item: "p1", key: "status" }))
		s.send(DataGridMessage.FocusedCell({ item: "p1", key: "status" }))
		s.send(DataGridMessage.EnteredCell({ item: "p2", key: "budget" }))
		s.send(DataGridMessage.ReleasedPointer())
		focusDone(s)
		expect(s.model.range).toEqual({ item: "p1", key: "status" })
		expect(s.model.focus).toEqual({ item: "p2", key: "budget" })
		s.send(key("Delete"))
		// the read-only and empty cells are skipped
		expect(s.model.pending.map((e) => [e.item, e.key, e.value])).toEqual([
			["p1", "status", null],
			["p1", "budget", null],
			["p2", "status", null],
			["p2", "budget", null],
		])
		const t = Story.start(DataGrid, props())
		t.send(DataGridMessage.FocusedCell({ item: "p1", key: "budget" }))
		t.send(DataGridMessage.PressedCell({ item: "p4", key: "budget", shift: true }))
		t.send(DataGridMessage.FocusedCell({ item: "p4", key: "budget" }))
		t.send(DataGridMessage.ClickedCell({ item: "p4", key: "budget", shift: true }))
		expect(t.model.editing).toBeNull()
		expect(t.model.range).toEqual({ item: "p1", key: "budget" })
		t.send(key("Escape"))
		expect(t.model.range).toBeNull()
	})

	it("fills down with Mod+D: the range's top row, or the row above", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.FocusedCell({ item: "p2", key: "status" }))
		s.send(key("d", { mod: true }))
		expect(s.model.pending.map((e) => [e.item, e.key, e.value])).toEqual([["p2", "status", "todo"]])
		const t = Story.start(DataGrid, props())
		t.send(DataGridMessage.FocusedCell({ item: "p2", key: "budget" }))
		t.send(key("ArrowDown", { shift: true }))
		focusDone(t)
		t.send(key("ArrowDown", { shift: true }))
		focusDone(t)
		t.send(key("d", { mod: true }))
		expect(t.model.pending.map((e) => [e.item, e.key, e.value])).toEqual([
			["p3", "budget", 200],
			["p4", "budget", 200],
		])
	})

	it("edits every row of a range in one column, or every selected row, from one editor", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.FocusedCell({ item: "p1", key: "status" }))
		s.send(key("ArrowDown", { shift: true }))
		focusDone(s)
		s.send(key("Enter"))
		expect(s.model.targets).toEqual(["p1"])
		s.send(DataGridMessage.PickedEditorOption({ value: "done" }))
		expect(s.model.pending.map((e) => [e.item, e.value])).toEqual([
			["p2", "done"],
			["p1", "done"],
		])
		const t = Story.start(DataGrid, props())
		t.send(DataGridMessage.ClickedSelect({ item: "p1", shift: false }))
		ack(t)
		t.send(DataGridMessage.ClickedSelect({ item: "p3", shift: false }))
		ack(t)
		t.send(DataGridMessage.FocusedCell({ item: "p3", key: "budget" }))
		t.send(key("7"))
		focusDone(t)
		expect(t.model.targets).toEqual(["p1"])
		t.send(DataGridMessage.SubmittedDraft())
		expect(t.model.pending.map((e) => [e.item, e.value])).toEqual([
			["p3", 7],
			["p1", 7],
		])
	})

	it("undoes the last batch with Mod+Z and redoes it with Mod+Shift+Z", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.FocusedCell({ item: "p1", key: "status" }))
		s.send(DataGridMessage.PastedText({ text: "Done\t700" }))
		expect(s.model.history).toHaveLength(1)
		const settled = (records: ReadonlyArray<Item>) =>
			records.map((r) => (r.id === "p1" ? { ...r, values: { ...r.values, status: "done", budget: 700 } } : r))
		ack(s)
		const accepted = s.model.pending.map((e) => ({ _tag: "Accepted" as const, request: e.request }))
		s.props(props({ records: settled(items), outcomes: accepted }))
		s.send(key("z", { mod: true }))
		ack(s)
		focusDone(s)
		expect(s.model.pending.slice(-2).map((e) => [e.key, e.value])).toEqual([
			["status", "todo"],
			["budget", 100],
		])
		expect(s.model.history).toHaveLength(0)
		expect(s.model.future).toHaveLength(1)
		s.send(DataGridMessage.ClickedRedo())
		ack(s)
		focusDone(s)
		expect(s.model.pending.slice(-2).map((e) => [e.key, e.value])).toEqual([
			["status", "done"],
			["budget", 700],
		])
		expect(s.model.future).toHaveLength(0)
		expect(s.model.history).toHaveLength(1)
	})

	it("freezes columns from the column menu and moves columns by drag or Alt+Shift+Arrow", () => {
		const s = Story.start(DataGrid, props({ freezable: true, movable: true }))
		s.send(DataGridMessage.ClickedFreezeColumn({ key: "budget" }))
		s.emitted(DataGridEvents.RequestedView({ view: viewOf({ frozen: 2 }) }))
		const frozen = Story.start(DataGrid, props({ freezable: true, view: { frozen: 2 } }))
		frozen.send(DataGridMessage.ClickedFreezeColumn({ key: "budget" }))
		frozen.emitted(DataGridEvents.RequestedView({ view: viewOf({ frozen: 0 }) }))
		s.send(DataGridMessage.StartedColumnDrag({ key: "summary" }))
		s.send(DataGridMessage.DroppedColumn({ key: "summary", on: "status", after: false }))
		s.emitted(DataGridEvents.RequestedView({ view: viewOf({ order: ["summary", "status", "budget", "days", "shipped"] }) }))
		expect(s.model.dragging).toBeNull()
		s.send(DataGridMessage.FocusedCell({ item: ":header", key: "status" }))
		s.send(key("ArrowRight", { alt: true, shift: true }))
		s.emitted(DataGridEvents.RequestedView({ view: viewOf({ order: ["budget", "status", "days", "summary", "shipped"] }) }))
		const fixed = Story.start(DataGrid, props())
		fixed.send(DataGridMessage.DroppedColumn({ key: "summary", on: "status", after: false }))
		expect(fixed.current.emitted).toEqual([])
	})

	it("Enter saves and moves down; a value the field can't take keeps the editor open and says why", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.FocusedCell({ item: "p1", key: "budget" }))
		s.send(key("4"))
		focusDone(s)
		s.send(DataGridMessage.UpdatedDraft({ text: "lots" })).send(DataGridMessage.SubmittedDraft())
		expect(s.model.editing).toEqual({ item: "p1", key: "budget", seen: 100, byKey: true })
		expect(s.model.said).toBe("Budget takes a number.")
		s.send(DataGridMessage.UpdatedDraft({ text: "450" })).send(DataGridMessage.SubmittedDraft())
		ack(s)
		focusDone(s)
		expect(s.model.editing).toBeNull()
		expect(s.model.focus).toEqual({ item: "p2", key: "budget" })
		expect(s.model.said).toBe("")
	})

	it("a second click edits a picker but not a number; the row number focuses the row's first cell", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.FocusedCell({ item: "p1", key: "budget" }))
		s.send(DataGridMessage.PressedCell({ item: "p1", key: "budget" }))
		s.send(DataGridMessage.ClickedCell({ item: "p1", key: "budget" }))
		expect(s.model.editing).toBeNull()
		s.send(DataGridMessage.ClickedRowNumber({ item: "p3" }))
		focusDone(s)
		expect(s.model.focus).toEqual({ item: "p3", key: "title" })
	})

	it("Mod+Z in an editor with nothing typed undoes the grid's last change", () => {
		const s = Story.start(DataGrid, props())
		s.send(DataGridMessage.FocusedCell({ item: "p1", key: "status" }))
		s.send(DataGridMessage.PastedText({ text: "Done" }))
		ack(s)
		s.send(DataGridMessage.FocusedCell({ item: "p2", key: "budget" }))
		s.send(key("F2"))
		focusDone(s)
		s.send(DataGridMessage.PressedEditorUndo())
		ack(s)
		focusDone(s)
		expect(s.model.editing).toBeNull()
		expect(s.model.pending.at(-1)).toMatchObject({ item: "p1", key: "status", value: "todo" })
	})

	it("draws comfortable rows taller than compact ones", async () => {
		const compact = await ssr(DataGrid, props())
		const comfortable = await ssr(DataGrid, props({ density: "comfortable" }))
		expect(comfortable).not.toBe(compact)
		expect(await ssr(DataGrid, props({ density: "comfortable", rowHeight: 32 }))).toBe(compact)
	})
})

describe("DataGrid's calculations", () => {
	it("saves a column's calculation in the view, takes it off with None, and refuses one that doesn't fit", () => {
		const s = Story.start(DataGrid, props({ calculate: true }))
		s.send(DataGridMessage.ToggledCalcMenu({ key: "budget", open: true }))
		expect(s.model.calcMenu).toBe("budget")
		s.send(DataGridMessage.PickedCalculation({ key: "budget", calculation: "sum" }))
		s.emitted(DataGridEvents.RequestedView({ view: { ...viewOf(undefined), calculations: { budget: "sum" } } }))
		expect(s.model.calcMenu).toBeNull()
		s.send(DataGridMessage.PickedCalculation({ key: "status", calculation: "sum" }))
		expect(s.current.emitted).toEqual([])
		const summed = props({ calculate: true, view: { calculations: { budget: "sum", status: "count_values" } } })
		const t = Story.start(DataGrid, summed)
		t.send(DataGridMessage.PickedCalculation({ key: "budget", calculation: null }))
		t.emitted(DataGridEvents.RequestedView({ view: { ...viewOf(undefined), calculations: { status: "count_values" } } }))
	})

	it("adds up each kind of field", () => {
		const budget = properties[1]!
		const shipped = properties[4]!
		const status = properties[0]!
		expect(calculationsFor(budget)).toContain("median")
		expect(calculationsFor(shipped)).toEqual(["count_all", "checked", "unchecked", "percent_checked"])
		expect(calculate("sum", budget, items, "en-US")).toBe("1,000")
		expect(calculate("median", budget, items, "en-US")).toBe("250")
		expect(calculate("range", budget, items, "en-US")).toBe("300")
		expect(calculate("count_unique", status, items, "en-US")).toBe("3")
		expect(calculate("percent_checked", shipped, items, "en-US")).toBe("0%")
		expect(calculate("count_empty", properties[3]!, items, "en-US")).toBe("4")
		expect(calculate("sum", budget, [], "en-US")).toBeNull()
		const due = { key: "due", label: "Due", kind: "date" as const }
		const dated = [{ id: "a", title: "A", values: { due: "2026-12-09" } }, { id: "b", title: "B", values: { due: "2026-12-04" } }]
		expect(calculate("earliest", due, dated, "en-US")).toBe(calculate("latest", due, [dated[1]!], "en-US"))
		expect(calculate("date_range", due, dated, "en-US")).toContain("–")
	})
})
