import { UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlServer } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import * as Agent from "../src/agent/Agent.ts"
import { makeTools } from "../src/agent/AgentPage.ts"
import { RecordList, RecordListEvents, RecordListMessage, type RecordListProps } from "../src/RecordList.ts"
import { Item, Outcome, type Property, Value } from "../src/Property.ts"

// K-LIST: its logic as Stories, its server-rendered HTML, and its agent contract on TestHost.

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
	{ key: "points", label: "Points", kind: "number", readOnly: "Computed from the estimate" },
]

const item = (n: number, status: string): Item => ({
	id: `i${n}`,
	title: `Task ${n}`,
	prefix: `T-${n}`,
	href: `/t/${n}`,
	values: { status, estimate: n, points: n * 2 },
})

const items = [item(1, "todo"), item(2, "doing"), item(3, "todo"), item(4, "done")]

const props = (extra: Partial<RecordListProps> = {}): RecordListProps => ({
	label: "Tasks",
	records: items,
	fields: properties,
	columns: [{ key: "status", at: "start", iconOnly: true }, { key: "estimate" }, { key: "points" }],
	actions: [
		{ id: "done", label: "Mark done" },
		{ id: "trash", label: "Trash", tone: "danger", consequential: true },
	],
	...extra,
})

describe("List logic", () => {
	it("edits a select cell through its menu and asks the app", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.ClickedCell({ item: "i1", key: "status" }))
		expect(s.model.editing).toEqual({ item: "i1", key: "status" })
		s.send(RecordListMessage.PickedEditorOption({ value: "doing" }))
		const request = s.model.pending[0]!.request
		s.emitted(RecordListEvents.RequestedEdit({ request, item: "i1", key: "status", value: "doing", before: "todo" }))
		expect(s.model.editing).toBeNull()
		expect(s.model.pending).toEqual([{ request, item: "i1", key: "status", value: "doing", before: "todo" }])
		// closing the editor gives focus back to the cell
		s.expectExact(HtmlCommand.Focus).resolve(HtmlCommand.Focus, { found: true })
	})

	it("won't edit a read-only cell, or a title", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.ClickedCell({ item: "i1", key: "points" }))
		expect(s.model.editing).toBeNull()
		s.send(RecordListMessage.CommittedEdit({ item: "i1", key: "points", value: 9 }))
		expect(s.model.pending).toEqual([])
	})

	it("sends nothing when the value doesn't change", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.CommittedEdit({ item: "i1", key: "status", value: "todo" }))
		expect(s.model.pending).toEqual([])
		expect(s.current.emitted).toEqual([])
	})

	it("selects with x, extends with Shift, selects all with Mod+A, and clears with Escape", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.FocusedCell({ item: "i1", key: "title" }))
		s.send(RecordListMessage.PressedKey({ key: "x", shift: false, alt: false, mod: false }))
		s.emitted(RecordListEvents.Selected({ items: ["i1"] }))
		s.send(RecordListMessage.ClickedSelect({ item: "i3", shift: true }))
		s.emitted(RecordListEvents.Selected({ items: ["i1", "i2", "i3"] }))
		s.send(RecordListMessage.PressedKey({ key: "a", shift: false, alt: false, mod: true }))
		s.emitted(RecordListEvents.Selected({ items: ["i1", "i2", "i3", "i4"] }))
		s.send(RecordListMessage.ClickedAction({ action: "trash" }))
		s.emitted(RecordListEvents.RequestedAction({ action: "trash", items: ["i1", "i2", "i3", "i4"] }))
		s.send(RecordListMessage.PressedKey({ key: "Escape", shift: false, alt: false, mod: false }))
		s.emitted(RecordListEvents.Selected({ items: [] }))
	})

	it("moves focus by row and cell with the arrow keys", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.FocusedCell({ item: "i1", key: "title" }))
		s.send(RecordListMessage.PressedKey({ key: "ArrowDown", shift: false, alt: false, mod: false }))
		expect(s.model.focus).toEqual({ item: "i2", key: "title" })
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(RecordListMessage.PressedKey({ key: "ArrowRight", shift: false, alt: false, mod: false }))
		expect(s.model.focus).toEqual({ item: "i2", key: "estimate" })
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(RecordListMessage.PressedKey({ key: "ArrowLeft", shift: false, alt: false, mod: false }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(RecordListMessage.PressedKey({ key: "ArrowLeft", shift: false, alt: false, mod: false }))
		expect(s.model.focus).toEqual({ item: "i2", key: "status" })
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(RecordListMessage.PressedKey({ key: "Enter", shift: false, alt: false, mod: false }))
		expect(s.model.editing).toEqual({ item: "i2", key: "status" })
	})

	it("opens a row with Enter on its title", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.FocusedCell({ item: "i3", key: "title" }))
		s.send(RecordListMessage.PressedKey({ key: "Enter", shift: false, alt: false, mod: false }))
		s.emitted(RecordListEvents.RequestedOpen({ item: "i3" }))
	})

	it("edits text in place: Enter submits, the value is parsed for its kind", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.ClickedCell({ item: "i2", key: "estimate" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		expect(s.model.draft).toBe("2")
		s.send(RecordListMessage.UpdatedDraft({ text: " 5 " })).send(RecordListMessage.SubmittedDraft())
		const request = s.model.pending[0]!.request
		s.emitted(RecordListEvents.RequestedEdit({ request, item: "i2", key: "estimate", value: 5, before: 2 }))
		s.resolve(HtmlCommand.Focus, { found: true })
	})

	it("collapses a group with ArrowLeft and hides its rows", () => {
		const s = Story.start(RecordList, props({ view: { groupBy: "status" } }))
		s.send(RecordListMessage.FocusedCell({ item: "g:todo", key: "title" }))
		s.send(RecordListMessage.PressedKey({ key: "ArrowLeft", shift: false, alt: false, mod: false }))
		expect(s.model.collapsed).toEqual(["todo"])
		s.send(RecordListMessage.PressedKey({ key: "ArrowRight", shift: false, alt: false, mod: false }))
		expect(s.model.collapsed).toEqual([])
	})

	it("reorders with Alt+Arrow when the list is reorderable", () => {
		const s = Story.start(RecordList, props({ reorderable: true }))
		s.send(RecordListMessage.FocusedCell({ item: "i2", key: "title" }))
		s.send(RecordListMessage.PressedKey({ key: "ArrowDown", shift: false, alt: true, mod: false }))
		s.emitted(RecordListEvents.RequestedReorder({ item: "i2", before: "i4" }))
		// the row moved at once, so Up takes it back above the one it passed
		s.send(RecordListMessage.PressedKey({ key: "ArrowUp", shift: false, alt: true, mod: false }))
		s.emitted(RecordListEvents.RequestedReorder({ item: "i2", before: "i3" }))
	})
})

const key = (k: string, shift = false) => RecordListMessage.PressedKey({ key: k, shift, alt: false, mod: false })

describe("List triage keys", () => {
	it("moves with j and k, and extends the selection with Shift+J", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.FocusedCell({ item: "i1", key: "title" }))
		s.send(key("j"))
		expect(s.model.focus).toEqual({ item: "i2", key: "title" })
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(key("j"))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(key("k"))
		expect(s.model.focus).toEqual({ item: "i2", key: "title" })
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(key("J", true))
		s.emitted(RecordListEvents.Selected({ items: ["i2", "i3"] }))
		s.resolve(HtmlCommand.Focus, { found: true })
	})

	it("selects with x, and Shift+x selects the range from the anchor", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.FocusedCell({ item: "i1", key: "title" }))
		s.send(key("x"))
		s.emitted(RecordListEvents.Selected({ items: ["i1"] }))
		s.send(RecordListMessage.FocusedCell({ item: "i3", key: "title" }))
		s.send(key("X", true))
		s.emitted(RecordListEvents.Selected({ items: ["i1", "i2", "i3"] }))
		s.send(key("x"))
		s.emitted(RecordListEvents.Selected({ items: ["i1", "i2"] }))
	})

	it("peeks with Space, steps with j and k inside, and gives focus back to the row on close", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.FocusedCell({ item: "i2", key: "title" }))
		s.send(key(" "))
		expect(s.model.peek).toBe("i2")
		expect(s.current.emitted).toEqual([])
		s.send(RecordListMessage.SteppedPeek({ by: 1 }))
		expect(s.model.peek).toBe("i3")
		expect(s.model.focus).toEqual({ item: "i3", key: "title" })
		s.send(RecordListMessage.ClosedPeek())
		expect(s.model.peek).toBeNull()
		s.expectExact(HtmlCommand.Focus).resolve(HtmlCommand.Focus, { found: true })
		expect(s.model.focus).toEqual({ item: "i3", key: "title" })
		// the hover action peeks too, and Enter in the peek opens the record
		s.send(RecordListMessage.ClickedPeek({ item: "i4" }))
		expect(s.model.peek).toBe("i4")
		s.send(RecordListMessage.OpenedPeekRecord())
		s.emitted(RecordListEvents.RequestedOpen({ item: "i4" }))
		expect(s.model.peek).toBeNull()
	})

	it("toggles a checkbox cell with Space instead of peeking", () => {
		const flag: Property = { key: "flag", label: "Flagged", kind: "checkbox" }
		const s = Story.start(
			RecordList,
			props({ fields: [...properties, flag], columns: [{ key: "flag", at: "start" }, { key: "status" }] }),
		)
		s.send(RecordListMessage.FocusedCell({ item: "i1", key: "flag" }))
		s.send(key(" "))
		expect(s.model.peek).toBeNull()
		const request = s.model.pending[0]!.request
		s.emitted(RecordListEvents.RequestedEdit({ request, item: "i1", key: "flag", value: true, before: null }))
	})

	it("opens a field's picker with its shortcut and applies the pick to every selected row, one request each", () => {
		const s = Story.start(RecordList, props({ shortcuts: [{ key: "s", field: "status" }] }))
		s.send(RecordListMessage.FocusedCell({ item: "i1", key: "title" }))
		s.send(key("x"))
		s.emitted(RecordListEvents.Selected({ items: ["i1"] }))
		s.send(RecordListMessage.ClickedSelect({ item: "i3", shift: false }))
		s.emitted(RecordListEvents.Selected({ items: ["i1", "i3"] }))
		s.send(key("s"))
		expect(s.model.editing).toEqual({ item: "i1", key: "status" })
		expect(s.model.targets).toEqual(["i1", "i3"])
		// the shortcut gave the picker's search focus as it opened
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(RecordListMessage.PickedEditorOption({ value: "done" }))
		const [first, second] = s.model.pending
		expect(first!.request).not.toBe(second!.request)
		s.emitted(
			RecordListEvents.RequestedEdit({ request: first!.request, item: "i1", key: "status", value: "done", before: "todo" }),
			RecordListEvents.RequestedEdit({ request: second!.request, item: "i3", key: "status", value: "done", before: "todo" }),
		)
		expect(s.model.editing).toBeNull()
		expect(s.model.targets).toEqual([])
		s.resolve(HtmlCommand.Focus, { found: true })
	})

	it("applies a shortcut to the focused row alone when it isn't selected", () => {
		const s = Story.start(RecordList, props({ shortcuts: [{ key: "s", field: "status" }] }))
		s.send(RecordListMessage.RequestedSelection({ items: ["i1", "i3"] }))
		s.emitted(RecordListEvents.Selected({ items: ["i1", "i3"] }))
		s.send(RecordListMessage.FocusedCell({ item: "i2", key: "title" }))
		s.send(key("s"))
		expect(s.model.targets).toEqual([])
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(RecordListMessage.PickedEditorOption({ value: "todo" }))
		const request = s.model.pending[0]!.request
		s.emitted(RecordListEvents.RequestedEdit({ request, item: "i2", key: "status", value: "todo", before: "doing" }))
		s.resolve(HtmlCommand.Focus, { found: true })
	})

	it("asks to create in a group, and without one from the empty state", () => {
		const s = Story.start(RecordList, props({ view: { groupBy: "status" }, create: "New task" }))
		s.send(RecordListMessage.ClickedCreate({ group: "doing" }))
		s.emitted(RecordListEvents.RequestedCreate({ group: "doing" }))
		s.send(RecordListMessage.ClickedCreate({}))
		s.emitted(RecordListEvents.RequestedCreate({}))
	})

	it("follows the view: sorted, filtered, and without hidden fields", () => {
		const s = Story.start(
			RecordList,
			props({
				columns: undefined,
				view: {
					sort: [{ key: "estimate", direction: "desc" }],
					filter: { match: "all", conditions: [{ key: "status", op: "isNot", value: ["done"] }] },
					hidden: ["points"],
				},
			}),
		)
		s.send(RecordListMessage.FocusedCell({ item: "i3", key: "title" }))
		s.send(key("j"))
		expect(s.model.focus).toEqual({ item: "i2", key: "title" })
		s.resolve(HtmlCommand.Focus, { found: true })
		// i4 is done: filtered out; points is hidden: no cell
		s.send(RecordListMessage.FocusedCell({ item: "i1", key: "title" }))
		s.send(key("End"))
		expect(s.model.focus).toEqual({ item: "i1", key: "estimate" })
		s.resolve(HtmlCommand.Focus, { found: true })
	})

	it("remembers a refusal it posted as a toast, so it's posted once", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.CommittedEdit({ item: "i1", key: "status", value: "done" }))
		const request = s.model.pending[0]!.request
		s.emitted(RecordListEvents.RequestedEdit({ request, item: "i1", key: "status", value: "done", before: "todo" }))
		s.props((p) => ({ ...p, outcomes: [{ _tag: "Refused", request, reason: "Done needs an estimate." }] }))
		expect(s.current.subscriptions().some((k) => k.includes("refusal-toasts"))).toBe(true)
		s.send(RecordListMessage.RefusedEdits({ requests: [request] }))
		expect(s.model.toasted).toEqual([request])
		expect(s.current.subscriptions().some((k) => k.includes("refusal-toasts"))).toBe(false)
	})
})

// --- a page that owns the items, applies or refuses edits, as an app does ---

const PageMessage = UiSchema.TaggedEnum({
	RequestedEditList: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	SelectedList: { items: Schema.Array(Schema.String) },
	RequestedActionList: { action: Schema.String, items: Schema.Array(Schema.String) },
})

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({ refuse: Schema.Boolean, count: Schema.Number, groupBy: Schema.NullOr(Schema.String) }),
	model: Schema.Struct({
		items: Schema.Array(Item),
		outcomes: Schema.Array(Outcome),
		selected: Schema.Array(Schema.String),
		ran: Schema.Array(Schema.String),
	}),
	message: PageMessage,
}).make({
	init: ($) => ({
		items: Array.from({ length: $.props.count }, (_, i) => item(i + 1, ["todo", "doing", "done"][i % 3]!)),
		outcomes: [],
		selected: [],
		ran: [],
	}),
	update: {
		RequestedEditList: ($, { request, item: id, key, value }) =>
			$.props.refuse
				? $.evolve({ outcomes: (o) => [...o, { _tag: "Refused" as const, request, reason: "That status isn't in this team's workflow." }] })
				: $.evolve({
						items: (all) => all.map((i) => (i.id === id ? { ...i, values: { ...i.values, [key]: value } } : i)),
					}),
		SelectedList: ($, { items }) => $.evolve({ selected: items }),
		RequestedActionList: ($, { action, items }) => $.evolve({ ran: (r) => [...r, `${action}:${items.join(",")}`] }),
	},
	view: (h, model) =>
		h.div.children(
			RecordList(h, {
				props: {
					...props({ records: model.items, outcomes: model.outcomes, view: { groupBy: h.props.groupBy } }),
					agentId: "tasks",
				},
				onEmit: {
					RequestedNewChoice: () => undefined, RequestedMore: () => undefined,
					RequestedEdit: (e) => PageMessage.RequestedEditList(e),
					Selected: ({ items }) => PageMessage.SelectedList({ items }),
					RequestedAction: ({ action, items }) => PageMessage.RequestedActionList({ action, items }),
					RequestedOpen: () => undefined,
					RequestedReorder: () => undefined,
					RequestedCreate: () => undefined,
					RequestedView: () => undefined,
				},
			}),
			h.output.children(`ran=${model.ran.join("|")}`),
		),
})

const run = <A, E>(effect: Effect.Effect<A, E, TestHost.TestHost | Scope.Scope>) =>
	Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

const setup = (refuse: boolean, policy: "allow" | "default" = "default") =>
	Effect.gen(function* () {
		const registry = Agent.makeRegistry()
		const tools = makeTools({
			registry,
			allow: { actions: ["RecordList.*"] },
			policy: {
				decide: (step) => Effect.succeed(policy === "allow" ? "allow" : step.consequential ? "refuse" : "allow"),
			},
		})
		const tool = (name: string) => (input: any) =>
			Effect.promise(() =>
				tools.find((t) => t.name === name)!.execute(input, new AbortController().signal),
			) as Effect.Effect<any>
		const root = yield* TestHost.mount(Page, { refuse, count: 4, groupBy: null }).pipe(
			Effect.provide(Layer.succeed(Agent.AgentRegistry, registry)),
		)
		yield* TestHost.settle
		return { root, tool }
	})

describe("List's agent contract", () => {
	it("snapshots rows compactly, with their values as text", () =>
		run(
			Effect.gen(function* () {
				const { tool } = yield* setup(false)
				const snapshot = yield* tool("page_snapshot")({})
				const list = snapshot.components[0]
				expect(list.id).toBe("tasks")
				expect(list.state.records).toBe(4)
				expect(list.state.shown[0]).toEqual({
					id: "i1",
					title: "T-1 Task 1",
					values: { status: "Todo", estimate: "1", points: "2" },
				})
				expect(list.actions.map((a: { name: string }) => a.name)).toEqual([
					"CommittedEdit",
					"RequestedSelection",
					"ActivatedRow",
					"ClickedPeek",
				])
			}),
		))

	it("edits a cell; the act returns once the app's value is back", () =>
		run(
			Effect.gen(function* () {
				const { tool, root } = yield* setup(false)
				const result = yield* tool("page_act")({
					steps: [{ id: "tasks", action: "CommittedEdit", input: { item: "i2", key: "status", value: "done" } }],
				})
				expect(result.results[0].after.shown[1].values.status).toBe("Done")
				yield* TestHost.settle
				expect(root.text()).toContain("Task 2")
			}),
		))

	it("shows the app's refusal and puts the old value back", () =>
		run(
			Effect.gen(function* () {
				const { tool } = yield* setup(true)
				const result = yield* tool("page_act")({
					steps: [{ id: "tasks", action: "CommittedEdit", input: { item: "i2", key: "status", value: "done" } }],
				})
				const after = result.results[0].after
				expect(after.shown[1].values.status).toBe("In Progress")
				expect(after.refused).toEqual([
					{ item: "i2", key: "status", message: "That status isn't in this team's workflow." },
				])
			}),
		))

	it("rejects values that aren't choices, read-only cells and unknown rows", () =>
		run(
			Effect.gen(function* () {
				const { tool } = yield* setup(false)
				const bad = yield* tool("page_act")({
					steps: [{ id: "tasks", action: "CommittedEdit", input: { item: "i2", key: "status", value: "nope" } }],
				})
				expect(bad.results[0].error).toContain("isn't a choice")
				const locked = yield* tool("page_act")({
					steps: [{ id: "tasks", action: "CommittedEdit", input: { item: "i2", key: "points", value: 1 } }],
				})
				expect(locked.results[0].error).toBe("Computed from the estimate")
				const missing = yield* tool("page_act")({
					steps: [{ id: "tasks", action: "CommittedEdit", input: { item: "zz", key: "status", value: "done" } }],
				})
				expect(missing.results[0].error).toContain("zz")
			}),
		))

	it("selects rows, then runs an action; a destructive one names its rows and waits for a person", () =>
		run(
			Effect.gen(function* () {
				const { tool, root } = yield* setup(false)
				yield* tool("page_act")({
					steps: [
						{ id: "tasks", action: "RequestedSelection", input: { items: ["i1", "i3"] } },
						{ id: "tasks", action: "ClickedAction", input: { action: "done" } },
					],
				})
				yield* TestHost.settle
				expect(root.text()).toContain("ran=done:i1,i3")
				const snapshot = yield* tool("page_snapshot")({})
				// one action for all: consequential when the action is, targeting the selection
				const actions = snapshot.components[0].actions.filter((a: { name: string }) => a.name.startsWith("Clicked"))
				expect(actions.find((a: { name: string }) => a.name === "ClickedAction")).toEqual({
					name: "ClickedAction",
					consequential: "sometimes",
					target: "per input",
				})
				expect(actions.some((a: { name: string }) => a.name === "ClickedConsequentialAction")).toBe(false)
				// a destructive action without the selection named is refused, and says what it applies to
				const unnamed = yield* tool("page_act")({
					steps: [{ id: "tasks", action: "ClickedAction", input: { action: "trash" } }],
				})
				expect(JSON.stringify(unnamed.results[0].error)).toContain("i3")
				const refused = yield* tool("page_act")({
					steps: [
						{
							id: "tasks",
							action: "ClickedAction",
							input: { action: "trash" },
							target: { selected: ["i1", "i3"] },
						},
					],
				})
				expect(refused.results[0].error).toContain("needs a person to confirm")
			}),
		))
})

describe("List on the server", () => {
	it("renders a treegrid with the first rows of a long list, and one Tab stop", async () => {
		const { html } = await Effect.runPromise(
			HtmlServer.renderToHtml(Page, { refuse: false, count: 2000, groupBy: null }),
		)
		expect(html).toContain('role="treegrid"')
		expect(html).toContain('aria-label="Tasks"')
		expect(html).toContain('aria-rowcount="2000"')
		expect(html).toContain("Task 1<")
		expect(html).not.toContain("Task 500<")
		expect(html).toContain('href="/t/1"')
		expect(html.match(/tabindex="0"/gu)?.length ?? 0).toBeLessThanOrEqual(2)
		expect(html).toContain(">Status: Todo</span>")
		expect(html).toContain('aria-readonly="true"')
	})

	it("sizes a label's slot to its longest value and an empty field's to a 28px target, so the title takes the rest", async () => {
		const fields: ReadonlyArray<Property> = [
			...properties,
			{ key: "project", label: "Project", kind: "select", options: [{ value: "a", label: "Checkout redesign" }] },
			{ key: "milestone", label: "Milestone", kind: "select", options: [{ value: "m", label: "Beta" }] },
		]
		const records = items.map((i, n) => ({ ...i, values: { ...i.values, project: n === 0 ? "a" : null, milestone: null } }))
		const { html } = await Effect.runPromise(
			HtmlServer.renderToHtml(RecordList, props({ records, fields, columns: [{ key: "status" }, { key: "project" }, { key: "milestone" }] })),
		)
		// "In Progress" is the longest status, "Checkout redesign" the only project
		expect(html).toContain("calc(11 * .85ch + 36px)")
		expect(html).toContain("calc(17 * .85ch + 36px)")
		// no record has a milestone: its slot keeps a target to set one, and no more
		expect(html).toContain(">Milestone: empty</span>")
		expect(html).not.toContain("calc(0 * .85ch")
	})

	it("renders groups as expandable rows", async () => {
		const { html } = await Effect.runPromise(
			HtmlServer.renderToHtml(Page, { refuse: false, count: 6, groupBy: "status" }),
		)
		expect(html).toMatch(/aria-level="1" aria-expanded="true"|aria-expanded="true"[^>]*aria-level="1"/u)
		expect(html).toContain("In Progress")
	})
})
