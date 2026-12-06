import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { VariantEditor, VariantSet } from "../../../../src/VariantEditor.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 48rem)" } })

const sizes = ["S", "M", "L"]

const start: VariantSet = {
	options: [{ name: "Size", values: sizes }, { name: "Fit", values: ["Regular"] }],
	variants: sizes.map((size) => ({ values: [size, "Regular"], price: 54, compareAt: size === "L" ? 50 : 68, sku: "", stock: 12, offered: true })),
}

// a shop where every product has a size and a fit: people type the values, with the usual ones offered
const Message = UiSchema.TaggedEnum({ Changed: { value: VariantSet } })

export const SaleHoodie = Html.component({
	name: "SaleHoodie",
	model: Schema.Struct({ value: VariantSet }),
	message: Message,
}).make({
	init: () => ({ value: start }),
	update: { Changed: ($, { value }) => $.evolve({ value }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			VariantEditor(h, {
				key: "hoodie",
				props: {
					id: "hoodie",
					label: "Harbor Street hoodie",
					value: model.value,
					price: 54,
					compareAt: true,
					fixedOptions: true,
					suggestions: { Size: ["XS", "S", "M", "L", "XL"], Fit: ["Regular", "Relaxed", "Cropped"] },
					skuPrefix: "HSH",
					locale: "en-US",
				},
				onEmit: { RequestedChange: ({ value }) => Message.Changed({ value }) },
			}),
		),
})

export const example = {
	title: "On sale, with fixed options",
	description: "`compareAt` adds the price before the sale, marked when it isn't above the price. `fixedOptions` keeps the shop's option names, and `suggestions` offers values.",
	order: 2,
}
