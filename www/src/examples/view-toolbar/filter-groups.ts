import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { View, viewOf } from "../../../../src/domain/Record.ts"
import { filterItems, ViewToolbar } from "../../../../src/Filter.ts"
import { DataGrid } from "../../../../src/DataGrid.ts"
import { sx } from "../../../../src/Sx.ts"
import { dealFields, deals } from "./deals.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { only } from "../../../../src/Emit.ts"

// A filter with a group: Ana's deals that are won or worth at least $50,000. A group counts as one
// condition, with its own "all of" or "any of". The sort stack orders by stage, then by amount.

const styles = stylex.create({
	stack: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.lg },
	frame: { blockSize: 320, inlineSize: "100%" },
})

const Message = UiSchema.TaggedEnum({ RequestedPipelineView: { view: View } })

export const BigDeals = Html.component({
	name: "BigDeals",
	model: Schema.Struct({ view: View }),
	message: Message,
}).make({
	init: () => ({
		view: viewOf(
			{
				filter: {
					match: "all",
					conditions: [{ key: "owner", op: "is", value: ["ana"] }],
					groups: [
						{
							match: "any",
							conditions: [
								{ key: "stage", op: "is", value: ["won"] },
								{ key: "amount", op: "gte", value: 50000 },
							],
						},
					],
				},
				sort: [
					{ key: "stage", direction: "asc" },
					{ key: "amount", direction: "desc" },
				],
			},
			"table",
		),
	}),
	update: { RequestedPipelineView: ($, { view }) => $.evolve({ view }) },
	view: (h, { view }) =>
		h.div.attrs(sx(styles.stack)).children(
			ViewToolbar(h, {
				props: {
					label: "Deals",
					agentId: "deals-grouped",
					fields: dealFields,
					view,
					layouts: ["table"],
					count: { shown: filterItems(deals, view.filter, dealFields).length, total: deals.length },
					locale: "en-US",
				},
				onEmit: only({
					RequestedView: ({ view }) => Message.RequestedPipelineView({ view }),
				}),
			}),
			h.div.attrs(sx(styles.frame)).children(
				DataGrid(h, {
					props: {
						label: "Deals",
						agentId: "deals-grouped-grid",
						records: deals,
						fields: dealFields,
						view,
						title: { label: "Deal", width: 260 },
						readOnly: "This example only filters and sorts.",
						selectable: false,
						locale: "en-US",
					},
					onEmit: only({
						RequestedView: ({ view }) => Message.RequestedPipelineView({ view }),
					}),
				}),
			),
		),
})

export const example = {
	title: "Filter groups and sort stacks",
	description:
		"Ana's deals that are won or worth $50,000 or more, sorted by stage, then amount. Add a group from Filter, and more sort levels from Sort.",
	order: 2,
	stage: "fill",
	uses: "data-grid",
}
