import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { View, viewOf } from "../../../../src/domain/Record.ts"
import { Board } from "../../../../src/Board.ts"
import { Item, Value } from "../../../../src/Property.ts"
import { sx } from "../../../../src/Sx.ts"
import { applyEdit, issueFields, issues } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"

// Sorted by priority, a column keeps its own order. Drag a card to another column and it lands
// where its priority puts it; hold ⌘ (Ctrl elsewhere) to drop it between two cards, and it takes
// their priority. Within a column, dropping always places it.

const styles = stylex.create({
	frame: { blockSize: 440, inlineSize: "100%" },
})

const Message = UiSchema.TaggedEnum({
	RequestedEditIssue: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedReorderIssue: { item: Schema.String, before: Schema.NullOr(Schema.String) },
	RequestedView: { view: View },
})

/** Moves `item` before `before` in the app's order, or to the end. */
const reorder = (records: ReadonlyArray<Item>, item: string, before: string | null) => {
	const moving = records.find((r) => r.id === item)
	if (moving === undefined) return records
	const rest = records.filter((r) => r.id !== item)
	const at = before === null ? rest.length : rest.findIndex((r) => r.id === before)
	return at < 0 ? records : [...rest.slice(0, at), moving, ...rest.slice(at)]
}

export const SortedBoard = Html.component({
	name: "SortedBoard",
	model: Schema.Struct({ records: Schema.Array(Item), outcomes: Schema.Array(Outcome), view: View }),
	message: Message,
}).make({
	init: () => ({ records: issues, outcomes: [], view: viewOf({ groupBy: "status", sort: [{ key: "priority", direction: "asc" }] }, "board") }),
	update: {
		RequestedEditIssue: ($, { request, item, key, value }) =>
			$.evolve({
				records: (records) => records.map((r) => (r.id === item ? applyEdit(r, key, value) : r)),
				outcomes: (outcomes) => [...outcomes.slice(-10), { _tag: "Accepted", request }],
			}),
		RequestedReorderIssue: ($, { item, before }) => $.evolve({ records: (records) => reorder(records, item, before) }),
		RequestedView: ($, { view }) => $.evolve({ view }),
	},
	view: (h, { records, outcomes, view }) =>
		h.div.attrs(sx(styles.frame)).children(
			Board(h, {
				props: {
					label: "Issues",
					records,
					fields: issueFields,
					view,
					reorderable: true,
					card: [{ key: "priority" }, { key: "assignee", iconOnly: true }],
					selectable: false,
					outcomes,
				},
				onEmit: only({
					RequestedEdit: (edit) => Message.RequestedEditIssue(edit),
					RequestedReorder: ({ item, before }) => Message.RequestedReorderIssue({ item, before }),
					RequestedView: ({ view: next }) => Message.RequestedView({ view: next }),
				}),
			}),
		),
})

export const example = {
	title: "Sorted columns",
	description: "Sorted by priority, a card dropped in another column lands in order. Hold ⌘ to place it yourself; it takes its neighbours' priority.",
	order: 2.5,
	stage: "fill",
}
