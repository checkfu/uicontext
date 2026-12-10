import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { Property, View, viewOf } from "../../../../src/domain/Record.ts"
import { RecordList } from "../../../../src/RecordList.ts"
import { Item, Value } from "../../../../src/Property.ts"
import { collectionKeymap, KeymapLegend } from "../../../../src/RecordKeys.ts"
import { sx } from "../../../../src/Sx.ts"
import { addChoice, applyEdit, issueFieldsWithNewLabels, issueMenu, issues, issueShortcuts } from "../_shared/issues.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { only } from "../../../../src/Emit.ts"

const styles = stylex.create({
	stack: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xl },
	frame: { blockSize: 420, inlineSize: "100%" },
})

const Message = UiSchema.TaggedEnum({
	RequestedEditIssue: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedIssueAction: { action: Schema.String, items: Schema.Array(Schema.String) },
	RequestedIssueView: { view: View },
	RequestedNewChoice: { key: Schema.String, label: Schema.String, items: Schema.Array(Schema.String) },
})

export const IssueList = Html.component({
	name: "IssueList",
	model: Schema.Struct({ records: Schema.Array(Item), fields: Schema.Array(Property), outcomes: Schema.Array(Outcome), view: View }),
	message: Message,
}).make({
	init: () => ({ records: issues, fields: issueFieldsWithNewLabels, outcomes: [], view: viewOf({ groupBy: "status", sort: [{ key: "priority", direction: "asc" }] }, "list") }),
	update: {
		RequestedEditIssue: ($, { request, item, key, value }) =>
			$.evolve({
				records: (records) => records.map((r) => (r.id === item ? applyEdit(r, key, value) : r)),
				outcomes: (outcomes) => [...outcomes.slice(-10), { _tag: "Accepted", request }],
			}),
		RequestedIssueAction: ($, { action, items }) =>
			action === "archive" || action === "trash" ? $.evolve({ records: (all) => all.filter((r) => !items.includes(r.id)) }) : $.model,
		RequestedIssueView: ($, { view }) => $.evolve({ view }),
		// a label typed into the labels picker that doesn't exist yet: add it, and put it on the rows
		RequestedNewChoice: ($, choice) => $.evolve(addChoice($.model.fields, $.model.records, choice)),
	},
	view: (h, { records, fields, outcomes, view }) =>
		h.div.attrs(sx(styles.stack)).children(
			h.div.attrs(sx(styles.frame)).children(
				RecordList(h, {
					props: {
						label: "Issues",
						records,
						fields,
						view,
						columns: [
							{ key: "priority", at: "start", iconOnly: true },
							{ key: "status", at: "start", iconOnly: true },
							{ key: "labels" },
							{ key: "impact" },
							{ key: "due" },
							{ key: "assignee", iconOnly: true },
						],
						// j/k move, x selects, Space peeks, Enter opens; s, p and a open these pickers
						shortcuts: issueShortcuts,
						actions: [
							{ id: "archive", label: "Archive" },
							{ id: "trash", label: "Delete", tone: "danger", consequential: true },
						],
						// a right click on a row: its fields' choices, then these; for the selection when the row is in it
						menu: issueMenu,
						empty: { title: "No issues", hint: "Issues you create show up here." },
						outcomes,
					},
					onEmit: only({
						RequestedEdit: (edit) => Message.RequestedEditIssue(edit),
						RequestedAction: ({ action, items }) => Message.RequestedIssueAction({ action, items }),
						RequestedView: ({ view }) => Message.RequestedIssueView({ view }),
						RequestedNewChoice: (choice) => Message.RequestedNewChoice(choice),
					}),
				}),
			),
			KeymapLegend(h, collectionKeymap(issueShortcuts), "List keyboard shortcuts"),
		),
})

export const example = { title: "Grouped", stage: "fill" }
