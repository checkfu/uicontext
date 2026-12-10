import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { View, viewOf } from "../../../../src/domain/Record.ts"
import { RecordList } from "../../../../src/RecordList.ts"
import { sx } from "../../../../src/Sx.ts"
import { issueFields, issues } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"

// Only the bugs, grouped by status. Each group says how many of its issues show ("2 / 4"), and a
// line under the rows says how many the filter hides. Clear filters asks for the view without it.

const styles = stylex.create({
	frame: { blockSize: 360, inlineSize: "100%" },
})

const Message = UiSchema.TaggedEnum({ ChangedView: { view: View } })

export const BugsOnly = Html.component({
	name: "BugsOnly",
	model: Schema.Struct({ view: View }),
	message: Message,
}).make({
	init: () => ({
		view: viewOf({ groupBy: "status", filter: { match: "all", conditions: [{ key: "labels", op: "hasAny", value: ["bug"] }] } }, "list"),
	}),
	update: { ChangedView: ($, { view }) => $.evolve({ view }) },
	view: (h, { view }) =>
		h.div.attrs(sx(styles.frame)).children(
			RecordList(h, {
				props: {
					label: "Bugs",
					records: issues,
					fields: issueFields,
					view,
					columns: [{ key: "priority", at: "start", iconOnly: true }, { key: "assignee", iconOnly: true }],
					noun: { one: "issue", other: "issues" },
					selectable: false,
				},
				onEmit: only({ RequestedView: ({ view }) => Message.ChangedView({ view }) }),
			}),
		),
})

export const example = {
	title: "Filtered",
	description: "While a filter hides rows, each group shows how many of its rows are visible, and a line under the list offers Clear filters.",
	order: 4,
	stage: "fill",
}
