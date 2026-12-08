import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { FormConfig, type Property } from "../../../../src/domain/Record.ts"
import { FormBuilder } from "../../../../src/FormBuilder.ts"
import { questionsOf } from "../../../../src/FormBuilder.core.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(18rem, 1fr))", gap: space.xl, inlineSize: "100%", alignItems: "start" },
	said: { margin: 0, fontSize: font.sm, color: color.muted },
	card: { padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
})

const fields: ReadonlyArray<Property> = [
	{ key: "team", label: "Team", kind: "select", options: [{ value: "design", label: "Design" }, { value: "eng", label: "Engineering" }, { value: "sales", label: "Sales" }] },
	{ key: "due", label: "Due", kind: "date" },
	{ key: "notes", label: "Notes", kind: "text" },
	{ key: "status", label: "Status", kind: "select", options: [{ value: "new", label: "New" }] },
]

const first: FormConfig = {
	title: "Ask the launch team",
	description: "We pick requests up within a day.",
	fields: [{ key: "title", label: "What do you need?", required: true }, { key: "team" }, { key: "due", label: "Needed by" }, { key: "status", hidden: true }],
	defaults: { status: "new" },
	success: "Thanks! It’s on the board.",
}

const Message = UiSchema.TaggedEnum({ Saved: { form: FormConfig } })

// the builder, and what the form asks now
export const RequestForm = Html.component({
	name: "RequestForm",
	model: Schema.Struct({ form: FormConfig }),
	message: Message,
}).make({
	init: () => ({ form: first }),
	update: { Saved: ($, { form }) => $.evolve({ form }) },
	view: (h, { form }) =>
		h.div.attrs(sx(styles.grid)).children(
			h.div.attrs(sx(styles.card)).children(FormBuilder(h, { props: { label: "Request form", fields, form, titleLabel: "Request" }, onEmit: { RequestedForm: ({ form }) => Message.Saved({ form }) } })),
			h.p.attrs({ role: "status", ...sx(styles.said) }).children(`${form.closed === undefined ? "Asks" : "Closed. Would ask"}: ${questionsOf(fields, form, "Request").filter((q) => q.asked).map((q) => `${q.entry?.label ?? q.name}${q.entry?.required === true ? " *" : ""}`).join(", ")}`),
		),
})

export const example = { title: "A request form" }
