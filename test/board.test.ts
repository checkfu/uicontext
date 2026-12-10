import { UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlServer } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import * as Agent from "../src/agent/Agent.ts"
import { makeTools } from "../src/agent/AgentPage.ts"
import { Board, BoardEvents, BoardMessage, type BoardProps, boardColumns, sortedDrop } from "../src/Board.ts"
import { Item, Outcome, type Property, Value } from "../src/Property.ts"

// K-BOARD: moves as requests (by key and by drop), refusals that send a card back, its agent
// contract on TestHost, and its server-rendered HTML.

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
	{ key: "estimate", label: "Estimate", kind: "number" },
]

const item = (n: number, status: string, extra: Partial<Item> = {}): Item => ({
	id: `i${n}`,
	title: `Task ${n}`,
	prefix: `T-${n}`,
	values: { status, estimate: n },
	...extra,
})

const items = [
	item(1, "todo"),
	item(2, "todo"),
	item(3, "doing"),
	item(4, "done"),
	item(5, "todo", { locked: "This is a duplicate" }),
]

const props = (extra: Partial<BoardProps> = {}): BoardProps => ({
	label: "Tasks",
	records: items,
	fields: properties,
	view: { groupBy: "status" },
	reorderable: true,
	actions: [{ id: "trash", label: "Trash", tone: "danger", consequential: true }],
	...extra,
})

const key = (k: string, extra: Partial<{ shift: boolean; alt: boolean; mod: boolean }> = {}) =>
	BoardMessage.PressedKey({ key: k, shift: false, alt: false, mod: false, ...extra })

describe("Board logic", () => {
	it("keeps selected records in a hidden column and drops removed records", () => {
		const s = Story.start(Board, props({ hiddenColumns: ["done"] }))
		s.send(BoardMessage.RequestedSelection({ items: ["i4", "i2"] })).emitted(BoardEvents.Selected({ items: ["i4", "i2"] }))
		s.props(props({ hiddenColumns: ["done"], records: items.filter((item) => item.id !== "i2") }))
		s.send(BoardMessage.ClickedAction({ action: "trash" })).emitted(BoardEvents.RequestedAction({ action: "trash", items: ["i4"] }))
	})

	it("moves a card to the next column with Mod+Arrow, at once, and asks the app", () => {
		const s = Story.start(Board, props())
		s.send(BoardMessage.FocusedCard({ item: "i1" }))
		s.send(key("ArrowRight", { mod: true }))
		const request = s.model.pending[0]!.request
		s.emitted(BoardEvents.RequestedEdit({ request, item: "i1", key: "status", value: "doing" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		expect(boardColumns(s.model, props())).toEqual([
			{ value: "todo", items: ["i2", "i5"] },
			{ value: "doing", items: ["i1", "i3"] },
			{ value: "done", items: ["i4"] },
		])
		expect(s.model.focus).toBe("i1")
	})

	it("follows a card the keyboard moved while its move is out, past the list's own focus moves", () => {
		const s = Story.start(Board, props())
		s.send(BoardMessage.FocusedCard({ item: "i1" }))
		s.send(key("ArrowRight", { mod: true }))
		s.emitted(
			BoardEvents.RequestedEdit({ request: s.model.pending[0]!.request, item: "i1", key: "status", value: "doing" }),
		)
		s.resolve(HtmlCommand.Focus, { found: true })
		expect(s.model.following).toBe("i1")
		// the old column hands focus to its next card when i1 leaves it: following holds
		s.send(BoardMessage.FocusedCard({ item: "i2" }))
		expect(s.model.following).toBe("i1")
		// the move's own focus on i1, while the app hasn't answered, keeps following too
		s.send(BoardMessage.FocusedCard({ item: "i1" }))
		expect(s.model.following).toBe("i1")
		expect(s.model.focus).toBe("i1")
	})

	it("stops following when the person moves on", () => {
		const s = Story.start(Board, props())
		s.send(BoardMessage.FocusedCard({ item: "i1" }))
		s.send(key("ArrowRight", { mod: true }))
		s.emitted(
			BoardEvents.RequestedEdit({ request: s.model.pending[0]!.request, item: "i1", key: "status", value: "doing" }),
		)
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(key("ArrowDown"))
		expect(s.model.following).toBeNull()
	})

	it("reconciles a refusal when a capped outcomes array stays the same length", () => {
		const s = Story.start(Board, props())
		s.send(BoardMessage.FocusedCard({ item: "i1" }))
		s.send(key("ArrowRight", { mod: true }))
		const request = s.model.pending[0]!.request
		s.emitted(BoardEvents.RequestedEdit({ request, item: "i1", key: "status", value: "doing" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		expect(boardColumns(s.model, props({ outcomes: [{ _tag: "Accepted" as const, request: "previous" }] }))[1]?.items).toContain("i1")
		expect(boardColumns(s.model, props({ outcomes: [{ _tag: "Refused" as const, request, reason: "Denied" }] }))[0]?.items).toContain("i1")
	})

	it("sends a refused card back to its column", () => {
		const s = Story.start(Board, props())
		s.send(BoardMessage.MovedCard({ item: "i3", to: "done" }))
		const request = s.model.pending[0]!.request
		const refused = props({ outcomes: [{ _tag: "Refused" as const, request, reason: "Done needs a review first." }] })
		expect(boardColumns(s.model, refused).find((c) => c.value === "doing")!.items).toEqual(["i3"])
		expect(boardColumns(s.model, props()).find((c) => c.value === "done")!.items).toEqual(["i3", "i4"])
	})

	it("drops between cards: the column's value and the place, as two requests", () => {
		const s = Story.start(Board, props())
		s.send(BoardMessage.StartedDrag({ item: "i3" }))
		s.send(BoardMessage.DroppedCard({ item: "i3", group: "todo", on: "i2", below: false }))
		const request = s.model.pending[0]!.request
		s.emitted(
			BoardEvents.RequestedEdit({ request, item: "i3", key: "status", value: "todo" }),
			BoardEvents.RequestedReorder({ item: "i3", before: "i2" }),
		)
		expect(boardColumns(s.model, props())[0]!.items).toEqual(["i1", "i3", "i2", "i5"])
		expect(s.model.dragging).toBeNull()
	})

	it("drops among cards sorted by priority: the card takes its neighbours' priority and sits there at once", () => {
		const priority: Property = { key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High" }, { value: "low", label: "Low" }] }
		const sorted = props({
			fields: [...properties, priority],
			records: [item(1, "todo", { values: { status: "todo", priority: "high" } }), item(2, "todo", { values: { status: "todo", priority: "low" } }), item(3, "doing", { values: { status: "doing", priority: "low" } })],
			view: { groupBy: "status", sort: [{ key: "priority", direction: "asc" }] },
		})
		const s = Story.start(Board, sorted)
		s.send(BoardMessage.DroppedCard({ item: "i3", group: "todo", on: "i1", below: false }))
		const [status, sort] = s.model.pending
		s.emitted(
			BoardEvents.RequestedEdit({ request: status!.request, item: "i3", key: "status", value: "todo" }),
			BoardEvents.RequestedEdit({ request: sort!.request, item: "i3", key: "priority", value: "high" }),
			BoardEvents.RequestedReorder({ item: "i3", before: "i1" }),
		)
		expect(boardColumns(s.model, sorted)[0]!.items).toEqual(["i3", "i1", "i2"])
	})

	describe("sorted by a field", () => {
		const priority: Property = { key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High" }, { value: "low", label: "Low" }] }
		const sorted = (extra: Partial<BoardProps> = {}) =>
			props({
				fields: [...properties, priority],
				records: [item(1, "todo", { values: { status: "todo", priority: "high" } }), item(2, "todo", { values: { status: "todo", priority: "low" } }), item(3, "doing", { values: { status: "doing", priority: "low" } })],
				view: { groupBy: "status", sort: [{ key: "priority", direction: "asc" }] },
				...extra,
			})

		it("takes a card from another column in its own order: only the column changes", () => {
			const s = Story.start(Board, sorted())
			s.send(BoardMessage.StartedDrag({ item: "i3" }))
			s.send(BoardMessage.DraggedOverSortedColumn({ group: "todo" }))
			expect(s.model.sortedOver).toBe("todo")
			s.send(BoardMessage.DroppedCardInOrder({ item: "i3", group: "todo" }))
			s.emitted(BoardEvents.RequestedEdit({ request: s.model.pending[0]!.request, item: "i3", key: "status", value: "todo" }))
			expect(s.model.pending).toHaveLength(1)
			expect(s.model.sortedOver).toBeNull()
			// low priority: it sorts below the high one
			expect(boardColumns(s.model, sorted())[0]!.items).toEqual(["i1", "i2", "i3"])
		})

		it("forgets the hint when the drag is put back", () => {
			const s = Story.start(Board, sorted())
			s.send(BoardMessage.StartedDrag({ item: "i3" }))
			s.send(BoardMessage.DraggedOverSortedColumn({ group: "todo" }))
			s.send(BoardMessage.EndedDrag())
			expect(s.model.sortedOver).toBeNull()
			// a late word from the mount, with nothing dragged, changes nothing
			s.send(BoardMessage.DraggedOverSortedColumn({ group: "done" }))
			expect(s.model.sortedOver).toBeNull()
		})

		it("lets a placed card be put among others only when the sort field can be rewritten", () => {
			expect(sortedDrop(sorted())).toMatchObject({ field: { key: "priority" }, placeable: true })
			expect(sortedDrop(sorted({ reorderable: false }))?.placeable).toBe(false)
			expect(sortedDrop(sorted({ fields: [...properties, { ...priority, readOnly: "Set by the team" }] }))?.placeable).toBe(false)
			expect(sortedDrop(sorted({ view: { groupBy: "status", sort: [{ key: "estimate", direction: "asc" }] } }))).toMatchObject({ field: { key: "estimate" }, placeable: false })
			expect(sortedDrop(sorted({ view: { groupBy: "status", sort: [] } }))).toBeUndefined()
			expect(sortedDrop(sorted({ view: { groupBy: "status", sort: [{ key: "status", direction: "asc" }] } }))).toBeUndefined()
		})

		it("marks its columns as sorting what comes in, placeable while mod is held", async () => {
			const placeable = (await Effect.runPromise(HtmlServer.renderToHtml(Board, sorted()))).html
			expect(placeable).toContain('data-drag-sorted="hold"')
			expect(placeable).not.toContain("data-drag-unordered")
			const fixed = (await Effect.runPromise(HtmlServer.renderToHtml(Board, sorted({ view: { groupBy: "status", sort: [{ key: "estimate", direction: "asc" }] } })))).html
			expect(fixed).toMatch(/data-drag-sorted[ >]/u)
			expect(fixed).toContain("data-drag-unordered")
			const manual = (await Effect.runPromise(HtmlServer.renderToHtml(Board, props()))).html
			expect(manual).not.toContain("data-drag-sorted")
		})
	})

	it("reorders within a column with Alt+Arrow", () => {
		const s = Story.start(Board, props())
		s.send(BoardMessage.FocusedCard({ item: "i1" }))
		s.send(key("ArrowDown", { alt: true }))
		s.emitted(BoardEvents.RequestedReorder({ item: "i1", before: "i5" }))
		s.resolve(HtmlCommand.Focus, { found: true })
	})

	it("won't move a locked card or any card on a read-only board", () => {
		const s = Story.start(Board, props())
		s.send(BoardMessage.MovedCard({ item: "i5", to: "done" }))
		expect(s.model.pending).toEqual([])
		const r = Story.start(Board, props({ readOnly: "You can view this board." }))
		r.send(BoardMessage.MovedCard({ item: "i1", to: "done" }))
		expect(r.model.pending).toEqual([])
		expect(r.current.emitted).toEqual([])
	})

	it("moves focus between cards and columns, and opens with Enter", () => {
		const s = Story.start(Board, props())
		s.send(BoardMessage.FocusedCard({ item: "i2" }))
		s.send(key("ArrowRight"))
		expect(s.model.focus).toBe("i3")
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(key("ArrowRight"))
		expect(s.model.focus).toBe("i4")
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(key("Enter"))
		s.emitted(BoardEvents.RequestedOpen({ item: "i4" }))
		s.send(key("x"))
		s.emitted(BoardEvents.Selected({ items: ["i4"] }))
	})

	it("shows the empty column only when the property names its empty value", () => {
		const s = Story.start(Board, props())
		expect(boardColumns(s.model, props()).map((c) => c.value)).toEqual(["todo", "doing", "done"])
		const named = props({ fields: [{ ...properties[0]!, empty: "No status" }, properties[1]!] })
		expect(boardColumns(s.model, named).map((c) => c.value)).toEqual(["todo", "doing", "done", ""])
	})
})

describe("Board triage keys", () => {
	const triage = (extra: Partial<BoardProps> = {}) =>
		props({ shortcuts: [{ key: "s", field: "status" }, { key: "e", field: "estimate" }], ...extra })

	it("moves within a column with j and k, like the arrows", () => {
		const s = Story.start(Board, triage())
		s.send(BoardMessage.FocusedCard({ item: "i1" }))
		s.send(key("j"))
		expect(s.model.focus).toBe("i2")
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(key("j"))
		expect(s.model.focus).toBe("i5")
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(key("k"))
		expect(s.model.focus).toBe("i2")
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(key("j")).resolve(HtmlCommand.Focus, { found: true })
		// the end of the column is the end: j doesn't wrap
		s.send(key("j"))
		expect(s.model.focus).toBe("i5")
	})

	it("selects with x, and Shift+j extends the selection", () => {
		const s = Story.start(Board, triage())
		s.send(BoardMessage.FocusedCard({ item: "i1" }))
		s.send(key("x")).emitted(BoardEvents.Selected({ items: ["i1"] }))
		s.send(key("j", { shift: true })).emitted(BoardEvents.Selected({ items: ["i1", "i2"] }))
		expect(s.model.focus).toBe("i2")
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(key("x")).emitted(BoardEvents.Selected({ items: ["i1"] }))
		s.send(key("Escape")).emitted(BoardEvents.Selected({ items: [] }))
	})

	it("opens a field's picker with its shortcut, and a pick applies to every selected card", () => {
		const s = Story.start(Board, triage())
		s.send(BoardMessage.FocusedCard({ item: "i1" }))
		s.send(key("x")).emitted(BoardEvents.Selected({ items: ["i1"] }))
		s.send(key("j", { shift: true })).emitted(BoardEvents.Selected({ items: ["i1", "i2"] }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(key("s"))
		expect(s.model.picking).toEqual({ item: "i2", key: "status" })
		s.send(BoardMessage.PickedShortcutMenuChoice({ value: "done" }))
		const [a, b] = s.model.pending
		s.emitted(
			BoardEvents.RequestedEdit({ request: a!.request, item: "i1", key: "status", value: "done" }),
			BoardEvents.RequestedEdit({ request: b!.request, item: "i2", key: "status", value: "done" }),
		)
		expect(a!.request).not.toBe(b!.request)
		expect(s.model.picking).toBeNull()
		s.resolve(HtmlCommand.Focus, { found: true })
		// both cards sit in Done at once
		expect(boardColumns(s.model, triage()).find((c) => c.value === "done")!.items).toEqual(["i1", "i2", "i4"])
	})

	it("applies a shortcut to the focused card alone when it isn't selected, and skips locked cards", () => {
		const s = Story.start(Board, triage())
		s.send(BoardMessage.RequestedSelection({ items: ["i2", "i5"] })).emitted(BoardEvents.Selected({ items: ["i2", "i5"] }))
		s.send(BoardMessage.FocusedCard({ item: "i3" }))
		s.send(key("s"))
		s.send(BoardMessage.PickedShortcutMenuChoice({ value: "todo" }))
		s.emitted(BoardEvents.RequestedEdit({ request: s.model.pending[0]!.request, item: "i3", key: "status", value: "todo" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(BoardMessage.FocusedCard({ item: "i2" }))
		s.send(key("s"))
		s.send(BoardMessage.PickedShortcutMenuChoice({ value: "doing" }))
		// i5 is locked: only i2 is asked for
		s.emitted(
			BoardEvents.RequestedEdit({ request: s.model.pending.at(-1)!.request, item: "i2", key: "status", value: "doing" }),
		)
		expect(s.model.pending).toHaveLength(2)
		s.resolve(HtmlCommand.Focus, { found: true })
	})

	it("ignores a shortcut for a field typed in (a number) and closes the picker on its close request", () => {
		const s = Story.start(Board, triage())
		s.send(BoardMessage.FocusedCard({ item: "i1" }))
		s.send(key("e"))
		expect(s.model.picking).toBeNull()
		s.send(key("s"))
		expect(s.model.picking).not.toBeNull()
		s.send(BoardMessage.RequestedCloseShortcutMenu())
		expect(s.model.picking).toBeNull()
		s.resolve(HtmlCommand.Focus, { found: true })
	})

	it("peeks with Space, steps inside, and gives focus back to the card it ends on", () => {
		const s = Story.start(Board, triage())
		s.send(BoardMessage.FocusedCard({ item: "i1" }))
		s.send(key(" "))
		expect(s.model.peek).toBe("i1")
		expect(s.model.selected).toEqual([])
		s.send(BoardMessage.SteppedPeek({ by: 1 }))
		expect(s.model.peek).toBe("i2")
		expect(s.model.focus).toBe("i2")
		s.send(BoardMessage.OpenedPeekRecord()).emitted(BoardEvents.RequestedOpen({ item: "i2" }))
		s.send(BoardMessage.ClosedPeek())
		expect(s.model.peek).toBeNull()
		expect(s.model.focus).toBe("i2")
		s.resolve(HtmlCommand.Focus, { found: true })
		// the hover action peeks without opening
		s.send(BoardMessage.ClickedPeek({ item: "i4" }))
		expect(s.model.peek).toBe("i4")
	})

	it("shows only what the view's filter lets through, in the view's order", () => {
		const view = {
			groupBy: "status",
			filter: { conditions: [{ key: "estimate", op: "gt" as const, value: 1 }], match: "all" as const },
			sort: [{ key: "estimate", direction: "desc" as const }],
		}
		const s = Story.start(Board, triage({ view }))
		expect(boardColumns(s.model, triage({ view }))).toEqual([
			{ value: "todo", items: ["i5", "i2"] },
			{ value: "doing", items: ["i3"] },
			{ value: "done", items: ["i4"] },
		])
	})

	it("remembers the refusals it has posted as toasts", () => {
		const s = Story.start(Board, triage())
		s.send(BoardMessage.MovedCard({ item: "i3", to: "done" }))
		const request = s.model.pending[0]!.request
		s.emitted(BoardEvents.RequestedEdit({ request, item: "i3", key: "status", value: "done" }))
		s.props(triage({ outcomes: [{ _tag: "Refused", request, reason: "Done needs a review first." }] }))
		s.send(BoardMessage.RefusedEdits({ requests: [request] }))
		expect(s.model.toasted).toEqual([request])
	})
})

// --- a page that owns the cards and answers moves ---

const PageMessage = UiSchema.TaggedEnum({
	RequestedEditBoard: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
})

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({ refuse: Schema.Boolean, count: Schema.Number }),
	model: Schema.Struct({ items: Schema.Array(Item), outcomes: Schema.Array(Outcome) }),
	message: PageMessage,
}).make({
	init: ($) => ({
		items: Array.from({ length: $.props.count }, (_, i) => item(i + 1, ["todo", "doing", "done"][i % 3]!)),
		outcomes: [],
	}),
	update: {
		RequestedEditBoard: ($, { request, item: id, key: k, value }) =>
			$.props.refuse
				? $.evolve({ outcomes: (o) => [...o, { _tag: "Refused" as const, request, reason: "That status isn't in this team's workflow." }] })
				: $.evolve({
						items: (all) => all.map((i) => (i.id === id ? { ...i, values: { ...i.values, [k]: value } } : i)),
					}),
	},
	view: (h, model) =>
		Board(h, {
			props: { ...props({ records: model.items, outcomes: model.outcomes }), agentId: "tasks" },
			onEmit: {
				RequestedNewChoice: () => undefined,
				RequestedColumnVisibility: () => undefined,
				RequestedEdit: (e) => PageMessage.RequestedEditBoard(e),
				RequestedReorder: () => undefined,
				RequestedOpen: () => undefined,
				RequestedAction: () => undefined,
				RequestedCreate: () => undefined,
				RequestedView: () => undefined,
				Selected: () => undefined,
			},
		}),
})

const run = <A, E>(effect: Effect.Effect<A, E, TestHost.TestHost | Scope.Scope>) =>
	Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

const setup = (refuse: boolean) =>
	Effect.gen(function* () {
		const registry = Agent.makeRegistry()
		const tools = makeTools({
			registry,
			allow: { actions: ["Board.*"] },
			policy: { decide: (step) => Effect.succeed(step.consequential ? "refuse" : "allow") },
		})
		const tool = (name: string) => (input: { readonly [key: string]: Agent.Json }) =>
			Effect.promise(() =>
				tools.find((t) => t.name === name)!.execute(input, new AbortController().signal),
			) as Effect.Effect<any>
		yield* TestHost.mount(Page, { refuse, count: 6 }).pipe(Effect.provide(Layer.succeed(Agent.AgentRegistry, registry)))
		yield* TestHost.settle
		return { tool }
	})

describe("Board's agent contract", () => {
	it("snapshots columns with their first cards", () =>
		run(
			Effect.gen(function* () {
				const { tool } = yield* setup(false)
				const snapshot = yield* tool("page_snapshot")({})
				const board = snapshot.components[0]
				expect(board.id).toBe("tasks")
				expect(board.state.columns[0]).toEqual({
					value: "todo",
					label: "Todo",
					count: 2,
					cards: [
						{ id: "i1", title: "T-1 Task 1" },
						{ id: "i4", title: "T-4 Task 4" },
					],
					more: 0,
				})
			}),
		))

	it("moves a card and returns once it's there; a refusal sends it back with the reason", () =>
		run(
			Effect.gen(function* () {
				const ok = yield* setup(false)
				const moved = yield* ok.tool("page_act")({
					steps: [{ id: "tasks", action: "MovedCard", input: { item: "i1", to: "done" } }],
				})
				expect(moved.results[0].after.columns[2].cards.map((c: { id: string }) => c.id)).toContain("i1")
				const bad = yield* ok.tool("page_act")({
					steps: [{ id: "tasks", action: "MovedCard", input: { item: "i2", to: "archived" } }],
				})
				expect(bad.results[0].error).toContain("isn't a column")
				const no = yield* setup(true)
				const refused = yield* no.tool("page_act")({
					steps: [{ id: "tasks", action: "MovedCard", input: { item: "i1", to: "done" } }],
				})
				const after = refused.results[0].after
				expect(after.columns[0].cards.map((c: { id: string }) => c.id)).toContain("i1")
				expect(after.refused).toEqual([
					{ item: "i1", key: "status", message: "That status isn't in this team's workflow." },
				])
			}),
		))

	it("a destructive action names its cards and waits for a person", () =>
		run(
			Effect.gen(function* () {
				const { tool } = yield* setup(false)
				const result = yield* tool("page_act")({
					steps: [
						{ id: "tasks", action: "RequestedSelection", input: { items: ["i2"] } },
						{
							id: "tasks",
							action: "ClickedAction",
							input: { action: "trash" },
							target: { selected: ["i2"] },
						},
					],
				})
				expect(result.results[1].error).toContain("needs a person to confirm")
				// a plain action needs no target and runs at once
				const plain = yield* tool("page_act")({
					steps: [{ id: "tasks", action: "ClickedAction", input: { action: "nope" } }],
				})
				expect(plain.results[0].error).toContain("isn't one of this board's actions")
			}),
		))
})

describe("Board on the server", () => {
	it("renders labelled columns of cards with one Tab stop", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Page, { refuse: false, count: 300 }))
		expect(html).toContain('aria-roledescription="card"')
		expect(html).toContain('aria-label="T-1 Task 1"')
		expect(html).toMatch(/<h3 id="[^"]+"[^>]*>Todo<\/h3>/u)
		expect(html).toContain("data-drag-item=")
		expect(html).not.toContain('aria-label="T-298 Task 298"')
		expect(html.match(/tabindex="0"/gu)?.length ?? 0).toBe(1)
	})

	it("draws narrow columns with their own class", async () => {
		const regular = (await Effect.runPromise(HtmlServer.renderToHtml(Board, props()))).html
		const narrow = (await Effect.runPromise(HtmlServer.renderToHtml(Board, props({ columnWidth: "narrow" })))).html
		expect(narrow).not.toBe(regular)
	})
})
