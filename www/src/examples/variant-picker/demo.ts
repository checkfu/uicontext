import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import type { VariantSet } from "../../../../src/VariantEditor.ts"
import { VariantPicker, variantOf } from "../../../../src/VariantPicker.ts"

const styles = stylex.create({
	card: { display: "grid", gap: space.lg, inlineSize: "min(100%, 26rem)" },
	title: { margin: 0, fontSize: font.lg, fontWeight: 600 },
	added: { margin: 0, fontSize: font.sm, color: color.muted, minBlockSize: "1.4em" },
})

// a tee in three colors and five sizes: Sand isn't made in XL, and two are sold out
const row = (c: string, s: string, stock: number | null, offered = true) => ({ values: [c, s], price: s === "XL" ? 52 : 48, sku: `TEE-${c.slice(0, 3).toUpperCase()}-${s}`, stock, offered })
export const tee: VariantSet = {
	options: [{ name: "Color", values: ["Black", "Sand", "Moss"] }, { name: "Size", values: ["XS", "S", "M", "L", "XL"] }],
	variants: [
		row("Black", "XS", 4), row("Black", "S", 12), row("Black", "M", 0), row("Black", "L", 9), row("Black", "XL", 3),
		row("Sand", "XS", 6), row("Sand", "S", 8), row("Sand", "M", 15), row("Sand", "L", 2), row("Sand", "XL", 0, false),
		row("Moss", "XS", 0), row("Moss", "S", 0), row("Moss", "M", 0), row("Moss", "L", 0), row("Moss", "XL", 0),
	],
}
export const teeSwatches = { Black: "#18181b", Sand: "#d6c7a1", Moss: "#5f7f6a" }

const Message = UiSchema.TaggedEnum({ Picked: { picked: Schema.Array(Schema.NullOr(Schema.String)) }, PressedAdd: {} })

export const TeePicker = Html.component({
	name: "TeePicker",
	model: Schema.Struct({ picked: Schema.Array(Schema.NullOr(Schema.String)), missing: Schema.Boolean, added: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ picked: ["Black", null], missing: false, added: null }),
	update: {
		Picked: ($, { picked }) => $.evolve({ picked, missing: false, added: null }),
		PressedAdd: ($) => {
			const v = variantOf(tee, $.model.picked)
			if (v === undefined) return $.evolve({ missing: true })
			if (v.stock === 0) return $.model
			return $.evolve({ added: `Added the ${v.values.join(", ")} tee to your bag.` })
		},
	},
	view: (h, model) => {
		const v = variantOf(tee, model.picked)
		return h.div.attrs(sx(styles.card)).children(
			h.h3.attrs(sx(styles.title)).children("Harbor Street heavyweight tee"),
			VariantPicker(h, { id: "tee", value: tee, picked: model.picked, swatches: teeSwatches, missing: model.missing, onPick: (picked) => Message.Picked({ picked }) }),
			Button(h, { tone: "primary" })
				.attrs({ "aria-disabled": v?.stock === 0 ? "true" : undefined })
				.on("click", Message.PressedAdd())
				.children(v?.stock === 0 ? "Sold out" : "Add to bag"),
			h.p.attrs({ role: "status", ...sx(styles.added) }).children(model.added ?? ""),
		)
	},
})

export const example = {
	title: "A tee",
	uses: "button",
	description: "Pick Moss: every size is sold out, struck through. Pick Sand: XL is dashed, as it isn't made in Sand, and picking it clears the color. Press Add with no size to see it asked for.",
}
