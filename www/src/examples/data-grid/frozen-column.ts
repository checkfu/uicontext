import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { View, viewOf } from "../../../../src/domain/Record.ts"
import { DataGrid } from "../../../../src/DataGrid.ts"
import { sx } from "../../../../src/Sx.ts"
import { issueFields, issues } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"

// The row number, the title and the first field stay put while the other columns scroll sideways.
// "Freeze up to here" in a column's menu moves the line; dragging a header moves the column. On a
// phone only the title stays, so the frozen columns never fill the screen.

const styles = stylex.create({
	frame: { blockSize: 320, inlineSize: "min(100%, 560px)", marginInline: "auto" },
})

const Message = UiSchema.TaggedEnum({ ChangedView: { view: View } })

export const FrozenTitleGrid = Html.component({
	name: "FrozenTitleGrid",
	model: Schema.Struct({ view: View }),
	message: Message,
}).make({
	init: () => ({
		view: viewOf({ frozen: 1, widths: { status: 160, priority: 150, assignee: 180, labels: 200, estimate: 130, due: 150, customer: 220, impact: 140 } }),
	}),
	update: { ChangedView: ($, { view }) => $.evolve({ view }) },
	view: (h, { view }) =>
		h.div.attrs(sx(styles.frame)).children(
			DataGrid(h, {
				props: {
					label: "Issues",
					// several grids on one page each need their own id for agents
					agentId: "table:frozen-example",
					records: issues,
					fields: issueFields,
					view,
					title: { label: "Issue", width: 240 },
					resizable: true,
					movable: true,
					freezable: true,
					selectable: false,
					readOnly: "This example only arranges columns.",
				},
				onEmit: only({
					// a new width, a frozen column or a moved column comes back as the next view
					RequestedView: ({ view }) => Message.ChangedView({ view }),
				}),
			}),
		),
})

export const example = {
	title: "Frozen and moved columns",
	description: "The title and Status stay in place while the rest scroll. Freeze from a column's menu, drag a header to move it, or drag its edge to resize it.",
	order: 3,
	stage: "fill",
}
