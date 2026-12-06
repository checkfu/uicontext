import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { View, viewOf } from "../../../../src/domain/Record.ts"
import { DataGrid } from "../../../../src/DataGrid.ts"
import { sx } from "../../../../src/Sx.ts"
import { issueFields, issues } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"

// `view.groupBy` puts the rows under a header per value, each with a count; a header folds its
// group away. Sorting a column sorts within each group.

const styles = stylex.create({
	frame: { blockSize: 420, inlineSize: "100%" },
})

const Message = UiSchema.TaggedEnum({ ChangedView: { view: View } })

export const GroupedGrid = Html.component({
	name: "GroupedGrid",
	model: Schema.Struct({ view: View }),
	message: Message,
}).make({
	init: () => ({
		view: viewOf({ groupBy: "priority", sort: [{ key: "due", direction: "asc" }], hidden: ["priority", "customer", "impact"] }),
	}),
	update: { ChangedView: ($, { view }) => $.evolve({ view }) },
	view: (h, { view }) =>
		h.div.attrs(sx(styles.frame)).children(
			DataGrid(h, {
				props: {
					label: "Issues by priority",
					records: issues,
					fields: issueFields,
					view,
					title: { label: "Issue", width: 300 },
					readOnly: "This example only groups and sorts.",
				},
				onEmit: only({
					RequestedView: ({ view }) => Message.ChangedView({ view }),
				}),
			}),
		),
})

export const example = {
	title: "Grouping",
	description: "Rows grouped by priority, sorted by due date within each group. Click a group's header to fold it.",
	order: 2,
	stage: "fill",
}
