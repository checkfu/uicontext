import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { buttonStyle } from "../../../../src/Button.ts"
import { Popover, type PopoverAlign, type PopoverSide, PopoverTrigger } from "../../../../src/Popover.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	row: { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: space.md },
	note: { margin: 0, padding: space.md, maxInlineSize: 220, fontSize: font.sm, color: color.muted },
})

const spots: ReadonlyArray<{ readonly side: PopoverSide; readonly align: PopoverAlign }> = [
	{ side: "bottom", align: "start" },
	{ side: "bottom", align: "end" },
	{ side: "top", align: "start" },
	{ side: "top", align: "end" },
	{ side: "right", align: "start" },
]

const Message = UiSchema.TaggedEnum({ Toggled: { placement: Schema.String, open: Schema.Boolean } })

export const Placements = Html.component({
	name: "PopoverPlacements",
	model: Schema.Struct({ open: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ open: null }),
	update: {
		Toggled: ($, { placement, open }) =>
			$.evolve({ open: open ? placement : $.model.open === placement ? null : $.model.open }),
	},
	view: (h, { open }) =>
		h.div.attrs(sx(styles.row)).children(
			spots.map(({ side, align }) => {
				const placement = `${side} ${align}`
				return h.div.key(placement).children(
					PopoverTrigger(h, { target: `placement-${side}-${align}`, style: buttonStyle() }).children(placement),
					Popover(h, {
						id: `placement-${side}-${align}`,
						open: open === placement,
						side,
						align,
						label: placement,
						onOpenChange: (next) => Message.Toggled({ placement, open: next }),
						children: [h.p.attrs(sx(styles.note)).children("Near a screen edge it flips to the side with room.")],
					}),
				)
			}),
		),
})

export const example = {
	title: "Placements",
	description: "`side` picks the side of the trigger and `align` the edge it lines up with; when there's no room there, the popover flips to the other side.",
	order: 1,
}
