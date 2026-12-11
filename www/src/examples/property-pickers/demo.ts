import { Html } from "effect/ui/html"
import { UiSchema } from "effect/ui"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Value } from "../../../../src/domain/Record.ts"
import { PropertyPickers } from "../../../../src/PropertyPickers.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, space } from "../../../../src/tokens.stylex.ts"
import { issueFields, issueValues } from "../_shared/issue-fields.ts"

// One issue, picked two ways: chips, as a create dialog shows them, and rows, as a side panel does.
// Open a field and type a digit to pick: 1 is the first choice, 0 clears it.

const fields = issueFields(color)

const styles = stylex.create({
	stack: { display: "grid", gap: space.xl, maxInlineSize: 520 },
	panel: { maxInlineSize: 260 },
})

const Message = UiSchema.TaggedEnum({ Changed: { key: Schema.String, value: Value } })

export const Pickers = Html.component({
	name: "PickersDemo",
	model: Schema.Struct({ values: Schema.Record(Schema.String, Value) }),
	message: Message,
}).make({
	init: () => ({ values: { ...issueValues, status: "doing", assignee: "ada", labels: ["bug"] } }),
	update: { Changed: ($, { key, value }) => $.evolve({ values: (v) => ({ ...v, [key]: value }) }) },
	view: (h, model) => {
		const pickers = (look: "chips" | "rows") =>
			PropertyPickers(h, {
				key: look,
				props: { label: look === "chips" ? "New issue" : "Properties", look, fields, values: model.values, prompts: { assignee: "Assign" }, shortcuts: [{ key: "S", field: "status" }, { key: "P", field: "priority" }, { key: "A", field: "assignee" }] },
				onEmit: { RequestedChange: ({ key, value }) => Message.Changed({ key, value }) },
			})
		return h.div.attrs(sx(styles.stack)).children(pickers("chips"), h.div.attrs(sx(styles.panel)).children(pickers("rows")))
	},
})

export const example = {
	title: "Chips and rows",
	description: "The same fields as a create dialog's chips and a side panel's rows. Open one and type a digit: 1 picks the first choice.",
	order: 1,
}
