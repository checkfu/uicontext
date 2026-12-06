import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { formatMoney } from "../../../../src/domain/Format.ts"
import { LineItem, LineItems } from "../../../../src/LineItems.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.lg, inlineSize: "min(100%, 44rem)" },
	foot: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md, fontSize: font.sm, color: color.muted },
})

const Message = UiSchema.TaggedEnum({ Edited: { lines: Schema.Array(LineItem), total: Schema.Number } })

// a quote started empty: type a line, press Enter, type the next; the app keeps the lines and total
export const NewQuote = Html.component({
	name: "NewQuote",
	model: Schema.Struct({ lines: Schema.Array(LineItem), total: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ lines: [], total: 0 }),
	update: { Edited: ($, { lines, total }) => $.evolve({ lines, total }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			LineItems(h, {
				key: "quote",
				props: { id: "quote", label: "Quote for Harbor Street Bakery", value: model.lines },
				onEmit: { RequestedChange: ({ value, total }) => Message.Edited({ lines: value, total }) },
			}),
			h.div.attrs(sx(styles.foot)).children(
				h.span.children(model.lines.length === 0 ? "Nothing to send yet." : `Ready to send: ${formatMoney(model.total)}`),
				Button(h, { tone: "primary" }).disabled(model.lines.length === 0).children("Send quote"),
			),
		),
})

export const example = { title: "Starting empty", description: "No `taxRates`, so no tax column. Type a line and press Enter for the next.", order: 1, uses: "button" }
