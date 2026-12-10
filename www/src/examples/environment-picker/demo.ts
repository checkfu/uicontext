import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { EnvironmentPicker } from "../../../../src/EnvironmentPicker.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { sampleDevices, sampleEnvironments } from "../_shared/environments.ts"

export const example = {
	title: "Where it runs",
	description: "Two environments in the cloud and one on a desk computer. Docs is still setting up and the laptop is closed, so neither can be picked. No environment is for a session that only talks.",
	order: 1,
}

const Message = UiSchema.TaggedEnum({ Picked: { id: Schema.NullOr(Schema.String) }, AskedNew: {} })

const styles = stylex.create({
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.lg },
	note: { color: color.muted, fontSize: font.sm },
})

export const Environments = Html.component({
	name: "EnvironmentPickerExample",
	model: Schema.Struct({ id: Schema.NullOr(Schema.String), asked: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ id: "web", asked: false }),
	update: { Picked: ($, { id }) => $.evolve({ id, asked: false }), AskedNew: ($) => $.evolve({ asked: true }) },
	view: (h, model) => h.div.attrs(sx(styles.row)).children(
		EnvironmentPicker(h, {
			environments: sampleEnvironments, devices: sampleDevices, value: model.id, allowNone: true,
			onChange: (id) => Message.Picked({ id }), onCreate: Message.AskedNew(),
		}),
		h.span.attrs({ role: "status", ...sx(styles.note) }).children(model.asked ? "Pick a repository to set up" : model.id === null ? "Talks only" : ""),
	),
})
