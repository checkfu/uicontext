import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { View, viewOf } from "../../../../src/domain/Record.ts"
import { Item, Value } from "../../../../src/Property.ts"
import { DataGrid } from "../../../../src/DataGrid.ts"
import { collectionKeymap, gridKeymap, KeymapLegend } from "../../../../src/RecordKeys.ts"
import { sx } from "../../../../src/Sx.ts"
import { applyEdit, issueFields, issues, issueShortcuts } from "../_shared/issues.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { only } from "../../../../src/Emit.ts"

const styles = stylex.create({
	stack: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xl },
	frame: { blockSize: 400, inlineSize: "100%" },
})

const Message = UiSchema.TaggedEnum({
	RequestedEditIssue: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedIssueView: { view: View },
})

export const IssueGrid = Html.component({
	name: "IssueGrid",
	model: Schema.Struct({ records: Schema.Array(Item), outcomes: Schema.Array(Outcome), view: View }),
	message: Message,
}).make({
	init: () => ({ records: issues, outcomes: [], view: viewOf({ hidden: ["customer"] }, "table") }),
	update: {
		RequestedEditIssue: ($, { request, item, key, value }) => {
			// the app's rules decide; this one refuses a negative estimate
			if (key === "estimate" && typeof value === "number" && value < 0) {
				return $.evolve({ outcomes: (o) => [...o.slice(-10), { _tag: "Refused", request, reason: "An estimate can't be negative." }] })
			}
			return $.evolve({
				records: (records) => records.map((r) => (r.id === item ? applyEdit(r, key, value) : r)),
				outcomes: (o) => [...o.slice(-10), { _tag: "Accepted", request }],
			})
		},
		// a header's sort and a column's new width come back as the whole next view
		RequestedIssueView: ($, { view }) => $.evolve({ view }),
	},
	view: (h, { records, outcomes, view }) =>
		h.div.attrs(sx(styles.stack)).children(
			h.div.attrs(sx(styles.frame)).children(
				DataGrid(h, {
					props: {
						label: "Issues",
						records,
						fields: issueFields,
						view,
						title: { label: "Issue", editable: true, width: 300 },
						shortcuts: issueShortcuts,
						resizable: true,
						movable: true,
						freezable: true,
						hideable: true,
						create: "New issue",
						outcomes,
					},
					onEmit: only({
						RequestedEdit: (edit) => Message.RequestedEditIssue(edit),
						RequestedView: ({ view }) => Message.RequestedIssueView({ view }),
					}),
				}),
			),
			KeymapLegend(h, [...gridKeymap, ...collectionKeymap(issueShortcuts)], "Data Grid keyboard shortcuts"),
		),
})

export const example = { title: "Issues", stage: "fill" }
