import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Board } from "../../../src/kit/Board.ts"
import { Item, Outcome, Value } from "../../../src/kit/Property.ts"
import { sx } from "../../../src/Sx.ts"
import { color, radius } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"
import { editedRows, sampleItems, sampleProperties } from "./List.ts"

// K-BOARD with three hundred issues in columns by status. A pretend server answers each move after
// a moment and refuses one rule ("Done needs an estimate"), so the card goes back and says why.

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
	RequestedCreateBoard: { group: Schema.String },
	RequestedOpenBoard: { item: Schema.String },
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

const boardItems = sampleItems(300)
const boardItemsById = new Map(boardItems.map((i) => [i.id, i]))
const boardRows = editedRows(boardItems)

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

const styles = stylex.create({
	frame: {
		height: 560,
		overflow: "hidden",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.app,
	},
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
						outcomes: (o) => [...o.slice(-20), { request, refused: null }],
					})
				: $.evolve({ outcomes: (o) => [...o.slice(-20), { request, refused }] }),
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
		RequestedCreateBoard: ($, { group }) => $.evolve({ ran: `New issue in ${group || "the empty column"}` }),
		RequestedOpenBoard: ($, { item }) => $.evolve({ ran: `Open ${item}` }),
		ChoseBoardGrouping: ($, { group }) => $.evolve({ group }),
		ClickedBoardLoading: ($) => $.evolve({ loading: (l) => !l }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Board",
			kit: "K-BOARD",
			note: "Drag a card to another column, or press Mod+Left or Right on it. A move is a request: setting an issue without an estimate to Done is refused, and the card goes back with the reason. Alt+Up or Down reorders within a column; x selects; Enter opens.",
			children: [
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
					model.ran !== "" && h.span.attrs(sx(gallery.note)).children(`Requested: ${model.ran}`),
				),
				h.div.attrs(sx(styles.frame)).children(
					Board(h, {
						props: {
							label: "Issues board",
							agentId: "gallery-board",
							items: orderedRows(boardRows(model.edited), model.order),
							properties: sampleProperties,
							groupBy: model.group,
							card: [
								{ key: "assignee", at: "corner" },
								{ key: "priority", compact: true },
								{ key: "status", compact: true },
								{ key: "labels" },
								{ key: "estimate" },
								{ key: "due" },
							].filter((c) => c.key !== model.group) as ReadonlyArray<{
								readonly key: string
								readonly at?: "corner" | "footer"
								readonly compact?: boolean
							}>,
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
							RequestedAction: () => undefined,
							Selected: () => undefined,
						},
					}),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
