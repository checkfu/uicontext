import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { aiInputsWith, sampleVoiceNotes } from "../../../../src/AiInputs.ts"
import { AiInput } from "../../../../src/domain/AiInput.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({ page: { display: "grid", gap: space.md, inlineSize: "min(100%, 36rem)" } })

// the docs record a short silent note rather than ask for the microphone
const Inputs = aiInputsWith(sampleVoiceNotes())

const Message = UiSchema.TaggedEnum({ Attached: { inputs: Schema.Array(AiInput) }, Detached: { id: Schema.String } })

export const AiInputsDemo = Html.component({
	name: "AiInputsDemo",
	model: Schema.Struct({ inputs: Schema.Array(AiInput) }),
	message: Message,
}).make({
	init: () => ({ inputs: [] }),
	update: {
		Attached: ($, { inputs }) => $.evolve({ inputs: (held) => [...held, ...inputs] }),
		Detached: ($, { id }) => $.evolve({ inputs: (held) => held.filter((i) => i.id !== id) }),
	},
	view: (h, model) => h.div.attrs(sx(styles.page)).children(
		Inputs(h, { key: "inputs", props: { inputs: model.inputs }, onEmit: { Added: ({ inputs }) => Message.Attached({ inputs }), Removed: ({ id }) => Message.Detached({ id }) } }),
	),
})

export const example = { title: "With what you write", description: "Attach, drop or paste pictures and PDFs, or record a voice note. The page holds the list." }
