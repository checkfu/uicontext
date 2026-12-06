import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { VariantEditor, VariantSet } from "../../../../src/VariantEditor.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 44rem)" } })

// a new print with no options yet: one row until sizes or papers are added, in euros
const start: VariantSet = { options: [], variants: [{ values: [], price: null, sku: "", stock: null, offered: true }] }

const Message = UiSchema.TaggedEnum({ Changed: { value: VariantSet } })

export const NewPrint = Html.component({
	name: "NewPrint",
	model: Schema.Struct({ value: VariantSet }),
	message: Message,
}).make({
	init: () => ({ value: start }),
	update: { Changed: ($, { value }) => $.evolve({ value }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			VariantEditor(h, {
				key: "print",
				props: { id: "print", label: "Harbor at dusk, print", value: model.value, price: 35, currency: "EUR", skuPrefix: "PRT", locale: "de-DE" },
				onEmit: { RequestedChange: ({ value }) => Message.Changed({ value }) },
			}),
		),
})

export const example = { title: "Starting out", description: "With no options there's one row, marked until it has a price. Add options like size or color names one for you; new rows start at price.", order: 1 }
