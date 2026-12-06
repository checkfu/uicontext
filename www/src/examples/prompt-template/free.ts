import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { PromptTemplate } from "../../../../src/PromptTemplate.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 44rem)" } })

// a team's own saved prompt: no list from the app, so every name it uses is listed with a sample field
const value = "Summarize {{doc}} for {{audience}} in {{length}} bullet points. Keep the numbers exact and say what's still undecided."

const Message = UiSchema.TaggedEnum({ Edited: { text: Schema.String } })

export const SavedPrompt = Html.component({
	name: "SavedPrompt",
	model: Schema.Struct({ text: Schema.String }),
	message: Message,
}).make({
	init: () => ({ text: value }),
	update: { Edited: ($, { text }) => $.evolve({ text }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			PromptTemplate(h, {
				key: "saved",
				props: { id: "saved", label: "Saved prompt", value: model.text, rows: 3, placeholder: "Write a prompt. Put {{name}} where a value goes." },
				onEmit: { RequestedChange: ({ value }) => Message.Edited({ text: value }) },
			}),
		),
})

export const example = { title: "Variables the writer makes up", description: "Without `variables`, any name goes: each is listed so it can be tried with a sample.", order: 1 }
