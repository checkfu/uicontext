import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Histogram } from "../../../../src/charts/Histogram.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.lg, inlineSize: "min(100%, 30rem)" },
	list: { display: "grid", gap: space.xs, margin: 0, padding: 0, listStyle: "none", fontSize: font.sm, color: color.fg },
	row: { display: "flex", justifyContent: "space-between", gap: space.md },
	price: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	note: { margin: 0, fontSize: font.xs, color: color.muted },
})

// a homeware shop's lamps, by price in dollars
const names = ["Harbor desk lamp", "Birchwood floor lamp", "Pebble night light", "Arc reading lamp", "Linen pendant", "Brass wall light", "Clip lamp", "Glass globe", "Oak tripod lamp", "Paper lantern"]
export const lamps = Array.from({ length: 140 }, (_, i) => ({
	id: `l${i}`,
	name: `${names[i % names.length]}${i >= names.length ? ` ${Math.floor(i / names.length) + 1}` : ""}`,
	price: Math.round(18 + ((i * 37) % 97) * 1.6 + (i % 7 === 0 ? 120 : 0) + (i % 13 === 0 ? 70 : 0)),
}))

const Range = Schema.Tuple([Schema.Number, Schema.Number])
const Message = UiSchema.TaggedEnum({ Moved: { range: Range }, Settled: { range: Range } })

export const PriceFilter = Html.component({
	name: "PriceFilter",
	model: Schema.Struct({ range: Range, applied: Range }),
	message: Message,
}).make({
	init: () => ({ range: [40, 160], applied: [40, 160] }),
	update: {
		Moved: ($, { range }) => $.evolve({ range }),
		// the list filters when the person lets go, not on every step of a drag
		Settled: ($, { range }) => $.evolve({ range, applied: range }),
	},
	view: (h, model) => {
		const shown = lamps.filter((l) => l.price >= model.applied[0] && l.price <= model.applied[1]).sort((a, b) => a.price - b.price)
		return h.div.attrs(sx(styles.wrap)).children(
			Histogram(h, {
				key: "price",
				props: {
					id: "price",
					label: "Price",
					values: lamps.map((l) => l.price),
					unit: "lamp",
					domain: [0, 400],
					bins: 20,
					range: model.range,
					step: 5,
					height: 96,
					format: { style: "currency", currency: "USD", digits: 0 },
					locale: "en-US",
				},
				onEmit: { ChangedRange: ({ range }) => Message.Moved({ range }), CommittedRange: ({ range }) => Message.Settled({ range }) },
			}),
			h.ul.attrs({ "aria-label": "Lamps in range", ...sx(styles.list) }).children(
				shown.slice(0, 5).map((l) => h.li.key(l.id).attrs(sx(styles.row)).children(h.span.children(l.name), h.span.attrs(sx(styles.price)).children(`$${l.price}`))),
			),
			h.p.attrs(sx(styles.note)).children(shown.length > 5 ? `and ${shown.length - 5} more` : ""),
		)
	},
})

export const example = { title: "Price filter", description: "Drag either end, or press a bar to pick its span (Shift-press to stretch to it). The list filters when you let go.", order: 1 }
