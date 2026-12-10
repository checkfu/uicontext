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

// Each column's menu folds it, hides it, or sorts the cards. Hidden columns wait after the last
// one with their counts; press one to bring it back. The app keeps `hiddenColumns` and the view.

const styles = stylex.create({
	frame: { blockSize: 440, inlineSize: "100%" },
})

const Message = UiSchema.TaggedEnum({
	RequestedEditIssue: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedColumn: { group: Schema.String, hidden: Schema.Boolean },
	RequestedView: { view: View },
})

export const HiddenColumnsBoard = Html.component({
	name: "HiddenColumnsBoard",
	model: Schema.Struct({ records: Schema.Array(Item), outcomes: Schema.Array(Outcome), hidden: Schema.Array(Schema.String), view: View }),
	message: Message,
}).make({
	init: () => ({ records: issues, outcomes: [], hidden: ["done"], view: viewOf({ groupBy: "status", sort: [{ key: "priority", direction: "asc" }] }, "board") }),
	update: {
		RequestedEditIssue: ($, { request, item, key, value }) =>
			$.evolve({
				records: (records) => records.map((r) => (r.id === item ? applyEdit(r, key, value) : r)),
				outcomes: (outcomes) => [...outcomes.slice(-10), { _tag: "Accepted", request }],
			}),
		RequestedColumn: ($, { group, hidden }) => $.evolve({ hidden: (all) => (hidden ? [...all, group] : all.filter((g) => g !== group)) }),
		RequestedView: ($, { view }) => $.evolve({ view: () => view }),
	},
	view: (h, { records, outcomes, hidden, view }) =>
		h.div.attrs(sx(styles.frame)).children(
			Board(h, {
				props: {
					label: "Issues",
					records,
					fields: issueFields,
					view,
					card: [{ key: "priority", iconOnly: true }, { key: "assignee", iconOnly: true }],
					hiddenColumns: hidden,
					selectable: false,
					outcomes,
				},
				onEmit: only({
					RequestedEdit: (edit) => Message.RequestedEditIssue(edit),
					RequestedColumnVisibility: ({ group, hidden: next }) => Message.RequestedColumn({ group, hidden: next }),
					RequestedView: ({ view: next }) => Message.RequestedView({ view: next }),
				}),
			}),
		),
})

export const example = {
	title: "Hidden columns",
	description: "Open a column's ⋯ menu to fold, hide or sort it. Hidden columns wait at the end with their counts.",
	order: 2,
	stage: "fill",
}
