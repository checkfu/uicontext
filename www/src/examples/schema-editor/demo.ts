import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { SchemaEditor, SchemaField } from "../../../../src/SchemaEditor.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 44rem)" },
	said: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted },
})

// the parameters of an agent's tool that files a ticket
export const ticketTool: ReadonlyArray<SchemaField> = [
	{ id: "title", parent: null, name: "title", type: "string", description: "One line that says what's wrong", required: true },
	{ id: "priority", parent: null, name: "priority", type: "enum", description: "How soon it needs a person", required: true, values: ["urgent", "high", "normal", "low"] },
	{ id: "labels", parent: null, name: "labels", type: "array", items: "string", description: "Existing labels only", required: false },
	{ id: "customer", parent: null, name: "customer", type: "object", description: "Who reported it, when it came from a customer", required: false },
	{ id: "c-email", parent: "customer", name: "email", type: "string", description: "", required: true },
	{ id: "c-plan", parent: "customer", name: "plan", type: "string", description: "Their plan, to set the response time", required: false },
	{ id: "estimate", parent: null, name: "estimate", type: "integer", description: "Points, when the agent can tell", required: false },
]

const Message = UiSchema.TaggedEnum({ Changed: { value: Schema.Array(SchemaField), valid: Schema.Boolean } })

export const TicketTool = Html.component({
	name: "TicketTool",
	model: Schema.Struct({ said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ said: "" }),
	update: { Changed: ($, { value, valid }) => $.evolve({ said: valid ? `Saved ${value.length} fields.` : "Not saved: a field needs a fix." }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			SchemaEditor(h, {
				key: "tool",
				props: { label: "create_ticket parameters", value: ticketTool },
				onEmit: { RequestedChange: ({ value, valid }) => Message.Changed({ value, valid }) },
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.said) }).children(model.said),
		),
})

export const example = { title: "A tool's parameters", description: "Enter in a name adds the next field; Alt with Up or Down moves one. Make a field an object or a list of objects to put fields inside. JSON Schema shows what the agent is given." }
