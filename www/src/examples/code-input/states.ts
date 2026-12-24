import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { CodeInput } from "../../../../src/CodeInput.ts"
import { FormField } from "../../../../src/FormControls.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({ root: { display: "grid", gap: space.xl, inlineSize: "min(100%, 40rem)" } })

const query = `-- customers who haven't paid this month
select c.name, sum(i.amount) as owed
from customers c
join invoices i on i.customer_id = c.id
where i.paid_at is null
group by c.name`

const Message = UiSchema.TaggedEnum({ EditedQuery: { query: Schema.String }, EditedScript: { script: Schema.String } })

export const QueryAndScript = Html.component({
	name: "QueryAndScript",
	model: Schema.Struct({ query: Schema.String, script: Schema.String }),
	message: Message,
}).make({
	init: () => ({ query, script: "" }),
	update: {
		EditedQuery: ($, { query }) => $.evolve({ query }),
		EditedScript: ($, { script }) => $.evolve({ script }),
	},
	view: (h, { query, script }) =>
		h.div.attrs(sx(styles.root)).children(
			FormField(h, { id: "owed-query", label: "Query" }, (field) =>
				CodeInput(h, {
					field,
					language: "sql",
					value: query,
					problems: query.includes("limit") ? [] : [{ line: 1, message: "There’s no limit, so every customer comes back", tone: "warning" }],
					onInput: (query) => Message.EditedQuery({ query }),
				})),
			FormField(h, { id: "after-script", label: "After it runs", optional: true }, (field) =>
				CodeInput(h, { field, language: "sh", value: script, placeholder: "curl https://…", minRows: 2, onInput: (script) => Message.EditedScript({ script }) })),
			FormField(h, { id: "last-run", label: "Last run" }, (field) =>
				CodeInput(h, { field, language: "json", value: `{ "rows": 128, "ms": 42 }`, readOnly: true, minRows: 1, onInput: (script) => Message.EditedScript({ script }) })),
		),
})

export const example = { title: "Warnings, a placeholder and read-only", order: 1, uses: "input" }
