import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { Dialog, DialogBody } from "../../../../src/Dialog.ts"
import { FormField, Textarea } from "../../../../src/FormControls.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	stack: { display: "grid", justifyItems: "center", gap: space.lg },
	note: { margin: 0, color: color.muted, fontSize: font.sm },
	text: { minBlockSize: 160, resize: "vertical" },
})

const Message = UiSchema.TaggedEnum({
	ClickedWrite: {},
	ClickedCancel: {},
	ToggledExpanded: { on: Schema.Boolean },
	UpdatedText: { text: Schema.String },
	Submitted: {},
})

export const RecipeNoteDialog = Html.component({
	name: "RecipeNoteDialog",
	model: Schema.Struct({ open: Schema.Boolean, expanded: Schema.Boolean, text: Schema.String, saved: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ open: false, expanded: false, text: "", saved: 0 }),
	update: {
		ClickedWrite: ($) => $.evolve({ open: true }),
		ClickedCancel: ($) => $.evolve({ open: false }),
		ToggledExpanded: ($, { on }) => $.evolve({ expanded: on }),
		UpdatedText: ($, { text }) => $.evolve({ text }),
		Submitted: ($) => $.evolve({ open: false, text: "", saved: $.model.saved + 1 }),
	},
	view: (h, { open, expanded, text, saved }) =>
		h.div.attrs(sx(styles.stack)).children(
			Button(h, { tone: "primary" }).on("click", Message.ClickedWrite()).children("Add a note"),
			h.p.attrs({ role: "status", ...sx(styles.note) }).children(saved === 0 ? "No notes on this recipe yet." : `${saved} saved.`),
			Dialog(h, {
				open,
				onOpenChange: () => Message.ClickedCancel(),
				title: "Note on sourdough loaf",
				// the caller keeps `expanded`; the header's button asks to change it
				expanded,
				onExpandedChange: (on) => Message.ToggledExpanded({ on }),
				onSubmit: Message.Submitted(),
				children: DialogBody(h, [
					FormField(h, { id: "recipe-note", label: "Note" }, (attrs) =>
						Textarea(h, { style: styles.text })
							.attrs({ ...attrs, placeholder: "Proofed 14 hours in the fridge; crumb was tighter…" })
							.value(text)
							.on("input", ({ value }) => Message.UpdatedText({ text: value }))),
				]),
				footer: [
					Button(h, { emphasis: "outline" }).on("click", Message.ClickedCancel()).children("Cancel"),
					Button(h, { tone: "primary", type: "submit" }).children("Save note"),
				],
			}),
		),
})

export const example = {
	title: "Expandable",
	description: "The header's button fills the page for a long note and shrinks it back. On a phone the sheet is full already.",
	order: 3,
	uses: "input",
}
