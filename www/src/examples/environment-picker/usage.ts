import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { EnvironmentPicker } from "../../../../src/EnvironmentPicker.ts"

const Message = UiSchema.TaggedEnum({ PickedEnvironment: { id: Schema.NullOr(Schema.String) }, AskedNew: {} })

// the environment is yours: pass its id (null for none), store what the menu asks for
export const Picker = (h: Html.H<typeof Message.Type>, id: string | null) =>
	EnvironmentPicker(h, {
		environments: [{ id: "web", name: "fieldwork/web", repo: "fieldwork/web", location: "cloud" }],
		value: id,
		allowNone: true,
		onChange: (next) => Message.PickedEnvironment({ id: next }),
		onCreate: Message.AskedNew(),
	})
