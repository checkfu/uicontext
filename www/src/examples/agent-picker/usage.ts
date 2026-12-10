import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { AgentPicker } from "../../../../src/AgentPicker.ts"
import { AgentChoice } from "../../../../src/domain/AgentDefault.ts"

const Message = UiSchema.TaggedEnum({ PickedAgent: { choice: AgentChoice } })

// the choice is yours: pass the current one, store what the menu asks for (already kept to what the model takes)
export const Picker = (h: Html.H<typeof Message.Type>, choice: AgentChoice) =>
	AgentPicker(h, {
		models: [
			{ id: "quick", name: "Quick", efforts: ["low", "medium", "high"], fast: true },
			{ id: "deep", name: "Deep", efforts: ["low", "medium", "high", "xhigh", "max"] },
		],
		value: choice,
		onChange: (next) => Message.PickedAgent({ choice: next }),
	})
