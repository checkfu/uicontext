import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { View, viewOf } from "../../../../src/domain/Record.ts"
import { filterItems, ViewToolbar } from "../../../../src/Filter.ts"
import { dealFields, deals } from "./deals.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"

// Pass the records as `items` and each value list counts them: open Stage to see how many of Ana's
// deals sit in each stage. Picked stages lead the list; stages none of her deals are in fold away.

const styles = stylex.create({ frame: { inlineSize: "100%" } })

const Message = UiSchema.TaggedEnum({ ChangedView: { view: View } })

export const CountedDeals = Html.component({
	name: "CountedDeals",
	model: Schema.Struct({ view: View }),
	message: Message,
}).make({
	init: () => ({
		view: viewOf(
			{
				filter: {
					match: "all",
					conditions: [
						{ key: "owner", op: "is", value: ["ana"] },
						{ key: "stage", op: "is", value: ["proposal"] },
					],
				},
			},
			"table",
		),
	}),
	update: { ChangedView: ($, { view }) => $.evolve({ view }) },
	view: (h, { view }) =>
		h.div.attrs(sx(styles.frame)).children(ViewToolbar(h, {
			props: {
				label: "Deals",
				agentId: "deals-counted",
				fields: dealFields,
				items: deals,
				view,
				layouts: ["table"],
				count: { shown: filterItems(deals, view.filter, dealFields).length, total: deals.length, noun: { one: "deal", other: "deals" } },
				locale: "en-US",
			},
			onEmit: only({ RequestedView: ({ view }) => Message.ChangedView({ view }) }),
		})),
})

export const example = {
	title: "Value counts",
	description: "With `items`, each choice shows how many records hold it under the rest of the filter. Picked choices lead; choices with none fold away.",
	order: 5,
	stage: "fill",
}
