import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { VariantEditor } from "../../../../src/VariantEditor.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 48rem)" } })

const sizes = ["S", "M", "L"]

// a shop where every product has a size and a fit: people type the values, with the usual ones offered
export const SaleHoodie = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		VariantEditor(h, {
			key: "hoodie",
			props: {
				id: "hoodie",
				label: "Harbor Street hoodie",
				value: {
					options: [{ name: "Size", values: sizes }, { name: "Fit", values: ["Regular"] }],
					variants: sizes.map((size) => ({ values: [size, "Regular"], price: 54, compareAt: size === "L" ? 50 : 68, sku: "", stock: 12, offered: true })),
				},
				price: 54,
				compareAt: true,
				fixedOptions: true,
				suggestions: { Size: ["XS", "S", "M", "L", "XL"], Fit: ["Regular", "Relaxed", "Cropped"] },
				skuPrefix: "HSH",
				locale: "en-US",
			},
		}),
	)

export const example = {
	title: "On sale, with fixed options",
	description: "`compareAt` adds the price before the sale, marked when it isn't above the price. `fixedOptions` keeps the shop's option names, and `suggestions` offers values. To throw edits away, give it a new `key`.",
	order: 2,
}
