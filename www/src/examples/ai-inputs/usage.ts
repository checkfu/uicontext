import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { AiInputs } from "../../../../src/AiInputs.ts"
import { AiInput } from "../../../../src/domain/AiInput.ts"

const Message = UiSchema.TaggedEnum({ Attached: { inputs: Schema.Array(AiInput) }, Detached: { id: Schema.String } })

// the list lives in your Model and goes with the ask; upload each `uri` when it's sent
export const Attachments = (h: Html.H<typeof Message.Type>, inputs: ReadonlyArray<AiInput>, asking: boolean) =>
	AiInputs(h, {
		key: "inputs",
		props: { inputs, disabled: asking },
		onEmit: { Added: ({ inputs: added }) => Message.Attached({ inputs: added }), Removed: ({ id }) => Message.Detached({ id }) },
	})
