import { UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlServer } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import * as Agent from "../src/agent/Agent.ts"
import { makeTools } from "../src/agent/AgentPage.ts"
import { defaultView, markOf, markView, type SavedView, sameView, View, type ViewInput, viewOf } from "../src/domain/Record.ts"
import {
	copyName,
	suggestViewName,
	toolbarUnsaved,
	toolbarView,
	ViewToolbar,
	ViewToolbarEvents,
	ViewToolbarMessage,
	type ViewToolbarProps,
} from "../src/Filter.ts"
import type { Property } from "../src/Property.ts"

// The View Toolbar: every change asks for the whole next View, saved views and their unsaved
// changes, field editing, and its agent contract.

const fields: ReadonlyArray<Property> = [
	{
		key: "stage",
		label: "Stage",
		kind: "select",
		options: [
			{ value: "lead", label: "Lead" },
			{ value: "won", label: "Won" },
		],
	},
	{ key: "value", label: "Value", kind: "number" },
	{ key: "close", label: "Close date", kind: "date" },
	{ key: "company", label: "Company", kind: "relation", options: [{ value: "c1", label: "Kestrel Robotics" }] },
	{ key: "fit", label: "Fit", kind: "rating" },
	{ key: "files", label: "Files", kind: "attachment" },
]

const views: ReadonlyArray<SavedView> = [
	{ id: "all", label: "All deals", view: defaultView("table"), shared: true },
	{
		id: "open",
		label: "Open deals",
		view: defaultView("list", {
			filter: { match: "all", conditions: [{ key: "stage", op: "isNot", value: ["won"] }] },
			sort: [{ key: "close", direction: "asc" }],
		}),
	},
]

const props = (extra: Partial<ViewToolbarProps> = {}): ViewToolbarProps => ({
	label: "Deals",
	fields,
	view: views[1]!.view,
	views,
	active: "open",
	...extra,
})

const base = views[1]!.view
const requested = (view: ViewInput) => ViewToolbarEvents.RequestedView({ view: viewOf(view) })

describe("ViewToolbar asks for the whole next view", () => {
	it("switches the layout and keeps the rest", () => {
		const s = Story.start(ViewToolbar, props())
		s.send(ViewToolbarMessage.PickedLayout({ layout: "board" }))
		s.emitted(requested({ ...base, layout: "board" }))
		// a layout the toolbar doesn't offer changes nothing
		const t = Story.start(ViewToolbar, props({ layouts: ["list", "table"] }))
		t.send(ViewToolbarMessage.PickedLayout({ layout: "calendar" }))
		expect(t.current.emitted).toEqual([])
	})

	it("sorts by a field, flips the order, and clears it", () => {
		const s = Story.start(ViewToolbar, props())
		s.send(ViewToolbarMessage.PickedSortField({ key: "value" }))
		s.emitted(
			requested({
				...base,
				sort: [
					{ key: "value", direction: "asc" },
					{ key: "close", direction: "asc" },
				],
			}),
		)
		s.send(ViewToolbarMessage.PickedSortDirection({ direction: "desc" }))
		s.emitted(requested({ ...base, sort: [{ key: "close", direction: "desc" }] }))
		s.send(ViewToolbarMessage.PickedClearSort())
		s.emitted(requested({ ...base, sort: [] }))
		s.send(ViewToolbarMessage.PickedSortField({ key: "nope" }))
		expect(s.current.emitted).toEqual([])
	})

	it("groups by a choice field, and not by a number", () => {
		const s = Story.start(ViewToolbar, props())
		s.send(ViewToolbarMessage.PickedGroup({ key: "stage" }))
		s.emitted(requested({ ...base, groupBy: "stage" }))
		s.send(ViewToolbarMessage.PickedGroup({ key: "value" }))
		s.send(ViewToolbarMessage.PickedGroup({ key: null }))
		expect(s.current.emitted).toEqual([])
		const grouped = Story.start(ViewToolbar, props({ view: { ...base, groupBy: "company" } }))
		grouped.send(ViewToolbarMessage.PickedGroup({ key: null }))
		grouped.emitted(requested({ ...base, groupBy: null }))
	})

	it("hides and shows fields", () => {
		const s = Story.start(ViewToolbar, props())
		s.send(ViewToolbarMessage.ToggledField({ key: "files", shown: false }))
		s.emitted(requested({ ...base, hidden: ["files"] }))
		const hidden = Story.start(ViewToolbar, props({ view: { ...base, hidden: ["files", "fit"] } }))
		hidden.send(ViewToolbarMessage.ToggledField({ key: "fit", shown: true }))
		hidden.emitted(requested({ ...base, hidden: ["files"] }))
		hidden.send(ViewToolbarMessage.PickedShowAllFields())
		hidden.emitted(requested({ ...base, hidden: [] }))
		hidden.send(ViewToolbarMessage.PickedHideAllFields())
		hidden.emitted(requested({ ...base, hidden: fields.map((f) => f.key) }))
	})

	it("turns the filter chips' change into the view's filter", () => {
		const s = Story.start(ViewToolbar, props())
		const filter = { match: "any" as const, conditions: [{ key: "fit", op: "gte" as const, value: 4 }] }
		s.send(ViewToolbarMessage.ChangedFilterChips({ filter }))
		s.emitted(requested({ ...base, filter }))
	})

	it("takes parts of a view, checked against the fields", () => {
		const s = Story.start(ViewToolbar, props())
		s.send(ViewToolbarMessage.RequestedView({ view: { groupBy: "stage", hidden: ["files"] } }))
		s.emitted(requested({ ...base, groupBy: "stage", hidden: ["files"] }))
		s.send(ViewToolbarMessage.RequestedView({ view: { sort: [{ key: "missing", direction: "asc" }] } }))
		expect(s.current.emitted).toEqual([])
	})

	it("asks for nothing when the view wouldn't change", () => {
		const s = Story.start(ViewToolbar, props())
		s.send(ViewToolbarMessage.PickedLayout({ layout: "list" }))
		s.send(ViewToolbarMessage.PickedSortField({ key: "close" }))
		expect(s.current.emitted).toEqual([])
	})
})

describe("ViewToolbar's saved views", () => {
	it("knows unsaved changes by comparing whole views", () => {
		expect(toolbarUnsaved(props())).toBe(false)
		// the same view written loosely is the same view
		expect(toolbarUnsaved(props({ view: { layout: "list", filter: base.filter, sort: base.sort } }))).toBe(false)
		expect(toolbarUnsaved(props({ view: { ...base, layout: "board" } }))).toBe(true)
		expect(toolbarUnsaved(props({ view: { ...base, hidden: ["fit"] } }))).toBe(true)
		expect(toolbarUnsaved(props({ active: null }))).toBe(false)
		expect(sameView(toolbarView(props({ view: {} })), defaultView("list"))).toBe(true)
	})

	it("selects, saves, saves as new, resets and deletes", () => {
		const changed: View = { ...base, layout: "board", groupBy: "stage" }
		const s = Story.start(ViewToolbar, props({ view: changed }))
		s.send(ViewToolbarMessage.ClickedView({ view: "all" }))
		s.emitted(ViewToolbarEvents.RequestedSelectView({ view: "all" }))
		s.send(ViewToolbarMessage.ClickedSaveView())
		s.emitted(ViewToolbarEvents.RequestedSaveView({ view: "open", label: "Open deals", config: viewOf(changed) }))
		s.send(ViewToolbarMessage.UpdatedViewName({ name: " Pipeline board " })).send(ViewToolbarMessage.SubmittedNewView({}))
		s.emitted(ViewToolbarEvents.RequestedSaveView({ view: null, label: "Pipeline board", config: viewOf(changed) }))
		s.send(ViewToolbarMessage.ClickedResetView())
		s.emitted(requested(base))
		s.send(ViewToolbarMessage.ClickedDeleteView({ view: "open" }))
		s.emitted(ViewToolbarEvents.RequestedDeleteView({ view: "open" }))
	})

	it("tracks a new view's request until the app answers", () => {
		const s = Story.start(ViewToolbar, props({ outcome: null }))
		s.send(ViewToolbarMessage.ToggledSaveAs({ open: true }))
		// the name field takes focus, its suggested name selected
		s.resolve(HtmlCommand.Focus, { found: true })
		s.resolve(HtmlCommand.Select, { found: true })
		s.send(ViewToolbarMessage.SubmittedNewView({ label: "Closing soon" }))
		const request = s.model.saving!
		s.emitted(ViewToolbarEvents.RequestedSaveView({ view: null, label: "Closing soon", config: base, request }))
		// a second submit while saving asks for nothing
		s.send(ViewToolbarMessage.SubmittedNewView({ label: "Again" }))
		expect(s.current.emitted).toEqual([])
		s.send(ViewToolbarMessage.SettledNewView({ outcome: { _tag: "Refused", request, reason: "Taken" } }))
		expect(s.model.saveError).toBe("Taken")
		expect(s.model.naming).toBe(true)
		s.send(ViewToolbarMessage.SubmittedNewView({ label: "Closing soon 2" }))
		const retry = s.model.saving!
		expect(retry).not.toBe(request)
		s.emitted(ViewToolbarEvents.RequestedSaveView({ view: null, label: "Closing soon 2", config: base, request: retry }))
		s.send(ViewToolbarMessage.SettledNewView({ outcome: { _tag: "Accepted", request: retry } }))
		expect(s.model.naming).toBe(false)
		expect(s.model.saving).toBe(null)
	})

	it("changes no saved view while views are locked", () => {
		const s = Story.start(ViewToolbar, props({ view: { ...base, layout: "board" }, locked: "Views are locked" }))
		s.send(ViewToolbarMessage.ClickedSaveView())
		s.send(ViewToolbarMessage.SubmittedNewView({ label: "X" }))
		s.send(ViewToolbarMessage.ClickedDeleteView({ view: "open" }))
		expect(s.current.emitted).toEqual([])
	})

	it("opens the field editor only with editFields", () => {
		const s = Story.start(ViewToolbar, props())
		s.send(ViewToolbarMessage.PickedEditField({ key: null }))
		expect(s.current.emitted).toEqual([])
		const t = Story.start(ViewToolbar, props({ can: ["editFields"] }))
		t.send(ViewToolbarMessage.PickedEditField({ key: null }))
		t.emitted(ViewToolbarEvents.RequestedEditField({ key: null }))
		t.send(ViewToolbarMessage.PickedEditField({ key: "stage" }))
		t.emitted(ViewToolbarEvents.RequestedEditField({ key: "stage" }))
		t.send(ViewToolbarMessage.PickedEditField({ key: "nope" }))
		expect(t.current.emitted).toEqual([])
	})
})

describe("ViewToolbar's sort stack", () => {
	const sorted: View = {
		...base,
		sort: [
			{ key: "close", direction: "asc" },
			{ key: "value", direction: "desc" },
		],
	}
	it("adds levels, changes one, moves one up and removes one", () => {
		const s = Story.start(ViewToolbar, props())
		s.send(ViewToolbarMessage.PickedAddSort({ key: "value" }))
		s.emitted(requested({ ...base, sort: [...base.sort, { key: "value", direction: "asc" }] }))
		// a field already sorting isn't added twice
		s.send(ViewToolbarMessage.PickedAddSort({ key: "close" }))
		expect(s.current.emitted).toEqual([])
		const t = Story.start(ViewToolbar, props({ view: sorted }))
		t.send(ViewToolbarMessage.ChangedSortDirection({ index: 1, direction: "asc" }))
		t.emitted(requested({ ...sorted, sort: [sorted.sort[0]!, { key: "value", direction: "asc" }] }))
		t.send(ViewToolbarMessage.ClickedMoveSortUp({ index: 1 }))
		t.emitted(requested({ ...sorted, sort: [sorted.sort[1]!, sorted.sort[0]!] }))
		t.send(ViewToolbarMessage.ClickedMoveSortUp({ index: 0 }))
		expect(t.current.emitted).toEqual([])
		t.send(ViewToolbarMessage.ClickedRemoveSort({ index: 0 }))
		t.emitted(requested({ ...sorted, sort: [sorted.sort[1]!] }))
	})

	it("swaps a level's field, and a field already in the stack moves there", () => {
		const t = Story.start(ViewToolbar, props({ view: sorted }))
		t.send(ViewToolbarMessage.ChangedSortField({ index: 1, key: "fit" }))
		t.emitted(requested({ ...sorted, sort: [sorted.sort[0]!, { key: "fit", direction: "desc" }] }))
		t.send(ViewToolbarMessage.ChangedSortField({ index: 1, key: "close" }))
		t.emitted(requested({ ...sorted, sort: [{ key: "close", direction: "desc" }] }))
	})
})

describe("ViewToolbar manages saved views", () => {
	it("renames in place: Enter keeps the name, Escape and an empty name keep the old one", () => {
		const s = Story.start(ViewToolbar, props())
		// the name field takes focus, and the tab gets it back after
		const focused = () => s.resolve(HtmlCommand.Focus, { found: true })
		s.send(ViewToolbarMessage.ClickedRenameView({ view: "open" }))
		focused()
		expect(s.model.renaming).toBe("open")
		expect(s.model.rename).toBe("Open deals")
		s.send(ViewToolbarMessage.UpdatedRename({ name: "  Closing soon " })).send(ViewToolbarMessage.SubmittedRename({}))
		s.emitted(ViewToolbarEvents.RequestedRenameView({ view: "open", label: "Closing soon" }))
		focused()
		expect(s.model.renaming).toBe(null)
		s.send(ViewToolbarMessage.ClickedRenameView({ view: "open" }))
		focused()
		s.send(ViewToolbarMessage.UpdatedRename({ name: "Nope" })).send(ViewToolbarMessage.CancelledRename())
		focused()
		s.send(ViewToolbarMessage.ClickedRenameView({ view: "open" }))
		focused()
		s.send(ViewToolbarMessage.UpdatedRename({ name: "  " })).send(ViewToolbarMessage.SubmittedRename({}))
		focused()
		expect(s.current.emitted).toEqual([])
		// an agent names the view and the name at once
		s.send(ViewToolbarMessage.SubmittedRename({ view: "all", label: "Everything" }))
		s.emitted(ViewToolbarEvents.RequestedRenameView({ view: "all", label: "Everything" }))
	})

	it("suggests a new view's name from what it shows, never one in use", () => {
		const won = (op: "is" | "isNot", value: ReadonlyArray<string>) => defaultView("table", { filter: { match: "all", conditions: [{ key: "stage", op, value }, { key: "company", op: "is", value: ["c1"] }] } })
		expect(suggestViewName(fields, won("is", ["won"]))).toBe("Won · Kestrel Robotics")
		expect(suggestViewName(fields, won("is", ["lead", "won"]), ["Lead, Won · Kestrel Robotics"])).toBe("Lead, Won · Kestrel Robotics 2")
		expect(suggestViewName(fields, won("isNot", ["won"]))).toBe("Kestrel Robotics")
		expect(suggestViewName(fields, defaultView("board", { groupBy: "stage" }))).toBe("Stage")
		expect(suggestViewName(fields, defaultView("board"))).toBe("Board")
	})

	it("opens Save as new with the suggested name", () => {
		const s = Story.start(ViewToolbar, props({ view: { ...base, filter: { match: "all", conditions: [{ key: "stage", op: "is", value: ["won"] }] } } }))
		s.send(ViewToolbarMessage.ToggledSaveAs({ open: true }))
		// the name field takes focus, its suggested name selected
		s.resolve(HtmlCommand.Focus, { found: true })
		s.resolve(HtmlCommand.Select, { found: true })
		s.send(ViewToolbarMessage.SubmittedNewView({}))
		s.emitted(ViewToolbarEvents.RequestedSaveView({ view: null, label: "Won", config: viewOf({ ...base, filter: { match: "all", conditions: [{ key: "stage", op: "is", value: ["won"] }] } }) }))
	})

	it("duplicates under a free name: the shown view with its changes, another as saved", () => {
		expect(copyName("Open deals", ["Open deals"])).toBe("Open deals copy")
		expect(copyName("Open deals", ["Open deals", "open deals copy"])).toBe("Open deals copy 2")
		const changed: View = { ...base, layout: "board" }
		const s = Story.start(ViewToolbar, props({ view: changed }))
		s.send(ViewToolbarMessage.ClickedDuplicateView({ view: "open" }))
		s.emitted(ViewToolbarEvents.RequestedSaveView({ view: null, label: "Open deals copy", config: viewOf(changed) }))
		s.send(ViewToolbarMessage.ClickedDuplicateView({ view: "all" }))
		s.emitted(ViewToolbarEvents.RequestedSaveView({ view: null, label: "All deals copy", config: viewOf(views[0]!.view) }))
	})

	it("shares and makes private only with shareViews", () => {
		const s = Story.start(ViewToolbar, props())
		s.send(ViewToolbarMessage.ClickedShareView({ view: "open", shared: true }))
		expect(s.current.emitted).toEqual([])
		const t = Story.start(ViewToolbar, props({ can: ["shareViews"] }))
		t.send(ViewToolbarMessage.ClickedShareView({ view: "open", shared: true }))
		t.emitted(ViewToolbarEvents.RequestedShareView({ view: "open", shared: true }))
		// already shared: nothing to ask
		t.send(ViewToolbarMessage.ClickedShareView({ view: "all", shared: true }))
		expect(t.current.emitted).toEqual([])
		t.send(ViewToolbarMessage.ClickedShareView({ view: "all", shared: false }))
		t.emitted(ViewToolbarEvents.RequestedShareView({ view: "all", shared: false }))
	})

	it("marks a view with an icon and a color, and takes them off", () => {
		const s = Story.start(ViewToolbar, props())
		// only the shown view's picker opens
		s.send(ViewToolbarMessage.PickedMarkView({ view: "all" }))
		expect(s.model.marking ?? null).toBe(null)
		s.send(ViewToolbarMessage.PickedMarkView({ view: "open" }))
		expect(s.model.marking).toBe("open")
		s.send(ViewToolbarMessage.ChangedViewMark({ view: "open", mark: { icon: "flag", tone: null } }))
		s.emitted(ViewToolbarEvents.RequestedMarkView({ view: "open", mark: { icon: "flag", tone: null } }))
		// while the app saves, the picker shows the icon just picked, so a color keeps it
		expect(s.model.marked).toEqual({ icon: "flag", tone: null })
		s.send(ViewToolbarMessage.ChangedViewMark({ view: "open", mark: { icon: "flag", tone: "red" } }))
		s.emitted(ViewToolbarEvents.RequestedMarkView({ view: "open", mark: { icon: "flag", tone: "red" } }))
		s.send(ViewToolbarMessage.ToggledMarkPanel({ open: false }))
		expect(s.model.marking).toBe(null)
		// the mark it already wears asks for nothing
		const marked = views.map((v) => (v.id === "open" ? markView(v, { icon: "flag", tone: "red" }) : v))
		const t = Story.start(ViewToolbar, props({ views: marked }))
		t.send(ViewToolbarMessage.ChangedViewMark({ view: "open", mark: { icon: "flag", tone: "red" } }))
		expect(t.current.emitted).toEqual([])
		expect(markOf(marked[1]!)).toEqual({ icon: "flag", tone: "red" })
		expect(markView(marked[1]!, { icon: null, tone: null })).toEqual(views[1])
		// locked views keep their marks
		const u = Story.start(ViewToolbar, props({ locked: "Views are locked" }))
		u.send(ViewToolbarMessage.PickedMarkView({ view: "open" }))
		u.send(ViewToolbarMessage.ChangedViewMark({ view: "open", mark: { icon: "star", tone: null } }))
		expect(u.current.emitted).toEqual([])
		expect(u.model.marking ?? null).toBe(null)
	})

	it("asks before deleting from the menu", () => {
		const s = Story.start(ViewToolbar, props())
		s.send(ViewToolbarMessage.PickedDeleteView({ view: "open" }))
		expect(s.model.deleting).toBe("open")
		expect(s.current.emitted).toEqual([])
		s.send(ViewToolbarMessage.ClickedKeepView())
		expect(s.model.deleting).toBe(null)
		s.send(ViewToolbarMessage.PickedDeleteView({ view: "open" })).send(ViewToolbarMessage.ClickedDeleteView({ view: "open" }))
		s.emitted(ViewToolbarEvents.RequestedDeleteView({ view: "open" }))
		expect(s.model.deleting).toBe(null)
	})

	it("renames, duplicates, shares and deletes nothing while locked", () => {
		const s = Story.start(ViewToolbar, props({ locked: "Views are locked", can: ["shareViews"] }))
		s.send(ViewToolbarMessage.ClickedRenameView({ view: "open" }))
		s.send(ViewToolbarMessage.SubmittedRename({ view: "open", label: "X" }))
		s.send(ViewToolbarMessage.ClickedDuplicateView({ view: "open" }))
		s.send(ViewToolbarMessage.ClickedShareView({ view: "open", shared: true }))
		s.send(ViewToolbarMessage.PickedDeleteView({ view: "open" }))
		expect(s.current.emitted).toEqual([])
		expect(s.model.renaming).toBe(null)
		expect(s.model.deleting).toBe(null)
	})
})

// --- the agent contract, mounted --------------------------------------------------------------------

const PageMessage = UiSchema.TaggedEnum({
	RequestedViewPage: { view: View },
	SavedViewPage: { view: Schema.NullOr(Schema.String) },
	SelectedViewPage: { view: Schema.String },
})

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({ active: Schema.String }),
	model: Schema.Struct({ view: View, active: Schema.String, saved: Schema.Array(Schema.String) }),
	message: PageMessage,
}).make({
	init: ($) => ({ view: views.find((v) => v.id === $.props.active)!.view, active: $.props.active, saved: [] }),
	update: {
		RequestedViewPage: ($, { view }) => $.evolve({ view }),
		SavedViewPage: ($, { view }) => $.evolve({ saved: (s) => [...s, view ?? "new"] }),
		SelectedViewPage: ($, { view }) =>
			$.evolve({ active: view, view: views.find((v) => v.id === view)?.view ?? $.model.view }),
	},
	view: (h, model) =>
		h.div.children(
			ViewToolbar(h, {
				props: props({ view: model.view, active: model.active, count: { shown: 3, total: 12 } }),
				onEmit: {
					RequestedView: ({ view }) => PageMessage.RequestedViewPage({ view }),
					RequestedSelectView: ({ view }) => PageMessage.SelectedViewPage({ view }),
					RequestedSaveView: ({ view }) => PageMessage.SavedViewPage({ view }),
					RequestedDeleteView: () => undefined,
					RequestedRenameView: () => undefined,
					RequestedShareView: () => undefined,
					RequestedMarkView: () => undefined,
					RequestedEditField: () => undefined,
					RequestedMakeDefault: () => undefined,
				},
			}),
			h.output.children(`saved=${model.saved.join("|")} layout=${model.view.layout}`),
		),
})

const run = <A, E>(effect: Effect.Effect<A, E, TestHost.TestHost | Scope.Scope>) =>
	Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

const setup = (active: string) =>
	Effect.gen(function* () {
		const registry = Agent.makeRegistry()
		const tools = makeTools({
			registry,
			allow: { actions: ["ViewToolbar.*", "FilterBar.*"] },
			policy: { decide: (step) => Effect.succeed(step.consequential ? "refuse" : "allow") },
		})
		const tool = (name: string) => (input: { readonly [key: string]: Agent.Json }) =>
			Effect.promise(() =>
				tools.find((t) => t.name === name)!.execute(input, new AbortController().signal),
			) as Effect.Effect<any>
		const root = yield* TestHost.mount(Page, { active }).pipe(Effect.provide(Layer.succeed(Agent.AgentRegistry, registry)))
		yield* TestHost.settle
		return { tool, root }
	})

describe("ViewToolbar's agent contract", () => {
	it("changes parts of the view, checked against the fields, and sees it unsaved", () =>
		run(
			Effect.gen(function* () {
				const { tool } = yield* setup("open")
				const bad = yield* tool("page_act")({
					steps: [{ id: "view:Deals", action: "RequestedView", input: { view: { groupBy: "value" } } }],
				})
				expect(bad.results[0].error).toContain("can't group")
				const ok = yield* tool("page_act")({
					steps: [
						{
							id: "view:Deals",
							action: "RequestedView",
							input: { view: { layout: "board", groupBy: "stage", sort: [{ key: "value", direction: "desc" }] } },
						},
					],
				})
				expect(ok.results[0].after.view.layout).toBe("board")
				expect(ok.results[0].after.view.groupBy).toBe("stage")
				expect(ok.results[0].after.sort).toEqual(["Value descending"])
				expect(ok.results[0].after.unsaved).toBe(true)
			}),
		))

	it("saves a personal view at once, but a shared one waits for a person", () =>
		run(
			Effect.gen(function* () {
				const mine = yield* setup("open")
				yield* mine.tool("page_act")({ steps: [{ id: "view:Deals", action: "PickedLayout", input: { layout: "table" } }] })
				yield* mine.tool("page_act")({ steps: [{ id: "view:Deals", action: "ClickedSaveView", input: {} }] })
				yield* TestHost.settle
				expect(mine.root.text()).toContain("saved=open")
				const shared = yield* setup("all")
				yield* shared.tool("page_act")({ steps: [{ id: "view:Deals", action: "PickedLayout", input: { layout: "list" } }] })
				const refused = yield* shared.tool("page_act")({
					steps: [{ id: "view:Deals", action: "ClickedSaveView", input: {}, target: { view: "all" } }],
				})
				expect(refused.results[0].error).toContain("needs a person to confirm")
			}),
		))
})

describe("ViewToolbar on the server", () => {
	it("renders the tabs, the layout switcher, the menus and the count", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Page, { active: "open" }))
		expect(html).toContain('aria-label="Deals views"')
		expect(html).toContain('aria-current="true"')
		expect(html).toContain('aria-label="Layout"')
		expect(html).toContain("Sort: Close date ↑")
		expect(html).toContain("Fields")
		expect(html).toContain("3 of 12")
		expect(html).toContain('aria-label="Stage is not Won: edit filter"')
	})
})
