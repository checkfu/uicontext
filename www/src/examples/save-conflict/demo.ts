import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { acceptsSave, inConflict, type SaveEvent, SaveConflict, SaveState, savedState, stepSave } from "../../../../src/SaveConflict.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"

// a school trip's packing list that two teachers keep: type, then press "Ana saves" before you
// click away, and the list waits for you to choose
const styles = stylex.create({
	page: { display: "grid", gap: space.md, maxInlineSize: 520 },
	meta: { margin: 0, color: color.muted, fontSize: font.sm },
	row: { display: "flex", gap: space.sm },
	list: { padding: space.sm, font: "inherit", color: color.fg, backgroundColor: color.panel, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control },
})

const Message = UiSchema.TaggedEnum({ Typed: { text: Schema.String }, Paused: {}, OtherSaved: {}, KeptMine: {}, TookTheirs: {} })

const Model = Schema.Struct({ text: Schema.String, version: Schema.Number, by: Schema.String, typed: Schema.NullOr(Schema.String), save: SaveState })

// the store: a save goes unless someone saved after the version it started from
const step = (model: typeof Model.Type, event: SaveEvent): typeof Model.Type => {
	const next = stepSave(model.save, event)
	if (next.save === null) return { ...model, save: next.state, typed: next.state.unsaved || next.state.conflict ? model.typed : null }
	if (!acceptsSave(model.version, next.save)) return { ...model, save: stepSave(next.state, { _tag: "Refused" }).state }
	return { ...model, text: model.typed ?? model.text, version: model.version + 1, by: "You", typed: null, save: next.state }
}

export const SaveConflictDemo = Html.component({
	name: "SaveConflictDemo",
	model: Model,
	message: Message,
}).make({
	init: () => ({ text: "Water bottle\nPacked lunch\nRain jacket", version: 4, by: "Ana", typed: null, save: savedState }),
	update: {
		Typed: ($, { text }) => ({ ...step($.model, { _tag: "Edited", version: $.model.version }), typed: text }),
		Paused: ($) => step($.model, { _tag: "Paused", version: $.model.version }),
		OtherSaved: ($) => $.evolve({ text: "Water bottle\nPacked lunch\nRain jacket\nSun hat", version: (v) => v + 1, by: "Ana" }),
		KeptMine: ($) => step($.model, { _tag: "KeptMine", version: $.model.version }),
		TookTheirs: ($) => step($.model, { _tag: "TookTheirs" }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.page)).children(
			inConflict(model.save, model.version) && SaveConflict(h, { who: model.by, when: "just now", onKeepMine: Message.KeptMine(), onTakeTheirs: Message.TookTheirs() }),
			h.textarea.attrs({ "aria-label": "Packing list", rows: "5", ...sx(styles.list) })
				.value(model.typed ?? model.text)
				.on("input", ({ value }) => Message.Typed({ text: value }))
				.on("blur", Message.Paused()),
			h.p.attrs(sx(styles.meta)).children(`Version ${model.version}, saved by ${model.by}${model.save.unsaved ? " · unsaved" : ""}`),
			h.div.attrs(sx(styles.row)).children(Button(h, { size: "sm", emphasis: "ghost" }).on("click", Message.OtherSaved()).children("Ana saves")),
		),
})

export const example = { title: "Two teachers, one list", description: "`stepSave` decides when to save; a save that started from an older version waits for a choice." }
