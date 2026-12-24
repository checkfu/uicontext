import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { CodeInput, type CodeProblem } from "../../../../src/CodeInput.ts"
import { ReadingDirectionProvider } from "../../../../src/Direction.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { longTitle, longUrl } from "../_shared/worst-data.ts"

const styles = stylex.create({ root: { display: "grid", gap: space.lg, inlineSize: "min(100%, 40rem)" } })

const record = (i: number) => [`export const customer${i} = {`, `\tname: "Customer ${i}",`, `\tseats: ${i * 3}, // paid`, `\tplan: \`team`, `\t  since ${2000 + (i % 26)}\`,`, `\tactive: ${i % 2 === 0},`, "}", ""].join("\n")
const file = Array.from({ length: 250 }, (_, i) => record(i)).join("\n")

// tabs mid-line, letters twice as wide, right-to-left words, faces, a token with nowhere to break, and a line break at the end
const mixed = `{\n\t"title":\t"${longTitle}",\n\t"ja": "ワークスペースへようこそ",\n\t"ar": "مرحبًا بك يا {name}",\n\t"face": "🦊👩‍👩‍👧 e\u0301",\n\t"token": "${"eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9".repeat(5)}",\n\t"url": "${longUrl}"   \n}\n\n`

const problems: ReadonlyArray<CodeProblem> = [
	{ line: 2, message: longTitle, tone: "warning" },
	{ line: 6, message: "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9".repeat(3), tone: "error" },
	{ line: 6, message: "J", tone: "warning" },
	{ line: 7, message: "Unknown key", tone: "warning" },
	{ line: 400, message: "Past the end", tone: "warning" },
]

const Message = UiSchema.TaggedEnum({ EditedFile: { value: Schema.String }, EditedMixed: { value: Schema.String } })

// a file of 2,000 lines, then a page read right to left
export const CodeInputWorstCase = Html.component({
	name: "CodeInputWorstCase",
	model: Schema.Struct({ file: Schema.String, mixed: Schema.String }),
	message: Message,
}).make({
	init: () => ({ file, mixed }),
	update: {
		EditedFile: ($, { value }) => $.evolve({ file: value }),
		EditedMixed: ($, { value }) => $.evolve({ mixed: value }),
	},
	view: (h, { file, mixed }) =>
		h.div.attrs(sx(styles.root)).children(
			CodeInput(h, { key: "file", label: "File", language: "ts", value: file, indent: "\t", maxRows: 12, onInput: (value) => Message.EditedFile({ value }) }),
			ReadingDirectionProvider(h, {
				props: { direction: "rtl" },
				view: (dir) =>
					h.div.attrs({ dir, lang: "ar", ...sx(styles.root) }).children(
						CodeInput(h, { key: "mixed", label: "تمرير", language: "json", value: mixed, problems, onInput: (value) => Message.EditedMixed({ value }) }),
						CodeInput(h, { key: "wrapped", label: "التفاف", language: "json", value: mixed, problems: [], wrap: true, onInput: (value) => Message.EditedMixed({ value }) }),
						CodeInput(h, { key: "disabled", label: "معطّل", value: "w", minRows: 1, disabled: true, onInput: (value) => Message.EditedMixed({ value }) }),
					),
			}),
		),
})

export const example = { title: "Worst case" }
