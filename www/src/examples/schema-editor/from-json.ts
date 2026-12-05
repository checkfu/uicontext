import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { fromJsonSchema, SchemaEditor } from "../../../../src/SchemaEditor.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 44rem)" } })

// a model's structured output, read from the JSON Schema it was given before
const invoice = fromJsonSchema({
	type: "object",
	properties: {
		vendor: { type: "string", description: "As printed at the top" },
		total: { type: "number" },
		currency: { enum: ["USD", "EUR", "GBP"] },
		lines: {
			type: "array",
			description: "One per line item",
			items: { type: "object", properties: { item: { type: "string" }, amount: { type: "number" }, qty: { type: "integer" } }, required: ["item", "amount"] },
		},
		paid: { type: "boolean" },
	},
	required: ["vendor", "total", "currency"],
})

export const InvoiceOutput = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		SchemaEditor(h, {
			key: "invoice",
			props: { id: "invoice", label: "Invoice fields to extract", value: invoice },
			onEmit: { RequestedChange: () => undefined },
		}),
	)

export const example = { title: "From a JSON Schema", description: "fromJsonSchema reads a schema you have, here a model's structured output with a list of objects inside.", order: 1 }
