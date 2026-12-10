import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../../../src/Sx.ts"
import { SwatchPicker } from "../../../../src/SwatchPicker.ts"
import { color, corner, font, leading, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	paint: (fill: string, ink: string) => ({ backgroundColor: fill, color: ink }),
	wrap: { display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: space.lg },
	note: { inlineSize: 160, minBlockSize: 120, padding: space.md, borderRadius: corner.control, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, fontSize: font.sm, lineHeight: leading.label, color: "#1f2937" },
	plain: { backgroundColor: color.panel, color: color.fg },
})

const fills = [
	{ value: "#fef08a", name: "Lemon" },
	{ value: "#bbf7d0", name: "Mint" },
	{ value: "#bae6fd", name: "Sky" },
	{ value: "#fbcfe8", name: "Blush" },
	{ value: "#1f2937", name: "Charcoal" },
]

const Message = UiSchema.TaggedEnum({ Picked: { fill: Schema.NullOr(Schema.String) } })

// a whiteboard note's fill: large square swatches, and No fill first
export const NoteFill = Html.component({
	name: "NoteFill",
	model: Schema.Struct({ fill: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ fill: "#fef08a" }),
	update: { Picked: ($, { fill }) => $.evolve({ fill: () => fill }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			h.div
				.attrs(sx(styles.note, model.fill === null ? styles.plain : styles.paint(model.fill, model.fill === "#1f2937" ? "#f9fafb" : "#1f2937")))
				.children("Ask Wei about the Q1 freight rates before Friday."),
			SwatchPicker(h, { name: "note-fill", label: "Fill", swatches: fills, value: model.fill, none: "No fill", size: "lg", shape: "square", onChange: (fill) => Message.Picked({ fill }) }),
		),
})

export const example = { title: "Square, with No fill", description: "`none` adds a first swatch for no color; `size` and `shape` fit a toolbar or a panel.", order: 1 }
