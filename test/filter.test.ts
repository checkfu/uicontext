import { UiSchema } from "effect/ui"
import { Html, HtmlServer } from "effect/ui/html"
import { Locator, Story, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import * as Agent from "../src/agent/Agent.ts"
import { makeTools } from "../src/agent/AgentPage.ts"
import {
	describeCondition,
	describeFilter,
	Filter,
	FilterBar,
	FilterBarEvents,
	FilterBarMessage,
	type FilterBarProps,
	filterItems,
	matches,
	type SavedView,
} from "../src/Filter.ts"
import { viewOf } from "../src/domain/Record.ts"
import { arrangeChoices, choiceCounts, countWith, datePresets, findChoices, presetOf, typedDate, withoutCondition } from "../src/FilterValues.core.ts"
import { operatorLabel, operatorsOf } from "../src/ViewToolbar.core.ts"
import type { Item, Property } from "../src/Property.ts"

// K-FILTER: the matcher on plain data, the bar's events, and its agent contract.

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
	{ key: "due", label: "Due", kind: "date" },
	{ key: "flagged", label: "Flagged", kind: "checkbox" },
]

const item = (n: number, values: Item["values"]): Item => ({ id: `i${n}`, title: `Task ${n}`, values })

const items = [
	item(1, { status: "todo", labels: ["bug"], estimate: 1, due: "2026-12-01", flagged: true }),
	item(2, { status: "done", labels: ["docs"], estimate: 5, due: "2026-12-10", flagged: false }),
	item(3, { status: "todo", labels: [], estimate: null, due: null, flagged: false }),
]

const ids = (filter: Filter) => filterItems(items, filter, properties).map((i) => i.id)

describe("matches", () => {
	it("filters by choices, lists, numbers, dates, checkboxes and the title", () => {
		expect(ids({ match: "all", conditions: [{ key: "status", op: "is", value: ["todo"] }] })).toEqual(["i1", "i3"])
		expect(ids({ match: "all", conditions: [{ key: "status", op: "isNot", value: ["todo"] }] })).toEqual(["i2"])
		expect(ids({ match: "all", conditions: [{ key: "labels", op: "hasNone", value: ["bug"] }] })).toEqual(["i2", "i3"])
		expect(ids({ match: "all", conditions: [{ key: "estimate", op: "gte", value: 2 }] })).toEqual(["i2"])
		expect(ids({ match: "all", conditions: [{ key: "estimate", op: "isEmpty", value: null }] })).toEqual(["i3"])
		expect(ids({ match: "all", conditions: [{ key: "due", op: "before", value: "2026-12-05" }] })).toEqual(["i1"])
		expect(ids({ match: "all", conditions: [{ key: "flagged", op: "is", value: true }] })).toEqual(["i1"])
		expect(ids({ match: "all", conditions: [{ key: "title", op: "contains", value: "task 2" }] })).toEqual(["i2"])
	})

	it("combines with all or any, and ignores conditions still waiting for a value", () => {
		const both = [
			{ key: "status", op: "is" as const, value: ["done"] },
			{ key: "flagged", op: "is" as const, value: true },
		]
		expect(ids({ match: "all", conditions: both })).toEqual([])
		expect(ids({ match: "any", conditions: both })).toEqual(["i1", "i2"])
		expect(ids({ match: "all", conditions: [{ key: "status", op: "is", value: [] }] })).toEqual(["i1", "i2", "i3"])
		expect(
			matches(items[0]!, { match: "all", conditions: [{ key: "nope", op: "is", value: ["x"] }] }, properties),
		).toBe(true)
	})

	it("counts a group as one condition, with its own all or any", () => {
		// Todo, and (flagged or estimate 5 or more)
		const filter: Filter = {
			match: "all",
			conditions: [{ key: "status", op: "is", value: ["todo"] }],
			groups: [
				{
					match: "any",
					conditions: [
						{ key: "flagged", op: "is", value: true },
						{ key: "estimate", op: "gte", value: 5 },
					],
				},
			],
		}
		expect(ids(filter)).toEqual(["i1"])
		expect(ids({ ...filter, match: "any" })).toEqual(["i1", "i2", "i3"])
		// a group with nothing to test filters nothing, as an empty condition doesn't
		expect(ids({ match: "all", conditions: [], groups: [{ match: "all", conditions: [] }] })).toEqual(["i1", "i2", "i3"])
		expect(describeFilter(properties, filter)).toEqual(["Status is Todo", "any of: Flagged is checked; Estimate ≥ 5"])
	})

	it("describes a condition in words", () => {
		expect(describeCondition(properties[0]!, { key: "status", op: "is", value: ["todo", "done"] })).toBe(
			"Status is any of Todo, Done",
		)
		// picked out of order, read in the field's order
		expect(describeCondition(properties[0]!, { key: "status", op: "is", value: ["done", "todo"] })).toBe("Status is any of Todo, Done")
		expect(describeCondition(properties[2]!, { key: "estimate", op: "isEmpty", value: null })).toBe("Estimate is empty")
	})
})

const views: ReadonlyArray<SavedView> = [
	{ id: "all", label: "All", view: viewOf({ filter: { conditions: [], match: "all" } }), shared: true },
	{ id: "mine", label: "Mine", view: viewOf({ filter: { conditions: [{ key: "status", op: "is", value: ["todo"] }], match: "all" } }) },
]

const props = (extra: Partial<FilterBarProps> = {}): FilterBarProps => ({
	label: "Tasks",
	properties,
	filter: views[1]!.view.filter,
	views,
	view: "mine",
	...extra,
})

describe("FilterBar logic", () => {
	it("adds a condition with the property's default and opens it", () => {
		const s = Story.start(FilterBar, props())
		s.send(FilterBarMessage.AddedCondition({ key: "estimate" }))
		s.emitted(
			FilterBarEvents.RequestedChangeFilter({
				filter: {
					match: "all",
					conditions: [
						{ key: "status", op: "is", value: ["todo"] },
						{ key: "estimate", op: "is", value: null },
					],
				},
			}),
		)
		expect(s.model.open).toBe("1")
	})

	it("adds a group, fills it, switches its match, and drops it when it empties", () => {
		const s = Story.start(FilterBar, props())
		s.send(FilterBarMessage.AddedGroup())
		const top = { match: "all" as const, conditions: [{ key: "status", op: "is" as const, value: ["todo"] }] }
		s.emitted(FilterBarEvents.RequestedChangeFilter({ filter: { ...top, groups: [{ match: "any", conditions: [] }] } }))
		// the group's field picker opens next
		expect(s.model.open).toBe("gadd0")
		const empty = Story.start(FilterBar, props({ filter: { ...top, groups: [{ match: "any", conditions: [] }] } }))
		empty.send(FilterBarMessage.AddedCondition({ key: "flagged", group: 0 }))
		empty.emitted(
			FilterBarEvents.RequestedChangeFilter({
				filter: { ...top, groups: [{ match: "any", conditions: [{ key: "flagged", op: "is", value: true }] }] },
			}),
		)
		expect(empty.model.open).toBe("g0:0")
		const one = { ...top, groups: [{ match: "any" as const, conditions: [{ key: "flagged", op: "is" as const, value: true }] }] }
		const bar = Story.start(FilterBar, props({ filter: one }))
		bar.send(FilterBarMessage.ChangedValue({ index: 0, value: false, group: 0 }))
		bar.emitted(
			FilterBarEvents.RequestedChangeFilter({
				filter: { ...top, groups: [{ match: "any", conditions: [{ key: "flagged", op: "is", value: false }] }] },
			}),
		)
		bar.send(FilterBarMessage.ChangedMatch({ match: "all", group: 0 }))
		bar.emitted(FilterBarEvents.RequestedChangeFilter({ filter: { ...top, groups: [{ ...one.groups[0]!, match: "all" }] } }))
		// removing a group's last condition removes the group
		bar.send(FilterBarMessage.RemovedCondition({ index: 0, group: 0 }))
		bar.emitted(FilterBarEvents.RequestedChangeFilter({ filter: top }))
		bar.send(FilterBarMessage.RemovedGroup({ group: 0 }))
		bar.emitted(FilterBarEvents.RequestedChangeFilter({ filter: top }))
		bar.send(FilterBarMessage.ClearedFilter())
		bar.emitted(FilterBarEvents.RequestedChangeFilter({ filter: { match: "all", conditions: [] } }))
	})

	it("ticks a choice, changes the operator, and removes a condition", () => {
		const s = Story.start(FilterBar, props())
		s.send(FilterBarMessage.ToggledChoice({ index: 0, choice: "done", on: true }))
		s.emitted(
			FilterBarEvents.RequestedChangeFilter({
				filter: { match: "all", conditions: [{ key: "status", op: "is", value: ["todo", "done"] }] },
			}),
		)
		s.send(FilterBarMessage.ChangedOperator({ index: 0, op: "isEmpty" }))
		s.emitted(
			FilterBarEvents.RequestedChangeFilter({
				filter: { match: "all", conditions: [{ key: "status", op: "isEmpty", value: ["todo"] }] },
			}),
		)
		s.send(FilterBarMessage.RemovedCondition({ index: 0 }))
		s.emitted(FilterBarEvents.RequestedChangeFilter({ filter: { match: "all", conditions: [] } }))
	})

	it("saves to the view, saves as a new one, and resets", () => {
		const changed: Filter = { match: "any", conditions: [{ key: "flagged", op: "is", value: true }] }
		const s = Story.start(FilterBar, props({ filter: changed }))
		s.send(FilterBarMessage.ClickedSaveView())
		s.emitted(FilterBarEvents.RequestedSaveView({ view: "mine", label: "Mine", config: viewOf({ filter: changed }) }))
		s.send(FilterBarMessage.UpdatedViewName({ name: " Flagged " })).send(FilterBarMessage.SubmittedNewView({}))
		s.emitted(FilterBarEvents.RequestedSaveView({ view: null, label: "Flagged", config: viewOf({ filter: changed }) }))
		s.send(FilterBarMessage.ClickedResetView())
		s.emitted(FilterBarEvents.RequestedChangeFilter({ filter: views[1]!.view.filter }))
	})

	it("saves the whole view: current with this filter", () => {
		const changed: Filter = { match: "all", conditions: [{ key: "flagged", op: "is", value: true }] }
		const current = { layout: "board" as const, groupBy: "status", sort: [{ key: "due", direction: "asc" as const }] }
		const s = Story.start(FilterBar, props({ filter: changed, current }))
		s.send(FilterBarMessage.ClickedSaveView())
		s.emitted(
			FilterBarEvents.RequestedSaveView({
				view: "mine",
				label: "Mine",
				config: viewOf({ ...current, filter: changed }),
			}),
		)
		s.send(FilterBarMessage.SubmittedNewView({ label: "Flagged board" }))
		s.emitted(
			FilterBarEvents.RequestedSaveView({
				view: null,
				label: "Flagged board",
				config: viewOf({ ...current, filter: changed }),
			}),
		)
	})

	it("counts the rest of the view as unsaved changes when it's passed as current", () => {
		const mine = views[1]!
		const html = (p: FilterBarProps) =>
			Effect.runPromise(
				HtmlServer.renderToHtml(
					Html.component({ name: "Bar", model: Schema.Struct({}), message: Schema.Never }).make({
						init: () => ({}),
						update: ($) => $.model,
						view: (h) =>
							FilterBar(h, {
								props: p,
								onEmit: {
									RequestedChangeFilter: () => undefined,
									RequestedSelectView: () => undefined,
									RequestedSaveView: () => undefined,
									RequestedDeleteView: () => undefined,
								},
							}),
					}),
					{},
				),
			).then((r) => r.html)
		return Promise.all([
			html(props({ current: mine.view })),
			html(props({ current: { ...mine.view, layout: "board" } })),
			html(props({ current: { ...mine.view, sort: [{ key: "due", direction: "desc" }] } })),
		]).then(([unchanged, relaid, resorted]) => {
			expect(unchanged).not.toContain("unsaved changes")
			expect(relaid).toContain("unsaved changes")
			expect(resorted).toContain("unsaved changes")
		})
	})

	it("edits values of the new kinds: stars, linked records, and computed fields by their result", () =>
		Effect.runPromise(
			HtmlServer.renderToHtml(
				Html.component({ name: "Kinds", model: Schema.Struct({}), message: Schema.Never }).make({
					init: () => ({}),
					update: ($) => $.model,
					view: (h) =>
						h.div.children(
							...(
								[
									[{ key: "fit", label: "Fit", kind: "rating", max: 5 }, { key: "fit", op: "gte", value: 3 }],
									[
										{
											key: "company",
											label: "Company",
											kind: "relation",
											options: [
												{ value: "c1", label: "Northwind Labs" },
												{ value: "c2", label: "Bluefin Freight" },
											],
										},
										{ key: "company", op: "hasAny", value: ["c1"] },
									],
									[{ key: "email", label: "Email", kind: "email" }, { key: "email", op: "contains", value: null }],
									[{ key: "files", label: "Files", kind: "attachment" }, { key: "files", op: "contains", value: null }],
									[
										{ key: "weighted", label: "Weighted", kind: "formula", formula: "x", result: "number" },
										{ key: "weighted", op: "gt", value: 1000 },
									],
								] as const
							).map(([field, condition], i) =>
								FilterBar(h, {
									key: String(i),
									props: {
										label: field.label,
										properties: [field as Property],
										filter: { match: "all", conditions: [condition] },
									},
									onEmit: {
										RequestedChangeFilter: () => undefined,
										RequestedSelectView: () => undefined,
										RequestedSaveView: () => undefined,
										RequestedDeleteView: () => undefined,
									},
								}),
							),
						),
				}),
				{},
			),
		).then(({ html }) => {
			expect(html).toContain("Fit stars</legend>")
			expect(html).toContain('type="radio"')
			expect(html).toContain("Northwind Labs")
			expect(html).toContain("Bluefin Freight")
			expect(html).toContain('type="email"')
			expect(html).toContain('placeholder="File name"')
			expect(html).toContain('aria-label="Weighted &gt; 1,000: edit filter"')
		}))

	it("changes nothing in views while they're locked", () => {
		const s = Story.start(FilterBar, props({ locked: "Views are locked" }))
		s.send(FilterBarMessage.ClickedSaveView())
		s.send(FilterBarMessage.SubmittedNewView({ label: "X" }))
		s.send(FilterBarMessage.ClickedDeleteView({ view: "mine" }))
		expect(s.current.emitted).toEqual([])
	})
})

const PageMessage = UiSchema.TaggedEnum({
	ChangedFilterPage: { filter: Filter },
	SavedViewPage: { view: Schema.NullOr(Schema.String) },
})

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({ view: Schema.String }),
	model: Schema.Struct({ filter: Filter, saved: Schema.Array(Schema.String) }),
	message: PageMessage,
}).make({
	init: ($) => ({ filter: views.find((v) => v.id === $.props.view)!.view.filter, saved: [] }),
	update: {
		ChangedFilterPage: ($, { filter }) => $.evolve({ filter }),
		SavedViewPage: ($, { view }) => $.evolve({ saved: (s) => [...s, view ?? "new"] }),
	},
	view: (h, model) =>
		h.div.children(
			FilterBar(h, {
				props: props({ filter: model.filter, view: h.props.view }),
				onEmit: {
					RequestedChangeFilter: ({ filter }) => PageMessage.ChangedFilterPage({ filter }),
					RequestedSelectView: () => undefined,
					RequestedSaveView: ({ view }) => PageMessage.SavedViewPage({ view }),
					RequestedDeleteView: () => undefined,
				},
			}),
			h.output.children(`saved=${model.saved.join("|")}`),
		),
})

const run = <A, E>(effect: Effect.Effect<A, E, TestHost.TestHost | Scope.Scope>) =>
	Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

const setup = (view: string) =>
	Effect.gen(function* () {
		const registry = Agent.makeRegistry()
		const tools = makeTools({
			registry,
			allow: { actions: ["FilterBar.*"] },
			policy: { decide: (step) => Effect.succeed(step.consequential ? "refuse" : "allow") },
		})
		const tool = (name: string) => (input: { readonly [key: string]: Agent.Json }) =>
			Effect.promise(() =>
				tools.find((t) => t.name === name)!.execute(input, new AbortController().signal),
			) as Effect.Effect<any>
		const root = yield* TestHost.mount(Page, { view }).pipe(
			Effect.provide(Layer.succeed(Agent.AgentRegistry, registry)),
		)
		yield* TestHost.settle
		return { tool, root }
	})

describe("FilterBar's agent contract", () => {
	it("sets a whole filter, checked against each field's operators", () =>
		run(
			Effect.gen(function* () {
				const { tool } = yield* setup("mine")
				const bad = yield* tool("page_act")({
					steps: [
						{
							id: "filter:Tasks",
							action: "UpdatedFilter",
							input: { filter: { match: "all", conditions: [{ key: "estimate", op: "hasAny", value: ["1"] }] } },
						},
					],
				})
				expect(bad.results[0].error).toContain("Estimate takes")
				const ok = yield* tool("page_act")({
					steps: [
						{
							id: "filter:Tasks",
							action: "UpdatedFilter",
							input: { filter: { match: "all", conditions: [{ key: "estimate", op: "gt", value: 2 }] } },
						},
					],
				})
				expect(ok.results[0].after.described).toEqual(["Estimate > 2"])
				expect(ok.results[0].after.unsaved).toBe(true)
			}),
		))

	it("saves a personal view at once, but a shared one waits for a person", () =>
		run(
			Effect.gen(function* () {
				const mine = yield* setup("mine")
				yield* mine.tool("page_act")({
					steps: [{ id: "filter:Tasks", action: "AddedCondition", input: { key: "flagged" } }],
				})
				yield* mine.tool("page_act")({ steps: [{ id: "filter:Tasks", action: "ClickedSaveView", input: {} }] })
				yield* TestHost.settle
				expect(mine.root.text()).toContain("saved=mine")
				const shared = yield* setup("all")
				yield* shared.tool("page_act")({
					steps: [{ id: "filter:Tasks", action: "AddedCondition", input: { key: "flagged" } }],
				})
				const refused = yield* shared.tool("page_act")({
					steps: [{ id: "filter:Tasks", action: "ClickedSaveView", input: {}, target: { view: "all" } }],
				})
				expect(refused.results[0].error).toContain("needs a person to confirm")
			}),
		))
})

describe("value lists", () => {
	const status = properties[0]!
	const labels = properties[1]!

	it("counts each choice among the records the rest of the filter lets through", () => {
		const filter: Filter = {
			match: "all",
			conditions: [
				{ key: "status", op: "is", value: ["todo"] },
				{ key: "flagged", op: "is", value: false },
			],
		}
		const others = withoutCondition(filter, { index: 0 })
		expect(others.conditions).toEqual([{ key: "flagged", op: "is", value: false }])
		expect([...choiceCounts(items, status, others, properties)]).toEqual([["done", 1], ["todo", 1]])
		expect([...choiceCounts(items, labels, { match: "all", conditions: [] }, properties)]).toEqual([["bug", 1], ["docs", 1]])
		const grouped: Filter = { match: "all", conditions: [], groups: [{ match: "any", conditions: [{ key: "flagged", op: "is", value: true }] }] }
		expect(withoutCondition(grouped, { index: 0, group: 0 }).groups).toEqual([{ match: "any", conditions: [] }])
	})

	it("pins the picked choices first, folds those with no records, and finds by label", () => {
		const options = [
			{ value: "todo", label: "Todo" },
			{ value: "doing", label: "In progress" },
			{ value: "done", label: "Done" },
		]
		const counts = new Map([["todo", 3], ["done", 0]])
		const list = arrangeChoices(options, ["done"], counts)
		expect(list.pinned.map((o) => o.value)).toEqual(["done"])
		expect(list.matching.map((o) => o.value)).toEqual(["todo"])
		expect(list.empty.map((o) => o.value)).toEqual(["doing"])
		// without counts nothing folds
		expect(arrangeChoices(options, [], undefined).matching).toHaveLength(3)
		expect(arrangeChoices(options, [], undefined, "prog").matching.map((o) => o.value)).toEqual(["doing"])
	})

	it("reads an operator by how many choices are picked", () => {
		expect(operatorLabel(status, "is", ["todo"])).toBe("is")
		expect(operatorLabel(status, "is", ["todo", "done"])).toBe("is any of")
		expect(operatorLabel(status, "isNot", ["todo"])).toBe("is not")
		expect(operatorLabel(labels, "hasAny", ["bug"])).toBe("has")
		expect(operatorLabel(labels, "hasNone", ["bug"])).toBe("doesn't have")
		expect(operatorLabel(labels, "hasNone", ["bug", "docs"])).toBe("has none of")
		// "has all of" is offered once two are picked, or while it's the operator
		expect(operatorsOf(labels, { key: "labels", op: "hasAny", value: ["bug"] })).not.toContain("hasAll")
		expect(operatorsOf(labels, { key: "labels", op: "hasAny", value: ["bug", "docs"] })).toContain("hasAll")
		expect(operatorsOf(labels, { key: "labels", op: "hasAll", value: ["bug"] })).toContain("hasAll")
	})

	it("pins what the list held when it opened, and keeps it there while boxes are ticked", () => {
		const s = Story.start(FilterBar, props({ items }))
		s.send(FilterBarMessage.ToggledPopover({ popover: "0", open: true }))
		expect(s.model.pinned).toEqual(["todo"])
		s.send(FilterBarMessage.ToggledChoice({ index: 0, choice: "done", on: true }))
		s.emitted(FilterBarEvents.RequestedChangeFilter({ filter: { match: "all", conditions: [{ key: "status", op: "is", value: ["todo", "done"] }] } }))
		expect(s.model.pinned).toEqual(["todo"])
		s.send(FilterBarMessage.ToggledEmptyChoices({ shown: true }))
		expect(s.model.unfolded).toBe(true)
		s.send(FilterBarMessage.ToggledPopover({ popover: "0", open: true }))
		expect(s.model.unfolded).toBe(false)
	})

	it("shows each choice's count and a fold for those with none", async () => {
		const few = items.filter((i) => i.id !== "i2")
		const { html } = await Effect.runPromise(
			HtmlServer.renderToHtml(
				Html.component({ name: "Counted", model: Schema.Struct({}), message: Schema.Never }).make({
					init: () => ({}),
					update: ($) => $.model,
					view: (h) =>
						FilterBar(h, {
							props: { label: "Tasks", properties, items: few, filter: { match: "all", conditions: [{ key: "status", op: "is", value: [] }] } },
							onEmit: {
								RequestedChangeFilter: () => undefined,
								RequestedSelectView: () => undefined,
								RequestedSaveView: () => undefined,
								RequestedDeleteView: () => undefined,
							},
						}),
				}),
				{},
			),
		)
		expect(html).toMatch(/Todo<\/span><span[^>]*>2<\/span>/u)
		expect(html).not.toContain(">Done<")
		expect(html).toContain("Show 1 with no matches")
	})
})

describe("date quick picks and finding values", () => {
	const today = "2026-12-10"

	it("offers today, spans back from today and no date, each with how many it keeps", () => {
		const presets = datePresets(today)
		expect(presets.map((p) => [p.id, p.op, p.value])).toEqual([
			["today", "is", "2026-12-10"],
			["week", "after", "2026-12-03"],
			["month", "after", "2026-11-10"],
			["quarter", "after", "2026-09-10"],
			["year", "after", "2025-12-10"],
			["none", "isEmpty", null],
		])
		const none = { match: "all" as const, conditions: [] }
		const count = (id: string) => {
			const p = presets.find((x) => x.id === id)!
			return countWith(items, none, properties, { key: "due", op: p.op, value: p.value })
		}
		expect([count("today"), count("week"), count("month"), count("none")]).toEqual([1, 1, 2, 1])
		expect(presetOf(presets, { key: "due", op: "after", value: "2026-12-03" })?.id).toBe("week")
		expect(presetOf(presets, { key: "due", op: "isEmpty", value: null })?.id).toBe("none")
		expect(presetOf(presets, { key: "due", op: "after", value: "2026-12-04" })).toBeUndefined()
	})

	it("reads a typed date: words back from today keep what's after, a day keeps the operator", () => {
		expect(typedDate("10 days ago", "is", { today })).toEqual({ op: "after", value: "2026-11-30" })
		expect(typedDate("2026-12-01", "before", { today })).toEqual({ op: "before", value: "2026-12-01" })
		expect(typedDate("Dec 1", "isEmpty", { today, locale: "en-US" })).toEqual({ op: "is", value: "2026-12-01" })
		expect(typedDate("soon-ish", "is", { today })).toBeNull()
	})

	it("finds choices by name across fields, those starting with the words first", () => {
		const fields: ReadonlyArray<Property> = [
			...properties,
			{ key: "team", label: "Team", kind: "select", options: [{ value: "web", label: "Web" }, { value: "docs", label: "Docs site" }] },
		]
		expect(findChoices(fields, "do").map((f) => `${f.property.label} › ${f.option.label}`)).toEqual(["Status › Done", "Labels › Docs", "Team › Docs site", "Status › Todo"])
		expect(findChoices(fields, "")).toEqual([])
	})

	it("adds a found choice as a whole condition, picks a quick pick, and takes typed words", () => {
		const s = Story.start(FilterBar, props({ filter: { match: "all", conditions: [] } }))
		s.send(FilterBarMessage.AddedChoice({ key: "labels", choice: "bug" }))
		s.emitted(FilterBarEvents.RequestedChangeFilter({ filter: { match: "all", conditions: [{ key: "labels", op: "hasAny", value: ["bug"] }] } }))
		const dated = Story.start(FilterBar, props({ filter: { match: "all", conditions: [{ key: "due", op: "is", value: null }] } }))
		dated.send(FilterBarMessage.PickedCondition({ index: 0, op: "after", value: "2026-12-03" }))
		dated.emitted(FilterBarEvents.RequestedChangeFilter({ filter: { match: "all", conditions: [{ key: "due", op: "after", value: "2026-12-03" }] } }))
		dated.send(FilterBarMessage.UpdatedQuery({ query: "2 weeks ago" }))
		dated.send(FilterBarMessage.SubmittedDateText({ index: 0, today }))
		dated.emitted(FilterBarEvents.RequestedChangeFilter({ filter: { match: "all", conditions: [{ key: "due", op: "after", value: "2026-11-26" }] } }))
		expect(dated.model.query).toBe("")
	})
})

describe("the field menu", () => {
	it("opens ready to type, and Enter adds the first match", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Page, { view: "mine" })
				yield* TestHost.settle
				const find = root.all(Locator.attr("aria-label", "Find a field"))[0]!
				expect(find.attrs?.["autofocus"]).toBe("")
				Locator.fire(find, "input", { value: "estim" })
				yield* TestHost.settle
				Locator.fire(root.all(Locator.attr("aria-label", "Find a field"))[0]!, "keydown", { key: "Enter" })
				yield* TestHost.settle
				expect(root.query(Locator.attr("aria-label", "Remove filter: Estimate"))).toBeDefined()
			}),
		))
})

describe("FilterBar on the server", () => {
	it("renders a search landmark with views and condition chips", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Page, { view: "mine" }))
		expect(html).toContain('role="search"')
		expect(html).toContain('aria-current="true"')
		expect(html).toContain('aria-label="Status is Todo: edit filter"')
		expect(html).toContain("popovertarget=")
	})
})
