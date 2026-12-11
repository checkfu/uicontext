import { Html } from "effect/ui/html"
import { UiSchema } from "effect/ui"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { type Property, Value } from "../../../../src/domain/Record.ts"
import { PropertyPickers } from "../../../../src/PropertyPickers.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, space } from "../../../../src/tokens.stylex.ts"
import { issueFields } from "../_shared/issue-fields.ts"

export const example = {
	title: "Worst case",
	description: "A very long name, forty labels with six picked, another script, a status nobody has heard of, and pickers that can't be changed.",
}

const base = issueFields(color)
const fields: ReadonlyArray<Property> = base.map((field) => {
	if (field.key === "assignee")
		return { ...field, options: [...(field.options ?? []), { value: "aw", label: "Aleksandra Wiśniewska-Kowalczyk-Montgomery", glyph: { _tag: "Person" as const, id: "aw", name: "Aleksandra Wiśniewska-Kowalczyk-Montgomery", agent: false } }] }
	if (field.key === "labels")
		return {
			...field,
			options: [
				...(field.options ?? []),
				{ value: "rtl", label: "واجهة المستخدم", tone: "blue" as const },
				{ value: "cjk", label: "日本語のローカライズ", tone: "green" as const },
				...Array.from({ length: 37 }, (_, i) => ({ value: `area-${i}`, label: `Area ${i + 1}: billing and invoices migration`, tone: "gray" as const })),
			],
		}
	return field
})

const values: Readonly<Record<string, Value>> = { status: "gone", priority: "urgent", assignee: "aw", labels: ["bug", "perf", "design", "rtl", "cjk", "area-0"], due: "2027-12-31" }

const styles = stylex.create({
	stack: { display: "grid", gap: space.xl, maxInlineSize: 520 },
	panel: { maxInlineSize: 220 },
})

const Message = UiSchema.TaggedEnum({ Changed: { key: Schema.String, value: Value } })

export const PickersWorstCase = Html.component({
	name: "PickersWorstCase",
	model: Schema.Struct({ values: Schema.Record(Schema.String, Value) }),
	message: Message,
}).make({
	init: () => ({ values }),
	update: { Changed: ($, { key, value }) => $.evolve({ values: (v) => ({ ...v, [key]: value }) }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.stack)).children(
			PropertyPickers(h, { key: "chips", props: { label: "New issue", look: "chips", fields, values: model.values }, onEmit: { RequestedChange: ({ key, value }) => Message.Changed({ key, value }) } }),
			h.div.attrs(sx(styles.panel)).children(
				PropertyPickers(h, { key: "rows", props: { label: "Properties", look: "rows", fields, values: model.values }, onEmit: { RequestedChange: ({ key, value }) => Message.Changed({ key, value }) } }),
			),
			PropertyPickers(h, { key: "locked", props: { label: "Archived issue", look: "chips", fields, values: model.values, disabled: true }, onEmit: { RequestedChange: () => undefined } }),
		),
})
