import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { CodeInput, type CodeProblem } from "../../../../src/CodeInput.ts"
import { FormField } from "../../../../src/FormControls.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ root: { inlineSize: "min(100%, 40rem)" } })

const start = `{
  "name": "checkout",
  "region": "fra1",
  "timeout": 30,
  "retries": {
    "limit": 5,
    "backoff": "exponential"
  },
  "notify": ["#payments", "#on-call"]
}`

/** What the browser says is wrong with some JSON, on its line. Safari names no line: the last one stands in. */
const jsonProblems = (text: string): ReadonlyArray<CodeProblem> => {
	try {
		JSON.parse(text)
		return []
	} catch (error) {
		const said = String(error instanceof Error ? error.message : error)
		const at = /position (\d+)/u.exec(said)?.[1]
		const line = /line (\d+)/u.exec(said)?.[1] ?? text.slice(0, at === undefined ? undefined : Number(at)).split("\n").length
		return [{ line: Number(line), message: said.replace(/^JSON(?:\.parse|\s+Parse error)?:\s*/u, "").replace(/(?: in JSON)? at (?:position|line) .*$/u, ""), tone: "error" }]
	}
}

const Message = UiSchema.TaggedEnum({ EditedConfig: { config: Schema.String } })

export const DeployConfig = Html.component({
	name: "DeployConfig",
	model: Schema.Struct({ config: Schema.String }),
	message: Message,
}).make({
	init: () => ({ config: start }),
	update: { EditedConfig: ($, { config }) => $.evolve({ config }) },
	view: (h, { config }) =>
		h.div.attrs(sx(styles.root)).children(
			FormField(h, { id: "deploy-config", label: "Configuration", description: "Used from the next deploy on." }, (field) =>
				CodeInput(h, { field, language: "json", value: config, problems: jsonProblems(config), onInput: (config) => Message.EditedConfig({ config }) })),
		),
})

export const example = { title: "A config with its errors", description: "Take out a comma: the line it breaks is marked as you type.", uses: "input" }
