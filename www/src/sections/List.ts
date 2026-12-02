import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Button } from "../../../src/Button.ts"
import type { FieldShortcut } from "../../../src/domain/Record.ts"
import { List } from "../../../src/kit/List.ts"
import { Item, Outcome, type Property, Value } from "../../../src/kit/Property.ts"
import { collectionKeymap, KeymapLegend } from "../../../src/kit/RecordKeys.ts"
import { SegmentedControl } from "../../../src/SegmentedControl.ts"
import { sx } from "../../../src/Sx.ts"
import { Toaster } from "../../../src/Toast.ts"
import { color, font, radius, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

// K-LIST as a product backlog: five thousand issues, grouped by status, with every field a team
// triages by. A pretend server answers each edit after a moment and refuses one rule ("Done needs
// an estimate"), so the optimistic, refused and toasted states all show.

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
	RequestedCreateList: { group: Schema.optional(Schema.String) },
	RequestedOpenList: { item: Schema.String },
	PickedGrouping: { group: Schema.String },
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

const customers = [
	{ value: "c1", label: "Northwind Freight" },
	{ value: "c2", label: "Halcyon Health" },
	{ value: "c3", label: "Bluebird Credit Union" },
	{ value: "c4", label: "Orchard Robotics" },
	{ value: "c5", label: "Lumen Schools" },
]

/** The backlog's fields: the shared sample's, plus the customer who asked and how much it matters to them. */
export const backlogFields: ReadonlyArray<Property> = [
	...sampleProperties,
	{
		key: "customer",
		label: "Customer",
		kind: "relation",
		relation: { target: "Companies", multiple: false },
		options: customers,
		empty: "No customer",
	},
	{ key: "impact", label: "Impact", kind: "rating", max: 3, description: "How much it matters to the customer" },
]

const backlogItems: ReadonlyArray<Item> = sampleItems(5000).map((item, i) => ({
	...item,
	values: {
		...item.values,
		customer: i % 3 === 1 ? [] : [customers[(i * 3 + Math.floor(i / 5)) % customers.length]!.value],
		impact: (i * 7) % 4 === 3 ? null : ((i * 5 + Math.floor(i / 5)) % 3) + 1,
	},
}))
const backlogById = new Map(backlogItems.map((i) => [i.id, i]))
const backlogRows = editedRows(backlogItems)

const shortcuts: ReadonlyArray<FieldShortcut & { readonly label: string }> = [
	{ key: "s", field: "status", label: "Status" },
	{ key: "p", field: "priority", label: "Priority" },
	{ key: "a", field: "assignee", label: "Assignee" },
]

const groupings = [
	{ value: "status", label: "Status" },
	{ value: "priority", label: "Priority" },
	{ value: "assignee", label: "Assignee" },
	{ value: "none", label: "None" },
]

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
	small: { height: 200 },
	toolbar: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md },
	tools: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	legend: { display: "flex", flexDirection: "column", gap: space.md, maxWidth: 560 },
	legendTitle: { margin: 0, fontSize: font.sm, fontWeight: 600, color: color.fg },
	ran: { margin: 0, color: color.muted, fontSize: font.sm },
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
			const row = $.model.edited[item] ?? backlogById.get(item)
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
							const row = edited[item] ?? backlogById.get(item)
							return row === undefined ? edited : { ...edited, [item]: { ...row, values: { ...row.values, [key]: value } } }
						},
						outcomes: (o) => [...o.slice(-20), { _tag: "Accepted" as const, request }],
					})
				: $.evolve({ outcomes: (o) => [...o.slice(-20), { _tag: "Refused" as const, request, reason: refused }] }),
		RequestedActionList: ($, { action, items }) =>
			$.evolve({ ran: `${action} on ${items.length} ${items.length === 1 ? "issue" : "issues"}` }),
		RequestedCreateList: ($, { group }) =>
			$.evolve({
				ran:
					group === undefined
						? "New issue"
						: `New issue in ${statusOptions.find((s) => s.value === group)?.label ?? (group === "" ? "the empty group" : group)}`,
			}),
		RequestedOpenList: ($, { item }) => $.evolve({ ran: `Open ${backlogById.get(item)?.prefix ?? item}` }),
		PickedGrouping: ($, { group }) => $.evolve({ group }),
		ClickedLoading: ($) => $.evolve({ loading: (l) => !l }),
		ClickedEmpty: ($) => $.evolve({ empty: (e) => !e }),
	},
	view: (h, model) =>
		Section(h, {
			title: "List",
			children: [
				h.div.attrs(sx(styles.toolbar)).children(
					h.div.attrs(sx(styles.tools)).children(
						h.span.attrs(sx(gallery.label)).children("Group by"),
						SegmentedControl(h, {
							label: "Group by",
							size: "sm",
							value: model.group,
							options: groupings,
							onPick: (group) => ListSectionMessage.PickedGrouping({ group }),
						}),
					),
					h.div.attrs(sx(styles.tools)).children(
						Button(h, { size: "sm", emphasis: "ghost" })
							.on("click", ListSectionMessage.ClickedLoading())
							.children(model.loading ? "Show rows" : "Show loading"),
						Button(h, { size: "sm", emphasis: "ghost" })
							.on("click", ListSectionMessage.ClickedEmpty())
							.children(model.empty ? "Show rows" : "Show empty"),
					),
				),
				Toaster(h, {
					children: [
						h.div.attrs(sx(styles.frame, model.empty && styles.small)).children(
							List(h, {
								props: {
									label: "Backlog",
									agentId: "gallery-issues",
									records: model.empty ? [] : backlogRows(model.edited),
									fields: backlogFields,
									view: {
										groupBy: model.group === "none" ? null : model.group,
										sort: [{ key: "priority", direction: "asc" }],
										// Customer stays out of the rows; Peek shows it with every other field
										hidden: ["customer"],
									},
									columns: [
										{ key: "priority", at: "start", compact: true },
										{ key: "status", at: "start", compact: true },
										{ key: "labels" },
										{ key: "customer" },
										{ key: "impact" },
										{ key: "estimate" },
										{ key: "due" },
										{ key: "assignee", compact: true },
									],
									shortcuts,
									create: "New issue",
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
									RequestedOpen: ({ item }) => ListSectionMessage.RequestedOpenList({ item }),
									RequestedReorder: () => undefined,
									RequestedCreate: ({ group }) =>
										model.empty
											? ListSectionMessage.ClickedEmpty()
											: ListSectionMessage.RequestedCreateList(group === undefined ? {} : { group }),
									RequestedView: () => undefined,
									Selected: () => undefined,
								},
							}),
						),
					],
				}),
				h.p
					.attrs({ role: "status", ...sx(styles.ran) })
					.children(model.ran === "" ? "Requests the list makes show here." : `Requested: ${model.ran}`),
				h.div.attrs(sx(styles.legend)).children(
					h.h3.attrs(sx(styles.legendTitle)).children("Keyboard"),
					KeymapLegend(h, collectionKeymap(shortcuts), "List keyboard shortcuts"),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
