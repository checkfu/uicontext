import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { List } from "../../../src/kit/List.ts"
import { Item, Outcome, type Property, Value } from "../../../src/kit/Property.ts"
import { sx } from "../../../src/Sx.ts"
import { color, radius } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

// K-LIST with five thousand rows, grouped by status. A pretend server answers each edit after a
// moment and refuses one rule ("Done needs an estimate"), so the optimistic and refused states show.

const ListSectionMessage = UiSchema.TaggedEnum({
	RequestedEditList: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	CompletedAnswerEdit: {
		request: Schema.String,
		item: Schema.String,
		key: Schema.String,
		value: Value,
		refused: Schema.NullOr(Schema.String),
	},
	RequestedActionList: { action: Schema.String, items: Schema.Array(Schema.String) },
	ChoseGrouping: { group: Schema.String },
	ClickedLoading: {},
	ClickedEmpty: {},
})

const AnswerEdit = Command.make(
	"AnswerEdit",
	{
		args: {
			request: Schema.String,
			item: Schema.String,
			key: Schema.String,
			value: Value,
			refused: Schema.NullOr(Schema.String),
		},
	},
	(args) => Effect.sleep("600 millis").pipe(Effect.as(ListSectionMessage.CompletedAnswerEdit(args))),
)

export const statusOptions = [
	{
		value: "backlog",
		label: "Backlog",
		glyph: { _tag: "Ring" as const, color: color.faint, progress: 0, dashed: true, label: "Backlog" },
	},
	{ value: "todo", label: "Todo", glyph: { _tag: "Ring" as const, color: color.muted, progress: 0, label: "Todo" } },
	{
		value: "doing",
		label: "In Progress",
		glyph: { _tag: "Ring" as const, color: color.caution, progress: 0.5, label: "In Progress" },
	},
	{
		value: "review",
		label: "In Review",
		glyph: { _tag: "Ring" as const, color: color.success, progress: 0.75, label: "In Review" },
	},
	{
		value: "done",
		label: "Done",
		glyph: { _tag: "Ring" as const, color: color.done, progress: 1, mark: "check" as const, label: "Done" },
	},
]

export const people = [
	{
		value: "ada",
		label: "Ada Lovelace",
		glyph: { _tag: "Person" as const, id: "ada", name: "Ada Lovelace", agent: false },
	},
	{
		value: "alan",
		label: "Alan Turing",
		glyph: { _tag: "Person" as const, id: "alan", name: "Alan Turing", agent: false },
	},
	{
		value: "grace",
		label: "Grace Hopper",
		glyph: { _tag: "Person" as const, id: "grace", name: "Grace Hopper", agent: false },
	},
	{
		value: "scout",
		label: "Scout (agent)",
		glyph: { _tag: "Person" as const, id: "scout", name: "Scout", agent: true },
	},
]

export const sampleProperties: ReadonlyArray<Property> = [
	{
		key: "priority",
		label: "Priority",
		kind: "select",
		empty: "No priority",
		options: [
			{ value: "urgent", label: "Urgent", glyph: { _tag: "Bars", level: 3, alert: true, label: "Urgent" } },
			{ value: "high", label: "High", glyph: { _tag: "Bars", level: 3, label: "High" } },
			{ value: "medium", label: "Medium", glyph: { _tag: "Bars", level: 2, label: "Medium" } },
			{ value: "low", label: "Low", glyph: { _tag: "Bars", level: 1, label: "Low" } },
		],
	},
	{ key: "status", label: "Status", kind: "select", options: statusOptions },
	{
		key: "labels",
		label: "Labels",
		kind: "multiSelect",
		options: [
			{ value: "bug", label: "Bug", glyph: { _tag: "Swatch", color: color.danger } },
			{ value: "feature", label: "Feature", glyph: { _tag: "Swatch", color: color.accent } },
			{ value: "docs", label: "Docs", glyph: { _tag: "Swatch", color: color.success } },
		],
	},
	{ key: "estimate", label: "Estimate", kind: "number", empty: "No estimate" },
	{ key: "assignee", label: "Assignee", kind: "person", empty: "No assignee", options: people },
	{ key: "due", label: "Due", kind: "date" },
]

const titles = [
	"Search results flash on slow networks",
	"Add keyboard shortcut for archive",
	"Export to CSV drops the last row",
	"Sign-in link expires too early",
	"Dark mode contrast on badges",
	"Bulk move between teams",
	"Notifications arrive twice",
	"Document the webhook payloads",
]

/** A few rows in the states a list must show: busy with a note, needing the person, locked. */
const extras: ReadonlyMap<number, Partial<Item>> = new Map([
	[2, { busy: "Suggestions processing", note: "Changed by the rule Weekly triage" }],
	[4, { attention: true, note: "Waiting for you" }],
	[6, { locked: "This is a duplicate of ENG-2" }],
])

export const sampleItems = (count: number): ReadonlyArray<Item> =>
	Array.from({ length: count }, (_, i) => {
		const n = i + 1
		return {
			id: `t${n}`,
			prefix: `ENG-${n}`,
			title: titles[i % titles.length]!,
			href: `#ENG-${n}`,
			values: {
				priority: ["urgent", "high", "medium", "low", null][i % 5] ?? null,
				status: statusOptions[(i * 7) % statusOptions.length]!.value,
				labels: [["bug"], ["feature"], [], ["docs", "feature"]][i % 4]!,
				estimate: i % 3 === 0 ? null : (i % 8) + 1,
				assignee: people[i % people.length]!.value,
				due: `2026-12-${String((i % 28) + 1).padStart(2, "0")}`,
			},
			...extras.get(i),
		}
	})

/**
 * A sample dataset with a demo's edits applied: a row whose id is in `edited` is replaced by it, and
 * `added` rows follow. The sample stays a module constant and the Model holds only what changed, so
 * the page state stays small. The last result is kept, so an unchanged Model gives the same array.
 */
export const editedRows = (base: ReadonlyArray<Item>) => {
	let last: { edited: unknown; added: unknown; rows: ReadonlyArray<Item> } | null = null
	return (edited: Readonly<Record<string, Item>>, added: ReadonlyArray<Item> = []): ReadonlyArray<Item> => {
		if (last !== null && last.edited === edited && last.added === added) return last.rows
		const rows = [...base.map((i) => edited[i.id] ?? i), ...added.map((i) => edited[i.id] ?? i)]
		last = { edited, added, rows }
		return rows
	}
}

const listItems = sampleItems(5000)
const listItemsById = new Map(listItems.map((i) => [i.id, i]))
const listRows = editedRows(listItems)

const styles = stylex.create({
	frame: {
		height: 420,
		overflow: "hidden",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
	small: { height: 200 },
})

export const ListSection = Html.component({
	name: "ListSection",
	model: Schema.Struct({
		/** the rows the person changed, by id; the rest come from the sample */
		edited: Schema.Record(Schema.String, Item),
		outcomes: Schema.Array(Outcome),
		group: Schema.String,
		ran: Schema.String,
		loading: Schema.Boolean,
		empty: Schema.Boolean,
	}),
	message: ListSectionMessage,
}).make({
	init: () => ({ edited: {}, outcomes: [], group: "status", ran: "", loading: false, empty: false }),
	update: {
		RequestedEditList: ($, { request, item, key, value }) => {
			const row = $.model.edited[item] ?? listItemsById.get(item)
			const refused =
				key === "status" && value === "done" && (row?.values.estimate ?? null) === null
					? "Done needs an estimate first."
					: null
			return $.run(AnswerEdit.make({ request, item, key, value, refused }))
		},
		CompletedAnswerEdit: ($, { request, item, key, value, refused }) =>
			refused === null
				? $.evolve({
						edited: (edited) => {
							const row = edited[item] ?? listItemsById.get(item)
							return row === undefined ? edited : { ...edited, [item]: { ...row, values: { ...row.values, [key]: value } } }
						},
						outcomes: (o) => [...o.slice(-20), { request, refused: null }],
					})
				: $.evolve({ outcomes: (o) => [...o.slice(-20), { request, refused }] }),
		RequestedActionList: ($, { action, items }) => $.evolve({ ran: `${action} on ${items.length} rows` }),
		ChoseGrouping: ($, { group }) => $.evolve({ group }),
		ClickedLoading: ($) => $.evolve({ loading: (l) => !l }),
		ClickedEmpty: ($) => $.evolve({ empty: (e) => !e }),
	},
	view: (h, model) =>
		Section(h, {
			title: "List",
			kit: "K-LIST",
			note: "A treegrid: arrows move between rows and cells, Enter edits or opens, Space or x selects, Shift extends, Mod+A selects all, Escape clears. Only the rows in view are rendered (5,000 here). Setting a row without an estimate to Done is refused by the pretend server, and the cell goes back.",
			children: [
				h.div.attrs(sx(gallery.row)).children(
					h.label.attrs(sx(gallery.note)).children(
						"Group by ",
						h.select
							.value(model.group)
							.on("change", ({ value }) => ListSectionMessage.ChoseGrouping({ group: value }))
							.children(
								h.option.attrs({ value: "status" }).children("Status"),
								h.option.attrs({ value: "priority" }).children("Priority"),
								h.option.attrs({ value: "assignee" }).children("Assignee"),
								h.option.attrs({ value: "" }).children("Nothing"),
							),
					),
					h.button
						.attrs({ type: "button" })
						.on("click", ListSectionMessage.ClickedLoading())
						.children(model.loading ? "Show rows" : "Show loading"),
					h.button
						.attrs({ type: "button" })
						.on("click", ListSectionMessage.ClickedEmpty())
						.children(model.empty ? "Show rows" : "Show empty"),
					model.ran !== "" && h.span.attrs(sx(gallery.note)).children(`Requested: ${model.ran}`),
				),
				h.div.attrs(sx(styles.frame, model.empty && styles.small)).children(
					List(h, {
						props: {
							label: "Issues",
							agentId: "gallery-issues",
							items: model.empty ? [] : listRows(model.edited),
							properties: sampleProperties,
							columns: [
								{ key: "priority", at: "start", compact: true },
								{ key: "status", at: "start", compact: true },
								{ key: "labels" },
								{ key: "estimate" },
								{ key: "due" },
								{ key: "assignee", compact: true },
							],
							groupBy: model.group === "" ? null : model.group,
							sort: { key: "priority", direction: "asc" },
							loading: model.loading,
							empty: { title: "No issues", hint: "Issues you create show up here.", create: "New issue" },
							actions: [
								{ id: "done", label: "Mark done" },
								{ id: "archive", label: "Archive" },
								{ id: "trash", label: "Trash", tone: "danger", consequential: true },
							],
							outcomes: model.outcomes,
						},
						onEmit: {
							RequestedEdit: (e) => ListSectionMessage.RequestedEditList(e),
							RequestedAction: ({ action, items }) => ListSectionMessage.RequestedActionList({ action, items }),
							RequestedOpen: () => undefined,
							RequestedReorder: () => undefined,
							RequestedCreate: () => ListSectionMessage.ClickedEmpty(),
							Selected: () => undefined,
						},
					}),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
