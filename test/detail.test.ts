import { UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlServer } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import * as Agent from "../src/agent/Agent.ts"
import { makeTools } from "../src/agent/AgentPage.ts"
import { Detail, DetailEvents, DetailMessage, DetailModel, type DetailProps } from "../src/Detail.ts"
import { Item, Outcome, type Property, Value } from "../src/Property.ts"

// K-DETAIL: property edits as requests, the title, header actions (a destructive one names its
// item), its agent contract, and its server-rendered HTML.

const properties: ReadonlyArray<Property> = [
	{
		key: "status",
		label: "Status",
		kind: "select",
		options: [
			{ value: "todo", label: "Todo" },
			{ value: "done", label: "Done" },
		],
	},
	{
		key: "labels",
		label: "Labels",
		kind: "multiSelect",
		options: [
			{ value: "bug", label: "Bug" },
			{ value: "docs", label: "Docs" },
		],
	},
	{ key: "estimate", label: "Estimate", kind: "number" },
	{ key: "points", label: "Points", kind: "number", readOnly: "Computed from Estimate" },
	{ key: "flagged", label: "Flagged", kind: "checkbox" },
]

const item: Item = {
	id: "t1",
	prefix: "T-1",
	title: "Fix the export",
	values: { status: "todo", labels: ["bug"], estimate: 3, points: 6, flagged: false },
}

const props = (extra: Partial<DetailProps> = {}): DetailProps => ({
	record: item,
	fields: properties,
	titleEditable: true,
	actions: [
		{ id: "archive", label: "Archive" },
		{ id: "delete", label: "Delete", tone: "danger", consequential: true },
	],
	...extra,
})

const everyKind: ReadonlyArray<Property> = [
	{ key: "website", label: "Website", kind: "url" },
	{ key: "contact", label: "Contact", kind: "email" },
	{ key: "phone", label: "Phone", kind: "phone" },
	{ key: "impact", label: "Impact", kind: "rating", max: 5 },
	{ key: "files", label: "Files", kind: "attachment" },
	{
		key: "customer",
		label: "Customer",
		kind: "relation",
		relation: { target: "Companies", multiple: false },
		options: [
			{ value: "c1", label: "Northwind Foods" },
			{ value: "c2", label: "Bluebird Freight" },
		],
	},
	{
		key: "blocks",
		label: "Blocks",
		kind: "relation",
		relation: { target: "Issues" },
		options: [
			{ value: "t2", label: "T-2 Paging" },
			{ value: "t3", label: "T-3 Writer" },
		],
	},
	{ key: "open", label: "Open tasks", kind: "rollup", rollup: { relation: "blocks", field: "status", aggregate: "count" }, result: "number" },
	{ key: "score", label: "Score", kind: "formula", formula: 'prop("Estimat") * 2', result: "number", error: "Unknown field Estimat" },
]

const kinds = (): DetailProps =>
	props({
		fields: [...properties, ...everyKind],
		record: {
			...item,
			values: { ...item.values, website: null, impact: 2, files: [], customer: [], blocks: ["t2"], open: 1, score: null },
		},
	})

describe("Detail's More actions menu", () => {
	it("asks for the action an item of the menu names", () => {
		const s = Story.start(Detail, { ...kinds(), more: [{ _tag: "Item", value: "copy", label: "Make a copy" }] })
		s.send(DetailMessage.PickedMore({ action: "copy" }))
		s.emitted(DetailEvents.RequestedAction({ action: "copy", items: ["t1"] }))
	})
})

describe("Detail edits every field kind", () => {
	it("types a URL, an email, a phone number and file URLs in inputs of their type", () => {
		const s = Story.start(Detail, kinds())
		s.send(DetailMessage.ClickedProperty({ key: "website" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(DetailMessage.UpdatedDraft({ text: "https://northwind.example" })).send(DetailMessage.SubmittedDraft())
		s.emitted(
			DetailEvents.RequestedEdit({ request: s.model.pending[0]!.request, item: "t1", key: "website", value: "https://northwind.example" }),
		)
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(DetailMessage.ClickedProperty({ key: "files" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(DetailMessage.UpdatedDraft({ text: "/f/spec.pdf /f/shot.png" })).send(DetailMessage.SubmittedDraft())
		s.emitted(
			DetailEvents.RequestedEdit({
				request: s.model.pending.at(-1)!.request,
				item: "t1",
				key: "files",
				value: ["/f/spec.pdf", "/f/shot.png"],
			}),
		)
		s.resolve(HtmlCommand.Focus, { found: true })
		// an email that isn't one is never asked for
		s.send(DetailMessage.ClickedProperty({ key: "contact" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(DetailMessage.UpdatedDraft({ text: "not an email" })).send(DetailMessage.SubmittedDraft())
		expect(s.model.pending).toHaveLength(2)
	})

	it("picks a rating's stars and a relation's records from a menu", () => {
		const s = Story.start(Detail, kinds())
		s.send(DetailMessage.ClickedProperty({ key: "impact" }))
		expect(s.model.editing).toBe("impact")
		s.send(DetailMessage.PickedEditorOption({ value: "4" }))
		s.emitted(DetailEvents.RequestedEdit({ request: s.model.pending[0]!.request, item: "t1", key: "impact", value: 4 }))
		s.resolve(HtmlCommand.Focus, { found: true })
		// a one-record relation is still a list, and closes on a pick
		s.send(DetailMessage.ClickedProperty({ key: "customer" }))
		s.send(DetailMessage.PickedEditorOption({ value: "c2" }))
		s.emitted(DetailEvents.RequestedEdit({ request: s.model.pending.at(-1)!.request, item: "t1", key: "customer", value: ["c2"] }))
		expect(s.model.editing).toBeNull()
		s.resolve(HtmlCommand.Focus, { found: true })
		// a many-record relation stays open between picks
		s.send(DetailMessage.ClickedProperty({ key: "blocks" }))
		s.send(DetailMessage.PickedEditorOption({ value: "t3", checked: true }))
		s.emitted(
			DetailEvents.RequestedEdit({ request: s.model.pending.at(-1)!.request, item: "t1", key: "blocks", value: ["t2", "t3"] }),
		)
		expect(s.model.editing).toBe("blocks")
	})

	it("never edits a rollup or a formula, and says why", () => {
		const s = Story.start(Detail, kinds())
		s.send(DetailMessage.ClickedProperty({ key: "open" }))
		s.send(DetailMessage.ClickedProperty({ key: "score" }))
		s.send(DetailMessage.CommittedEdit({ key: "open", value: 3 }))
		expect(s.model.editing).toBeNull()
		expect(s.model.pending).toEqual([])
	})

	it("shows every kind on the server: stars, files, records, the formula's error", async () => {
		const KindsPage = Html.component({ name: "KindsPage", model: Schema.Struct({}), message: Schema.Never }).make({
			init: () => ({}),
			update: ($) => $.model,
			view: (h) =>
				Detail(h, {
					props: {
						...kinds(),
						record: {
							...kinds().record,
							values: { ...kinds().record.values, files: ["/f/spec.pdf"], customer: ["c1"] },
						},
					},
					slots: { body: h.p.children("Body"), footer: h.p.children("Footer") },
					onEmit: { RequestedNewChoice: () => undefined, RequestedEdit: () => undefined, RequestedAction: () => undefined, RequestedOpen: () => undefined },
				}),
		})
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(KindsPage, {}))
		expect(html).toContain('aria-label="2 of 5"')
		expect(html).toContain("spec.pdf")
		expect(html).toContain("Northwind Foods")
		expect(html).toContain("#ERROR")
		expect(html).toContain("Unknown field Estimat")
		expect(html).toMatch(/aria-label="Open tasks: 1"[^>]*aria-disabled="true"|aria-disabled="true"[^>]*aria-label="Open tasks: 1"/u)
	})
})

describe("Detail logic", () => {
	it("picks a choice from a property's menu and asks the app", () => {
		const s = Story.start(Detail, props())
		s.send(DetailMessage.ClickedProperty({ key: "status" }))
		expect(s.model.editing).toBe("status")
		s.send(DetailMessage.PickedEditorOption({ value: "done" }))
		const request = s.model.pending[0]!.request
		s.emitted(DetailEvents.RequestedEdit({ request, item: "t1", key: "status", value: "done" }))
		expect(s.model.editing).toBeNull()
		s.resolve(HtmlCommand.Focus, { found: true })
	})

	it("keeps a multi-select's menu open while choices are added", () => {
		const s = Story.start(Detail, props())
		s.send(DetailMessage.ClickedProperty({ key: "labels" }))
		s.send(DetailMessage.PickedEditorOption({ value: "docs", checked: true }))
		const request = s.model.pending[0]!.request
		s.emitted(DetailEvents.RequestedEdit({ request, item: "t1", key: "labels", value: ["bug", "docs"] }))
		expect(s.model.editing).toBe("labels")
	})

	it("edits a number in place, toggles a checkbox, and skips read-only properties", () => {
		const s = Story.start(Detail, props())
		s.send(DetailMessage.ClickedProperty({ key: "estimate" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		expect(s.model.draft).toBe("3")
		s.send(DetailMessage.UpdatedDraft({ text: "5" })).send(DetailMessage.SubmittedDraft())
		const first = s.model.pending[0]!.request
		s.emitted(DetailEvents.RequestedEdit({ request: first, item: "t1", key: "estimate", value: 5 }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(DetailMessage.ClickedProperty({ key: "flagged" }))
		const second = s.model.pending.at(-1)!.request
		s.emitted(DetailEvents.RequestedEdit({ request: second, item: "t1", key: "flagged", value: true }))
		s.send(DetailMessage.ClickedProperty({ key: "points" }))
		expect(s.model.editing).toBeNull()
	})

	it("edits the title; an empty title is dropped", () => {
		const s = Story.start(Detail, props())
		s.send(DetailMessage.ClickedTitle())
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(DetailMessage.UpdatedDraft({ text: "  " })).send(DetailMessage.SubmittedDraft())
		expect(s.model.pending).toEqual([])
		s.send(DetailMessage.ClickedTitle())
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(DetailMessage.UpdatedDraft({ text: "Fix the CSV export" })).send(DetailMessage.SubmittedDraft())
		const request = s.model.pending[0]!.request
		s.emitted(DetailEvents.RequestedEdit({ request, item: "t1", key: "title", value: "Fix the CSV export" }))
	})

	it("keeps pending requests in history and gives a restored edit a fresh identity", () => {
		const original = Story.start(Detail, props())
		original.send(DetailMessage.CommittedEdit({ key: "estimate", value: 8 }))
		original.emitted(DetailEvents.RequestedEdit(original.model.pending[0]!))
		const saved = Detail.definition.restore
		if (typeof saved !== "function") throw new Error("Detail must preserve its state in history")
		const snapshot = Schema.decodeUnknownSync(DetailModel)(saved(original.model, props()))
		expect(snapshot.pending).toEqual(original.model.pending)

		const edit = DetailMessage.CommittedEdit({ key: "flagged", value: true })
		original.send(edit)
		const restored = Story.start(Detail, props()).given(snapshot).send(edit)
		expect(restored.model.pending.at(-1)!.request).not.toBe(original.model.pending.at(-1)!.request)
		expect(restored.model.pending[0]).toEqual(original.model.pending[0])
	})

	it("replays recorded edits with the same request identity", () =>
		run(Effect.gen(function* () {
			const { tool, root } = yield* setup(false)
			yield* tool("page_act")({
				steps: [{ id: "detail:t1", action: "CommittedEdit", input: { key: "estimate", value: 8 } }],
			})
			yield* TestHost.settle
			expect(root.model()?.item.values.estimate).toBe(8)
			const replay = Story.fromLog(Detail, root.log())
			expect(replay.replayed).toBeGreaterThan(0)
			expect(replay.divergence).toBeUndefined()
		})))

	it("edits nothing when the page is read-only", () => {
		const s = Story.start(Detail, props({ readOnly: "This issue is in the trash." }))
		s.send(DetailMessage.ClickedProperty({ key: "status" }))
		s.send(DetailMessage.ClickedTitle())
		s.send(DetailMessage.CommittedEdit({ key: "estimate", value: 1 }))
		expect(s.model.editing).toBeNull()
		expect(s.model.pending).toEqual([])
	})
})

// --- a page that owns the item ---

const PageMessage = UiSchema.TaggedEnum({
	RequestedEditDetail: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedActionDetail: { action: Schema.String, items: Schema.Array(Schema.String) },
})

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({ refuse: Schema.Boolean }),
	model: Schema.Struct({ item: Item, outcomes: Schema.Array(Outcome), ran: Schema.Array(Schema.String) }),
	message: PageMessage,
}).make({
	init: () => ({ item, outcomes: [], ran: [] }),
	update: {
		RequestedEditDetail: ($, { request, key, value }) =>
			$.props.refuse
				? $.evolve({ outcomes: (o) => [...o, { _tag: "Refused" as const, request, reason: "Estimates go up to 8." }] })
				: $.evolve({ item: (i) => ({ ...i, values: { ...i.values, [key]: value } }) }),
		RequestedActionDetail: ($, { action, items }) => $.evolve({ ran: (r) => [...r, `${action}:${items.join(",")}`] }),
	},
	view: (h, model) =>
		h.div.children(
			Detail(h, {
				props: { ...props({ record: model.item, outcomes: model.outcomes }) },
				slots: { body: h.p.children("The body"), footer: h.p.children("The footer") },
				onEmit: {
					RequestedNewChoice: () => undefined,
					RequestedOpen: () => undefined,
					RequestedEdit: (e) => PageMessage.RequestedEditDetail(e),
					RequestedAction: (e) => PageMessage.RequestedActionDetail(e),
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
			allow: { actions: ["Detail.*"] },
			policy: { decide: (step) => Effect.succeed(step.consequential ? "refuse" : "allow") },
		})
		const tool = (name: string) => (input: { readonly [key: string]: Agent.Json }) =>
			Effect.promise(() =>
				tools.find((t) => t.name === name)!.execute(input, new AbortController().signal),
			) as Effect.Effect<any>
		const root = yield* TestHost.mount(Page, { refuse }).pipe(
			Effect.provide(Layer.succeed(Agent.AgentRegistry, registry)),
		)
		yield* TestHost.settle
		return { tool, root }
	})

describe("Detail's agent contract", () => {
	it("snapshots values as text and says which ones are read-only", () =>
		run(
			Effect.gen(function* () {
				const { tool } = yield* setup(false)
				const snapshot = yield* tool("page_snapshot")({})
				const detail = snapshot.components.find((c: { id: string }) => c.id === "detail:t1")
				expect(detail.state.values).toEqual({
					status: "Todo",
					labels: "Bug",
					estimate: "3",
					points: "6",
					flagged: "No",
				})
				expect(detail.state.readOnly).toEqual({ points: "Computed from Estimate" })
			}),
		))

	it("edits a property and waits for it; a refusal says why and puts it back", () =>
		run(
			Effect.gen(function* () {
				const ok = yield* setup(false)
				const done = yield* ok.tool("page_act")({
					steps: [{ id: "detail:t1", action: "CommittedEdit", input: { key: "status", value: "done" } }],
				})
				expect(done.results[0].after.values.status).toBe("Done")
				const no = yield* setup(true)
				const refused = yield* no.tool("page_act")({
					steps: [{ id: "detail:t1", action: "CommittedEdit", input: { key: "estimate", value: 20 } }],
				})
				expect(refused.results[0].after.values.estimate).toBe("3")
				expect(refused.results[0].after.refused).toEqual([{ key: "estimate", message: "Estimates go up to 8." }])
			}),
		))

	it("runs an ordinary action; a destructive one names the item and waits for a person", () =>
		run(
			Effect.gen(function* () {
				const { tool, root } = yield* setup(false)
				yield* tool("page_act")({ steps: [{ id: "detail:t1", action: "ClickedAction", input: { action: "archive" } }] })
				yield* TestHost.settle
				expect(root.text()).toContain("ran=archive:t1")
				const refused = yield* tool("page_act")({
					steps: [{ id: "detail:t1", action: "ClickedAction", input: { action: "delete" }, target: { item: "t1" } }],
				})
				expect(refused.results[0].error).toContain("needs a person to confirm")
			}),
		))
})

describe("Detail on the server", () => {
	it("renders the title, the slots and a labelled properties panel", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Page, { refuse: false }))
		expect(html).toContain("Fix the export")
		expect(html).toContain("The body")
		expect(html).toContain("The footer")
		expect(html).toContain('aria-label="Properties"')
		expect(html).toContain('aria-label="Status: Todo"')
		expect(html).toContain('aria-haspopup="menu"')
		expect(html).toContain('aria-disabled="true"')
	})
})

describe("Detail stepping", () => {
	it("opens the previous and next record from its position, by button or j and k", () => {
		const s = Story.start(Detail, props({ position: { index: 1, count: 3, previous: "a", next: "c" } }))
		s.send(DetailMessage.ClickedStep({ by: 1 }))
		s.emitted(DetailEvents.RequestedOpen({ item: "c" }))
		s.send(DetailMessage.PressedKey({ key: "k" }))
		s.emitted(DetailEvents.RequestedOpen({ item: "a" }))
		const last = Story.start(Detail, props({ position: { index: 2, count: 3, previous: "b", next: null } }))
		last.send(DetailMessage.ClickedStep({ by: 1 }))
		last.send(DetailMessage.PressedKey({ key: "j" }))
		expect(last.current.emitted).toEqual([])
	})
})

describe("Detail compact", () => {
	const Compact = Html.component({ name: "CompactDetail", model: Schema.Struct({}), message: UiSchema.TaggedEnum({ Noop: {} }) }).make({
		init: () => ({}),
		update: { Noop: ($) => $.model },
		view: (h) =>
			Detail(h, {
				props: props({ look: "compact", tools: [{ id: "copy-link", label: "Copy link", icon: "link" }, { id: "archive-tool", label: "Archive", icon: "archive" }] }),
				onEmit: () => undefined,
			}),
	})

	it("shows each property's value without its label, and the tools as named round buttons", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Compact, {}))
		expect(html).toContain('role="toolbar"')
		expect(html).toContain('aria-label="Copy link"')
		expect(html).toContain('aria-label="Status: Todo"')
		// the label column is gone: the only "Estimate" left names the row and its button
		expect(html).not.toMatch(/aria-hidden="true"[^>]*>Estimate</u)
	})

	it("asks for a tool's action, and nothing for an id it doesn't have", () => {
		const s = Story.start(Detail, props({ look: "compact", tools: [{ id: "copy-link", label: "Copy link", icon: "link" }] }))
		s.send(DetailMessage.ClickedAction({ action: "copy-link" }))
		s.emitted(DetailEvents.RequestedAction({ action: "copy-link", items: ["t1"] }))
		s.send(DetailMessage.ClickedAction({ action: "nope" }))
		expect(s.current.emitted).toEqual([])
	})
})
