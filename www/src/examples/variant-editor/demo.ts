import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { rebuildVariants, VariantEditor, VariantSet } from "../../../../src/VariantEditor.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 48rem)" },
	said: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted },
})

const options = [
	{ name: "Size", values: ["S", "M", "L", "XL"] },
	{ name: "Color", values: ["Black", "Sand"] },
]
const stock: Record<string, number> = { "S / Black": 12, "M / Black": 30, "L / Black": 22, "XL / Black": 4, "S / Sand": 8, "M / Sand": 18, "L / Sand": 0, "XL / Sand": 0 }

// a shirt in four sizes and two colors; XL costs more, one is out of stock and not offered
export const shirt: VariantSet = {
	options,
	variants: rebuildVariants(options, [], 48).map((v) => {
		const key = v.values.join(" / ")
		return { ...v, price: v.values[0] === "XL" ? 52 : 48, stock: stock[key] ?? 0, offered: key !== "XL / Sand", sku: key === "M / Black" ? "TEE-M-BLA" : "" }
	}),
}

const Message = UiSchema.TaggedEnum({ Changed: { value: VariantSet } })

export const Shirt = Html.component({
	name: "Shirt",
	model: Schema.Struct({ value: VariantSet, said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ value: shirt, said: "" }),
	update: { Changed: ($, { value }) => $.evolve({ value, said: `Saved ${value.variants.length} variants.` }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			VariantEditor(h, {
				key: "shirt",
				props: { label: "Variants", value: model.value, price: 48, skuPrefix: "TEE", locale: "en-US" },
				onEmit: { RequestedChange: ({ value }) => Message.Changed({ value }) },
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.said) }).children(model.said),
		),
})

export const example = { title: "A shirt", description: "Add a size or a color and rows appear, keeping what's typed. Tick rows to set a price or stock at once; Fill SKUs writes the empty ones. Enter moves down a column." }
