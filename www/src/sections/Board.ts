import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import type { FieldShortcut } from "../../../src/domain/Record.ts"
import { Board } from "../../../src/kit/Board.ts"
import { Item, Outcome, type Property, type PropertyOption, Value } from "../../../src/kit/Property.ts"
import { collectionKeymap, KeymapLegend } from "../../../src/kit/RecordKeys.ts"
import { sx } from "../../../src/Sx.ts"
import { Toaster } from "../../../src/Toast.ts"
import { color, font, radius, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

// K-BOARD: a product backlog in columns by Status. Triage it from the keyboard: j and k move, x
// selects, s, p and a change Status, Priority and Assignee on the focused card or the selection,
// Space peeks. A pretend server answers each change after a moment and refuses one rule (Done needs
// an estimate), so the card goes back, says why and a toast posts.
//
// The backlog here is the docs' shared sample for the record views: Detail, Timeline, Gallery and
// Calendar show the same issues.

// --- the backlog -------------------------------------------------------------------------------------

export const statusOptions: ReadonlyArray<PropertyOption> = [
	{
		value: "backlog",
		label: "Backlog",
		glyph: { _tag: "Ring", color: color.faint, progress: 0, dashed: true, label: "Backlog" },
	},
	{ value: "todo", label: "Todo", glyph: { _tag: "Ring", color: color.muted, progress: 0, label: "Todo" } },
	{
		value: "doing",
		label: "In Progress",
		glyph: { _tag: "Ring", color: color.caution, progress: 0.5, label: "In Progress" },
	},
	{
		value: "review",
		label: "In Review",
		glyph: { _tag: "Ring", color: color.success, progress: 0.75, label: "In Review" },
	},
	{
		value: "done",
		label: "Done",
		glyph: { _tag: "Ring", color: color.done, progress: 1, mark: "check", label: "Done" },
	},
]

const person = (value: string, label: string, agent = false): PropertyOption => ({
	value,
	label,
	glyph: { _tag: "Person", id: value, name: label, agent },
})

export const people: ReadonlyArray<PropertyOption> = [
	person("maya", "Maya Okafor"),
	person("leo", "Leo Brandt"),
	person("priya", "Priya Raman"),
	person("tomas", "Tomás Ibarra"),
	person("scout", "Scout (agent)", true),
]

export const customers: ReadonlyArray<PropertyOption> = [
	{ value: "acct-1", label: "Northwind Foods" },
	{ value: "acct-2", label: "Bluebird Freight" },
	{ value: "acct-3", label: "Harbor Clinics" },
	{ value: "acct-4", label: "Larch & Co." },
]

/** Every field kind a backlog uses, in the order a record's panel lists them. */
export const backlogFields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: statusOptions },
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
	{ key: "assignee", label: "Assignee", kind: "person", empty: "No assignee", options: people },
	{
		key: "labels",
		label: "Labels",
		kind: "multiSelect",
		options: [
			{ value: "bug", label: "Bug", tone: "red" },
			{ value: "feature", label: "Feature", tone: "blue" },
			{ value: "perf", label: "Performance", tone: "orange" },
			{ value: "docs", label: "Docs", tone: "green" },
		],
	},
	{ key: "estimate", label: "Estimate", kind: "number", empty: "No estimate" },
	{ key: "impact", label: "Impact", kind: "rating", max: 5 },
	{ key: "start", label: "Start", kind: "date" },
	{ key: "due", label: "Due", kind: "date" },
	{
		key: "customer",
		label: "Customer",
		kind: "relation",
		relation: { target: "Companies" },
		options: customers,
		empty: "No customer",
	},
	{ key: "files", label: "Files", kind: "attachment", empty: "No files" },
	{ key: "blocked", label: "Blocked", kind: "checkbox" },
]

const titles = [
	"Export to CSV drops the last row",
	"Search results flash on slow networks",
	"Add a keyboard shortcut for archive",
	"Sign-in link expires too early",
	"Badge contrast in dark mode",
	"Bulk move issues between teams",
	"Notifications arrive twice",
	"Document the webhook payloads",
	"Saved views forget their sort",
	"Paste a table from a spreadsheet",
	"Retry failed imports automatically",
	"Show who changed a field and when",
	"Calendar week starts on the wrong day",
	"Rate-limit the public API by token",
	"Board columns lose scroll on refresh",
	"Attach files from the composer",
]

/** A few cards in the states a board must show: busy, needing the person, locked. */
const extras: ReadonlyMap<number, Partial<Item>> = new Map([
	[2, { busy: "Suggestions processing", note: "Changed by the rule Weekly triage" }],
	[5, { attention: true, note: "Waiting for you" }],
	[9, { locked: "This is a duplicate of ENG-2" }],
])

const pad = (n: number) => String(n).padStart(2, "0")

/** The backlog: `count` issues with every field filled the way a real team's are (unevenly). */
export const backlogRecords = (count: number): ReadonlyArray<Item> =>
	Array.from({ length: count }, (_, i) => {
		const n = i + 1
		const day = (i * 5) % 27
		return {
			id: `eng-${n}`,
			prefix: `ENG-${n}`,
			title: titles[i % titles.length]!,
			href: `#ENG-${n}`,
			values: {
				status: statusOptions[(i * 7 + 1) % statusOptions.length]!.value,
				priority: ["urgent", "high", "medium", "low", null, "medium"][i % 6] ?? null,
				assignee: i % 7 === 6 ? null : people[i % people.length]!.value,
				labels: [["bug"], ["feature"], [], ["docs"], ["perf", "bug"], ["feature"]][i % 6]!,
				estimate: i % 4 === 3 ? null : [1, 2, 3, 5, 8][i % 5]!,
				impact: (i * 3) % 6,
				start: `2026-12-${pad(1 + day)}`,
				due: i % 5 === 4 ? null : `2026-12-${pad(Math.min(31, 3 + day + (i % 4) * 2))}`,
				customer: i % 3 === 0 ? [customers[i % customers.length]!.value] : [],
				files: i % 4 === 1 ? [`/files/ENG-${n}-repro.mov`] : i % 9 === 0 ? [`/files/ENG-${n}-spec.pdf`, `/files/ENG-${n}.png`] : [],
				blocked: i % 11 === 4,
			},
			...extras.get(i),
		}
	})

/**
 * A sample with a demo's edits applied: a record whose id is in `edited` is replaced by it. The
 * sample stays a module constant and the Model holds only what changed. The last result is kept, so
 * an unchanged Model gives the same array.
 */
export const editedRecords = (base: ReadonlyArray<Item>) => {
	let last: { edited: unknown; rows: ReadonlyArray<Item> } | null = null
	return (edited: Readonly<Record<string, Item>>): ReadonlyArray<Item> => {
		if (last !== null && last.edited === edited) return last.rows
		const rows = base.map((i) => edited[i.id] ?? i)
		last = { edited, rows }
		return rows
	}
}

// --- the section -------------------------------------------------------------------------------------

const BoardSectionMessage = UiSchema.TaggedEnum({
	RequestedEditBoard: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	CompletedAnswerBoard: {
		request: Schema.String,
		item: Schema.String,
		key: Schema.String,
		value: Value,
		refused: Schema.NullOr(Schema.String),
	},
	RequestedReorderBoard: { item: Schema.String, before: Schema.NullOr(Schema.String) },
	RequestedCreateBoard: { group: Schema.optional(Schema.String) },
	RequestedOpenBoard: { item: Schema.String },
	RequestedActionBoard: { action: Schema.String, items: Schema.Array(Schema.String) },
	ChoseBoardGrouping: { group: Schema.String },
	ClickedBoardLoading: {},
})

const AnswerBoard = Command.make(
	"AnswerBoard",
	{
		args: {
			request: Schema.String,
			item: Schema.String,
			key: Schema.String,
			value: Value,
			refused: Schema.NullOr(Schema.String),
		},
	},
	(args) => Effect.sleep("600 millis").pipe(Effect.as(BoardSectionMessage.CompletedAnswerBoard(args))),
)

const boardItems = backlogRecords(300)
const boardItemsById = new Map(boardItems.map((i) => [i.id, i]))
const boardRows = editedRecords(boardItems)

/** The cards in order: the sample's, or the order the person left after a move. */
const orderedRows = (() => {
	let last: { rows: ReadonlyArray<Item>; order: ReadonlyArray<string> | null; out: ReadonlyArray<Item> } | null = null
	return (rows: ReadonlyArray<Item>, order: ReadonlyArray<string> | null): ReadonlyArray<Item> => {
		if (order === null) return rows
		if (last !== null && last.rows === rows && last.order === order) return last.out
		const byId = new Map(rows.map((i) => [i.id, i]))
		const out = order.flatMap((id) => {
			const row = byId.get(id)
			return row === undefined ? [] : [row]
		})
		last = { rows, order, out }
		return out
	}
})()

const shortcuts: ReadonlyArray<FieldShortcut & { readonly label: string }> = [
	{ key: "s", field: "status", label: "Status" },
	{ key: "p", field: "priority", label: "Priority" },
	{ key: "a", field: "assignee", label: "Assignee" },
]

const styles = stylex.create({
	frame: {
		height: 600,
		overflow: "hidden",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.app,
	},
	keys: {
		display: "grid",
		gap: space.md,
		padding: space.lg,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
	keysTitle: { margin: 0, fontSize: font.sm, fontWeight: 600, color: color.fg },
})

export const BoardSection = Html.component({
	name: "BoardSection",
	model: Schema.Struct({
		/** the cards the person changed, by id; the rest come from the sample */
		edited: Schema.Record(Schema.String, Item),
		/** the card ids in order once the person has moved one, or null for the sample's order */
		order: Schema.NullOr(Schema.Array(Schema.String)),
		outcomes: Schema.Array(Outcome),
		group: Schema.String,
		ran: Schema.String,
		loading: Schema.Boolean,
	}),
	message: BoardSectionMessage,
}).make({
	init: () => ({ edited: {}, order: null, outcomes: [], group: "status", ran: "", loading: false }),
	update: {
		RequestedEditBoard: ($, { request, item, key, value }) => {
			const row = $.model.edited[item] ?? boardItemsById.get(item)
			const refused =
				key === "status" && value === "done" && (row?.values.estimate ?? null) === null
					? "Done needs an estimate first."
					: null
			return $.run(AnswerBoard.make({ request, item, key, value, refused }))
		},
		CompletedAnswerBoard: ($, { request, item, key, value, refused }) =>
			refused === null
				? $.evolve({
						edited: (edited) => {
							const row = edited[item] ?? boardItemsById.get(item)
							return row === undefined ? edited : { ...edited, [item]: { ...row, values: { ...row.values, [key]: value } } }
						},
						outcomes: (o) => [...o.slice(-40), { _tag: "Accepted" as const, request }],
					})
				: $.evolve({ outcomes: (o) => [...o.slice(-40), { _tag: "Refused" as const, request, reason: refused }] }),
		RequestedReorderBoard: ($, { item, before }) =>
			$.evolve({
				order: (order) => {
					const all = order ?? boardItems.map((i) => i.id)
					if (!all.includes(item)) return order
					const rest = all.filter((id) => id !== item)
					const at = before === null ? rest.length : rest.indexOf(before)
					return [...rest.slice(0, at < 0 ? rest.length : at), item, ...rest.slice(at < 0 ? rest.length : at)]
				},
			}),
		RequestedCreateBoard: ($, { group }) =>
			$.evolve({ ran: `New issue in ${group === undefined || group === "" ? "the empty column" : group}` }),
		RequestedOpenBoard: ($, { item }) => $.evolve({ ran: `Open ${boardItemsById.get(item)?.prefix ?? item}` }),
		RequestedActionBoard: ($, { action, items }) =>
			$.evolve({ ran: `${action === "archive" ? "Archive" : "Trash"} ${items.length} ${items.length === 1 ? "issue" : "issues"}` }),
		ChoseBoardGrouping: ($, { group }) => $.evolve({ group }),
		ClickedBoardLoading: ($) => $.evolve({ loading: (l) => !l }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Board",
			children: [
				Toaster(h, {
					children: [
						h.div.attrs(sx(gallery.column)).children(
							h.div.attrs(sx(gallery.row)).children(
								h.label.attrs(sx(gallery.note)).children(
									"Columns by ",
									h.select
										.value(model.group)
										.on("change", ({ value }) => BoardSectionMessage.ChoseBoardGrouping({ group: value }))
										.children(
											h.option.attrs({ value: "status" }).children("Status"),
											h.option.attrs({ value: "priority" }).children("Priority"),
											h.option.attrs({ value: "assignee" }).children("Assignee"),
										),
								),
								h.button
									.attrs({ type: "button" })
									.on("click", BoardSectionMessage.ClickedBoardLoading())
									.children(model.loading ? "Show cards" : "Show loading"),
								model.ran !== "" && h.span.attrs({ role: "status", ...sx(gallery.note) }).children(`Requested: ${model.ran}`),
							),
						),
						h.div.attrs(sx(styles.frame)).children(
							Board(h, {
								props: {
									label: "Backlog",
									agentId: "gallery-board",
									records: orderedRows(boardRows(model.edited), model.order),
									fields: backlogFields,
									view: { groupBy: model.group, hidden: ["start", "blocked"] },
									card: [
										{ key: "assignee", at: "corner" as const },
										{ key: "priority", compact: true },
										{ key: "status", compact: true },
										{ key: "labels" },
										{ key: "estimate" },
										{ key: "impact" },
										{ key: "customer" },
										{ key: "files", compact: true },
										{ key: "due" },
									].filter((c) => c.key !== model.group),
									shortcuts,
									reorderable: true,
									create: "New issue",
									loading: model.loading,
									actions: [
										{ id: "archive", label: "Archive" },
										{ id: "trash", label: "Trash", tone: "danger", consequential: true },
									],
									outcomes: model.outcomes,
								},
								onEmit: {
									RequestedEdit: (e) => BoardSectionMessage.RequestedEditBoard(e),
									RequestedReorder: (e) => BoardSectionMessage.RequestedReorderBoard(e),
									RequestedCreate: (e) => BoardSectionMessage.RequestedCreateBoard(e),
									RequestedOpen: (e) => BoardSectionMessage.RequestedOpenBoard(e),
									RequestedAction: (e) => BoardSectionMessage.RequestedActionBoard(e),
									RequestedView: () => undefined,
									Selected: () => undefined,
								},
							}),
						),
						h.div
							.attrs(sx(styles.keys))
							.children(
								h.h3.attrs(sx(styles.keysTitle)).children("Keyboard"),
								KeymapLegend(h, collectionKeymap(shortcuts), "Board keyboard shortcuts"),
							),
					],
				}),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
