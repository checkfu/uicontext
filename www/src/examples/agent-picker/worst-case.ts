import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AgentPicker, type AgentPickerModel } from "../../../../src/AgentPicker.ts"
import { AgentChoice } from "../../../../src/domain/AgentDefault.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle } from "../_shared/worst-data.ts"

export const example = {
	title: "Worst case",
	description: "A long model name at Max effort with fast mode, 14 models, a model the list no longer has, and a model that takes no effort and has no fast mode.",
}

const models: ReadonlyArray<AgentPickerModel> = [
	{ id: "long", name: longTitle, description: germanLabel, efforts: ["low", "medium", "high", "xhigh", "max"], fast: true },
	{ id: "ja", name: "推論モデル 大", efforts: ["low", "high"] },
	{ id: "plain", name: "P" },
	...Array.from({ length: 11 }, (_, i): AgentPickerModel => ({ id: `m${i}`, name: `Model ${i + 1}`, efforts: ["low", "medium"] })),
]

const Message = UiSchema.TaggedEnum({ Picked: { at: Schema.Number, choice: AgentChoice } })

const styles = stylex.create({ rows: { display: "grid", gap: space.lg, minWidth: 0 } })

export const Worst = Html.component({
	name: "AgentPickerWorst",
	model: Schema.Struct({ choices: Schema.Array(AgentChoice) }),
	message: Message,
}).make({
	init: () => ({ choices: [
		{ harness: "", model: "long", effort: "max" as const, fast: true },
		{ harness: "", model: "retired", effort: "default" as const, fast: false },
		{ harness: "", model: "plain", effort: "default" as const, fast: false },
	] }),
	update: { Picked: ($, { at, choice }) => $.evolve({ choices: $.model.choices.map((c, i) => (i === at ? choice : c)) }) },
	view: (h, model) => h.div.attrs(sx(styles.rows)).children(model.choices.map((choice, at) =>
		h.div.key(String(at)).children(AgentPicker(h, { key: `p${at}`, models, value: choice, onChange: (next) => Message.Picked({ at, choice: next }) })))),
})
