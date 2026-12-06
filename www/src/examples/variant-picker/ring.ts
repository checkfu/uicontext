import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import type { VariantSet } from "../../../../src/VariantEditor.ts"
import { VariantPicker } from "../../../../src/VariantPicker.ts"

const styles = stylex.create({ card: { display: "grid", gap: space.lg, inlineSize: "min(100%, 26rem)" } })

// a ring: one band width, so it's a line of text; metals priced apart; sizes 4 to 12 in halves, a select
const sizes = Array.from({ length: 17 }, (_, i) => String(4 + i / 2))
const metals = [["Silver", 180], ["Gold", 640], ["Rose gold", 660]] as const
const ring: VariantSet = {
	options: [{ name: "Metal", values: metals.map(([m]) => m) }, { name: "Width", values: ["2 mm"] }, { name: "Size", values: sizes }],
	variants: metals.flatMap(([metal, price]) =>
		sizes.map((size) => ({
			values: [metal, "2 mm", size],
			price: price + (Number(size) >= 10 ? 20 : 0),
			sku: `RING-${metal.slice(0, 2).toUpperCase()}-${size}`,
			stock: metal === "Rose gold" && Number(size) < 6 ? 0 : metal === "Gold" && size === "7" ? 2 : 10,
			offered: !(metal === "Silver" && Number(size) > 11),
		}))),
}

const Message = UiSchema.TaggedEnum({ Picked: { picked: Schema.Array(Schema.NullOr(Schema.String)) } })

export const RingPicker = Html.component({
	name: "RingPicker",
	model: Schema.Struct({ picked: Schema.Array(Schema.NullOr(Schema.String)) }),
	message: Message,
}).make({
	init: () => ({ picked: [null, null, null] }),
	update: { Picked: ($, { picked }) => $.evolve({ picked }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.card)).children(
			VariantPicker(h, { id: "ring", value: ring, picked: model.picked, onPick: (picked) => Message.Picked({ picked }), lowStock: 3 }),
		),
})

export const example = {
	title: "Many sizes",
	description: "Seventeen sizes are a select, each saying when it's sold out. The price is a range until the metal and size are picked; Gold in 7 has two left.",
	order: 1,
}
