import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { viewOf } from "../../../../src/domain/Record.ts"
import { Item, Value } from "../../../../src/Property.ts"
import { DataGrid } from "../../../../src/DataGrid.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { applyEdit, issueFields, issues } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"

// Every edit is a request. The cell shows the new value at once; the app checks it and answers with
// an Outcome. A refusal puts the old value back, marks the cell and says why. Each request carries
// `before`, what the cell showed as the change began: an app whose records others change too refuses
// a write whose `before` no longer matches.

const styles = stylex.create({
	stack: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.lg },
	frame: { blockSize: 260, inlineSize: "100%" },
	log: { margin: 0, color: color.muted, fontSize: font.sm },
})

const Message = UiSchema.TaggedEnum({
	RequestedEditIssue: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
})

/** The app's rules: what it refuses, and why. */
const refusal = (record: Item, key: string, value: Value): string | null => {
	if (key === "estimate" && typeof value === "number" && value > 8) return "Split anything over 8 points into smaller issues."
	if (key === "status" && value === "done" && record.values["assignee"] == null) return "Assign the issue before closing it."
	return null
}

export const EditingGrid = Html.component({
	name: "EditingGrid",
	model: Schema.Struct({ records: Schema.Array(Item), outcomes: Schema.Array(Outcome), last: Schema.String }),
	message: Message,
}).make({
	init: () => ({ records: issues.slice(3, 8), outcomes: [], last: "" }),
	update: {
		RequestedEditIssue: ($, { request, item, key, value }) => {
			const record = $.model.records.find((r) => r.id === item)
			const reason = record === undefined ? "That issue is gone." : refusal(record, key, value)
			if (reason !== null) {
				return $.evolve({ outcomes: (o) => [...o.slice(-10), { _tag: "Refused", request, reason }], last: `Refused: ${reason}` })
			}
			return $.evolve({
				records: (records) => records.map((r) => (r.id === item ? applyEdit(r, key, value) : r)),
				outcomes: (o) => [...o.slice(-10), { _tag: "Accepted", request }],
				last: `Saved ${record?.prefix ?? item}.`,
			})
		},
	},
	view: (h, { records, outcomes, last }) =>
		h.div.attrs(sx(styles.stack)).children(
			h.div.attrs(sx(styles.frame)).children(
				DataGrid(h, {
					props: {
						label: "Issues",
						// several grids on one page each need their own id for agents
						agentId: "table:editing-example",
						records,
						fields: issueFields,
						view: viewOf({ hidden: ["labels", "due", "customer", "impact"] }),
					title: { label: "Issue", editable: true, width: 280 },
					selectable: false,
					outcomes,
					// says so when Escape drops what was typed in a cell; Mod+Z on the cell brings it back
					droppedNotice: "Dropped what you typed. Mod+Z brings it back.",
				},
					onEmit: only({
						RequestedEdit: (edit) => Message.RequestedEditIssue(edit),
					}),
				}),
			),
			h.p.attrs(sx(styles.log)).children("Estimates above 8, and closing an unassigned issue, are refused in this example."),
			// what the app last decided, announced once there's something to say
			h.p.attrs({ role: "status", ...sx(styles.log) }).children(last),
		),
})

export const example = {
	title: "Editing",
	description: "Edits are requests the app accepts or refuses. This one refuses estimates over 8 and closing an unassigned issue, and says when Escape drops what you typed.",
	order: 1,
	stage: "fill",
}
