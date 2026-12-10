import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { View, viewOf } from "../../../../src/domain/Record.ts"
import { Board } from "../../../../src/Board.ts"
import { Item, Value } from "../../../../src/Property.ts"
import { collectionKeymap, KeymapLegend } from "../../../../src/RecordKeys.ts"
import { sx } from "../../../../src/Sx.ts"
import { applyEdit, issueFields, issueMenu, issues, issueShortcuts } from "../_shared/issues.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { only } from "../../../../src/Emit.ts"

const styles = stylex.create({
	stack: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xl },
	frame: { blockSize: 460, inlineSize: "100%" },
})

const Message = UiSchema.TaggedEnum({
	RequestedEditIssue: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedReorderIssue: { item: Schema.String, before: Schema.NullOr(Schema.String) },
	RequestedNewIssue: { group: Schema.optional(Schema.String), title: Schema.optional(Schema.String) },
	RequestedIssueView: { view: View },
	RequestedIssueAction: { action: Schema.String, items: Schema.Array(Schema.String) },
})

/** Moves `item` before `before` in the app's order, or to the end. */
const reorder = (records: ReadonlyArray<Item>, item: string, before: string | null) => {
	const moving = records.find((r) => r.id === item)
	if (moving === undefined) return records
	const rest = records.filter((r) => r.id !== item)
	const at = before === null ? rest.length : rest.findIndex((r) => r.id === before)
	return [...rest.slice(0, at < 0 ? rest.length : at), moving, ...rest.slice(at < 0 ? rest.length : at)]
}

export const IssueBoard = Html.component({
	name: "IssueBoard",
	model: Schema.Struct({ records: Schema.Array(Item), outcomes: Schema.Array(Outcome), view: View, next: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ records: issues, outcomes: [], view: viewOf({ groupBy: "status" }, "board"), next: 145 }),
	update: {
		// A move is an edit of the column's field, and so is a pick from s, p or a on a focused card.
		// The app decides: this one won't close an issue nobody owns, and the card goes back.
		RequestedEditIssue: ($, { request, item, key, value }) => {
			const record = $.model.records.find((r) => r.id === item)
			if (key === "status" && value === "done" && record?.values["assignee"] === null) {
				return $.evolve({
					outcomes: (o) => [...o.slice(-10), { _tag: "Refused", request, reason: "Assign someone before closing it." }],
				})
			}
			return $.evolve({
				records: (records) => records.map((r) => (r.id === item ? applyEdit(r, key, value) : r)),
				outcomes: (o) => [...o.slice(-10), { _tag: "Accepted", request }],
			})
		},
		RequestedReorderIssue: ($, { item, before }) => $.evolve({ records: (records) => reorder(records, item, before) }),
		// quick add: the title typed in the column, in that column's status
		RequestedNewIssue: ($, { group, title }) =>
			$.evolve({
				next: (n) => n + 1,
				records: (records) => [
					...records,
					{
						id: `eng-${$.model.next}`,
						prefix: `ENG-${$.model.next}`,
						title: title ?? "Untitled issue",
						values: { status: group ?? "todo", priority: null, assignee: null, labels: [] },
					},
				],
			}),
		RequestedIssueView: ($, { view }) => $.evolve({ view }),
		RequestedIssueAction: ($, { action, items }) =>
			action === "archive" || action === "trash" ? $.evolve({ records: (all) => all.filter((r) => !items.includes(r.id)) }) : $.model,
	},
	view: (h, { records, outcomes, view }) =>
		h.div.attrs(sx(styles.stack)).children(
			h.div.attrs(sx(styles.frame)).children(
				Board(h, {
					props: {
						label: "Issues",
						records,
						fields: issueFields,
						view,
						card: [{ key: "assignee", at: "corner" }, { key: "priority", iconOnly: true }, { key: "labels" }, { key: "due" }],
						// single keys open a field's picker on the focused card (or every selected one)
						shortcuts: issueShortcuts,
						// a right click on a card: its fields' choices, then these
						menu: issueMenu,
						create: "New issue",
						quickAdd: true,
						reorderable: true,
						// a team that keeps three things in flight
						limits: { doing: 3 },
						outcomes,
					},
					onEmit: only({
						RequestedEdit: (edit) => Message.RequestedEditIssue(edit),
						RequestedReorder: ({ item, before }) => Message.RequestedReorderIssue({ item, before }),
						RequestedCreate: ({ group, title }) =>
							Message.RequestedNewIssue({ ...(group === undefined ? {} : { group }), ...(title === undefined ? {} : { title }) }),
						RequestedView: ({ view }) => Message.RequestedIssueView({ view }),
						RequestedAction: ({ action, items }) => Message.RequestedIssueAction({ action, items }),
					}),
				}),
			),
			KeymapLegend(h, collectionKeymap(issueShortcuts), "Board keyboard shortcuts"),
		),
})

export const example = {
	title: "By status",
	description: "Drag cards between and within columns, add one with +, fold a column. Closing an unassigned issue is refused and the card goes back.",
	stage: "fill",
}
