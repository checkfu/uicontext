import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AgentPicker } from "../../../../src/AgentPicker.ts"
import { AgentChoice } from "../../../../src/domain/AgentDefault.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { agentHarnesses, agentModels } from "../_shared/agent-models.ts"

export const example = {
	title: "Agent, model, effort and fast mode",
	description: "Quill 4 takes three efforts and has a fast mode; Quill 4 Deep thinks up to Max; Ember Pro takes neither. Switch models and the effort you can't keep falls back to Default.",
	order: 1,
}

const Message = UiSchema.TaggedEnum({ Picked: { choice: AgentChoice } })

const styles = stylex.create({
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.lg },
	note: { color: color.muted, fontSize: font.sm },
})

export const Agents = Html.component({
	name: "AgentPickerExample",
	model: Schema.Struct({ choice: AgentChoice }),
	message: Message,
}).make({
	init: () => ({ choice: { harness: "studio", model: "quill-4", effort: "high" as const, fast: false } }),
	update: { Picked: ($, { choice }) => $.evolve({ choice }) },
	view: (h, model) => h.div.attrs(sx(styles.row)).children(
		AgentPicker(h, { models: agentModels, agents: agentHarnesses, value: model.choice, onChange: (choice) => Message.Picked({ choice }) }),
		h.span.attrs({ role: "status", ...sx(styles.note) }).children(`Runs ${agentHarnesses.find((a) => a.id === model.choice.harness)?.name ?? ""}`),
	),
})
