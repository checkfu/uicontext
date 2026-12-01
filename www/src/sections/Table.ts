import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Item, Outcome, type Property, Sort, Value } from "../../../src/kit/Property.ts"
import { Table } from "../../../src/kit/Table.ts"
import { sx } from "../../../src/Sx.ts"
import { color, radius } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"
import { editedRows, people } from "./List.ts"

// K-TABLE with two thousand rows: typed columns, an editable title, a computed column, and a
// column an agent fills. A pretend server answers each edit after a moment and refuses one rule
// (a negative budget); "Run agent" fills a cell after a pause.

const TableSectionMessage = UiSchema.TaggedEnum({
	RequestedEditTable: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	CompletedAnswerEditTable: {
		request: Schema.String,
		item: Schema.String,
		key: Schema.String,
		value: Value,
		refused: Schema.NullOr(Schema.String),
	},
	RequestedSortTable: { sort: Schema.NullOr(Sort) },
	RequestedCellActionTable: { item: Schema.String, key: Schema.String },
	CompletedAgentRun: { item: Schema.String, key: Schema.String },
	RequestedActionTable: { action: Schema.String, items: Schema.Array(Schema.String) },
	RequestedCreateTable: { group: Schema.optional(Schema.NullOr(Schema.String)) },
	ChoseTableGrouping: { group: Schema.String },
	ClickedTableLoading: {},
	ClickedTableReadOnly: {},
})

const AnswerEditTable = Command.make(
	"AnswerEditTable",
	{
		args: {
			request: Schema.String,
			item: Schema.String,
			key: Schema.String,
			value: Value,
			refused: Schema.NullOr(Schema.String),
		},
	},
	(args) => Effect.sleep("500 millis").pipe(Effect.as(TableSectionMessage.CompletedAnswerEditTable(args))),
)

const RunAgent = Command.make("RunAgent", { args: { item: Schema.String, key: Schema.String } }, (args) =>
	Effect.sleep("1400 millis").pipe(Effect.as(TableSectionMessage.CompletedAgentRun(args))),
)

const properties: ReadonlyArray<Property> = [
	{
		key: "stage",
		label: "Stage",
		kind: "select",
		options: [
			{ value: "idea", label: "Idea", tone: "gray" },
			{ value: "planned", label: "Planned", tone: "indigo" },
			{ value: "building", label: "Building", tone: "yellow" },
			{ value: "launched", label: "Launched", tone: "green" },
			{ value: "paused", label: "Paused", tone: "red" },
		],
	},
	{ key: "owner", label: "Owner", kind: "person", empty: "", options: people },
	{
		key: "tags",
		label: "Tags",
		kind: "multiSelect",
		options: [
			{ value: "web", label: "Web", tone: "blue" },
			{ value: "mobile", label: "Mobile", tone: "green" },
			{ value: "api", label: "API", tone: "orange" },
		],
	},
	{ key: "due", label: "Due", kind: "date" },
	{ key: "budget", label: "Budget", kind: "number" },
	{ key: "days", label: "Days left", kind: "number", readOnly: "Computed from Due" },
	{ key: "summary", label: "Summary", kind: "text" },
	{ key: "site", label: "Site", kind: "url" },
	{ key: "shipped", label: "Shipped", kind: "checkbox" },
]

const names = [
	"Checkout redesign",
	"Onboarding emails",
	"Search ranking",
	"Partner API",
	"Billing migration",
	"Mobile offline mode",
	"Status page",
	"Usage dashboard",
	"Data export",
]

const summaries = [
	"Rebuilds the checkout in three steps; the payment step is the risk.",
	"Five emails over two weeks, each tied to a setup step.",
	"Ranks by recency and team; needs an index rebuild.",
]

const rows = (count: number): ReadonlyArray<Item> =>
	Array.from({ length: count }, (_, i) => {
		const n = i + 1
		const kind = i % 6
		const summary =
			kind === 0 || kind === 3
				? { value: summaries[i % 3]!, cell: { setBy: { label: "Summary agent", agent: true } } }
				: kind === 1
					? { value: null, cell: { action: { id: "run", label: "Run agent" } } }
					: kind === 2
						? {
								value: summaries[(i + 1) % 3]!,
								cell: {
									setBy: { label: "Summary agent", agent: true },
									status: "outdated" as const,
									note: "Inputs changed",
								},
							}
						: kind === 4
							? {
									value: null,
									cell: { status: "error" as const, note: "No credits left", action: { id: "run", label: "Retry" } },
								}
							: { value: "Written by hand.", cell: { note: "Edited by a person: automatic runs skip this cell" } }
		return {
			id: `p${n}`,
			title: `${names[i % names.length]!}${i >= names.length ? ` ${Math.floor(i / names.length) + 1}` : ""}`,
			values: {
				stage: ["idea", "planned", "building", "launched", "paused"][(i * 3) % 5]!,
				owner: people[i % people.length]!.value,
				tags: [["web"], ["api", "web"], [], ["mobile"]][i % 4]!,
				due: `2026-12-${String((i % 28) + 1).padStart(2, "0")}`,
				budget: ((i * 37) % 90) * 500 + 1500,
				days: (i % 28) + 2,
				summary: summary.value,
				site: i % 3 === 0 ? `https://example.com/p/${n}` : null,
				shipped: i % 5 === 0,
			},
			cells: Object.fromEntries(
				[
					["summary", summary.cell],
					i % 7 === 0 && ["owner", { setBy: { label: "Imported from the CSV", agent: false } }],
					i === 3 && ["budget", { locked: "Only Ada can edit Budget" }],
				].filter((e) => e !== false),
			),
		}
	})

const tableItems = rows(2000)
const tableItemsById = new Map(tableItems.map((i) => [i.id, i]))
const tableRows = editedRows(tableItems)

/** The Model's `edited` with one row changed, starting from its current state; an unknown id changes nothing. */
const editRow = (
	model: { readonly edited: Readonly<Record<string, Item>>; readonly added: ReadonlyArray<Item> },
	item: string,
	change: (row: Item) => Item,
): Readonly<Record<string, Item>> => {
	const row = model.edited[item] ?? tableItemsById.get(item) ?? model.added.find((i) => i.id === item)
	return row === undefined ? model.edited : { ...model.edited, [item]: change(row) }
}

const styles = stylex.create({
	frame: {
		height: 460,
		overflow: "hidden",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
})

export const TableSection = Html.component({
	name: "TableSection",
	model: Schema.Struct({
		/** the rows the person changed, by id (added rows included); the rest come from the sample */
		edited: Schema.Record(Schema.String, Item),
		/** the rows the person added, after the sample's, as first made */
		added: Schema.Array(Item),
		outcomes: Schema.Array(Outcome),
		sort: Schema.NullOr(Sort),
		ran: Schema.String,
		loading: Schema.Boolean,
		readOnly: Schema.Boolean,
		group: Schema.String,
	}),
	message: TableSectionMessage,
}).make({
	init: () => ({ edited: {}, added: [], outcomes: [], sort: null, ran: "", loading: false, readOnly: false, group: "" }),
	update: {
		RequestedEditTable: ($, { request, item, key, value }) => {
			const refused = key === "budget" && typeof value === "number" && value < 0 ? "A budget can't be negative." : null
			return $.run(AnswerEditTable.make({ request, item, key, value, refused }))
		},
		CompletedAnswerEditTable: ($, { request, item, key, value, refused }) =>
			refused === null
				? $.evolve({
						edited: editRow($.model, item, (i) => {
							if (key === "title") return { ...i, title: String(value ?? "") }
							// typing in an agent's cell makes it a person's
							const cells =
								key === "summary"
									? { ...i.cells, summary: { note: "Edited by a person: automatic runs skip this cell" } }
									: (i.cells ?? {})
							return { ...i, values: { ...i.values, [key]: value }, cells }
						}),
						outcomes: (o) => [...o.slice(-20), { request, refused: null }],
					})
				: $.evolve({ outcomes: (o) => [...o.slice(-20), { request, refused }] }),
		RequestedSortTable: ($, { sort }) => $.evolve({ sort }),
		RequestedCellActionTable: ($, { item, key }) =>
			$.evolve({
				edited: editRow($.model, item, (i) => ({ ...i, cells: { ...i.cells, [key]: { status: "generating" as const } } })),
			}).run(RunAgent.make({ item, key })),
		CompletedAgentRun: ($, { item, key }) =>
			$.evolve({
				edited: editRow($.model, item, (i) => ({
					...i,
					values: { ...i.values, [key]: summaries[i.title.length % 3]! },
					cells: {
						...i.cells,
						[key]: { setBy: { label: "Summary agent", agent: true }, changed: "Summary agent" },
					},
				})),
			}),
		RequestedActionTable: ($, { action, items }) => $.evolve({ ran: `${action} on ${items.length} rows` }),
		RequestedCreateTable: ($, { group }) =>
			$.evolve({
				added: (added) => [
					...added,
					{
						id: `new${tableItems.length + added.length}`,
						title: "",
						values: group === undefined || group === null || $.model.group === "" ? {} : { [$.model.group]: group },
					},
				],
				ran: group === undefined || group === null ? "Added a row at the end" : `Added a row in ${group}`,
			}),
		ChoseTableGrouping: ($, { group }) => $.evolve({ group }),
		ClickedTableLoading: ($) => $.evolve({ loading: (l) => !l }),
		ClickedTableReadOnly: ($) => $.evolve({ readOnly: (r) => !r }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Table",
			kit: "K-TABLE",
			note: "A grid: arrows move between cells and the header, Enter or F2 edits, typing starts an edit, Delete clears, Tab saves and moves on, Mod+C copies, and pasting tab-separated text fills a block. Click a header to sort. Press Shift+F10 on a focused header to open column actions. Resize by dragging a column edge or pressing Alt+Left or Alt+Right on the header. ✦ marks a cell an agent filled. A negative budget is refused and the cell goes back.",
			children: [
				h.div.attrs(sx(gallery.row)).children(
					h.label.attrs(sx(gallery.note)).children(
						"Group by ",
						h.select
							.value(model.group)
							.on("change", ({ value }) => TableSectionMessage.ChoseTableGrouping({ group: value }))
							.children(
								h.option.attrs({ value: "" }).children("Nothing"),
								h.option.attrs({ value: "stage" }).children("Stage"),
								h.option.attrs({ value: "owner" }).children("Owner"),
							),
					),
					h.button
						.attrs({ type: "button" })
						.on("click", TableSectionMessage.ClickedTableLoading())
						.children(model.loading ? "Show rows" : "Show loading"),
					h.button
						.attrs({ type: "button" })
						.on("click", TableSectionMessage.ClickedTableReadOnly())
						.children(model.readOnly ? "Make editable" : "View as a viewer"),
					model.ran !== "" && h.span.attrs(sx(gallery.note)).children(`Requested: ${model.ran}`),
				),
				h.div.attrs(sx(styles.frame)).children(
					Table(h, {
						props: {
							label: "Projects",
							groupBy: model.group === "" ? null : model.group,
							agentId: "gallery-projects",
							items: tableRows(model.edited, model.added),
							properties,
							title: { label: "Project", editable: true, width: 160 },
							sort: model.sort,
							actions: [
								{ id: "duplicate", label: "Duplicate" },
								{ id: "trash", label: "Delete", tone: "danger", consequential: true },
							],
							create: "Add a project",
							openable: true,
							resizable: true,
							addColumn: "Add a field",
							columnActions: [
								{ id: "edit", label: "Edit field" },
								{ id: "hide", label: "Hide field" },
								{ id: "delete", label: "Delete field", tone: "danger", consequential: true },
							],
							loading: model.loading,
							outcomes: model.outcomes,
							readOnly: model.readOnly ? "You can view this table, not edit it." : undefined,
						},
						onEmit: {
							RequestedEdit: (e) => TableSectionMessage.RequestedEditTable(e),
							RequestedSort: ({ sort }) => TableSectionMessage.RequestedSortTable({ sort }),
							RequestedCellAction: ({ item, key }) => TableSectionMessage.RequestedCellActionTable({ item, key }),
							RequestedAction: ({ action, items }) => TableSectionMessage.RequestedActionTable({ action, items }),
							RequestedCreate: ({ group }) => TableSectionMessage.RequestedCreateTable({ group }),
							RequestedOpen: ({ item }) =>
								TableSectionMessage.RequestedActionTable({ action: `open ${item}`, items: [item] }),
							ResizedColumn: () => undefined,
							RequestedAddColumn: () => TableSectionMessage.RequestedActionTable({ action: "add a field", items: [] }),
							RequestedColumnAction: ({ key, action }) =>
								TableSectionMessage.RequestedActionTable({ action: `${action} ${key}`, items: [] }),
							Selected: () => undefined,
						},
					}),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
