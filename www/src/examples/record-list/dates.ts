import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { RecordList } from "../../../../src/RecordList.ts"
import { Item, type Property, Value } from "../../../../src/Property.ts"
import { sx } from "../../../../src/Sx.ts"
import { issueFields, issues } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"

// A date cell opens the kit's calendar beside it: quick picks from the field's `presets`, a box that
// takes "next fri", and the month to click. Record Detail does the same for a date in its panel.

const styles = stylex.create({
	frame: { blockSize: 320, inlineSize: "100%" },
})

const today = "2026-12-02"
const fields: ReadonlyArray<Property> = issueFields.map((field) =>
	field.key === "due"
		? { ...field, presets: [{ label: "Tomorrow", words: "tomorrow" }, { label: "End of this week", words: "fri" }, { label: "In a week", words: "in 1 week" }] }
		: field,
)

const Message = UiSchema.TaggedEnum({ RequestedEdit: { item: Schema.String, key: Schema.String, value: Value } })

export const DueDates = Html.component({
	name: "DueDates",
	model: Schema.Struct({ records: Schema.Array(Item) }),
	message: Message,
}).make({
	init: () => ({ records: issues.filter((issue) => issue.values["status"] === "todo") }),
	update: {
		RequestedEdit: ($, { item, key, value }) =>
			$.evolve({ records: (records) => records.map((r) => (r.id === item ? { ...r, values: { ...r.values, [key]: value } } : r)) }),
	},
	view: (h, { records }) =>
		h.div.attrs(sx(styles.frame)).children(
			RecordList(h, {
				props: {
					label: "Next up",
					records,
					fields,
					columns: [{ key: "priority", at: "start", iconOnly: true }, { key: "due" }, { key: "assignee", iconOnly: true }],
					selectable: false,
					today,
					locale: "en-US",
				},
				onEmit: only({
					RequestedEdit: ({ item, key, value }) => Message.RequestedEdit({ item, key, value }),
				}),
			}),
		),
})

export const example = {
	title: "Dates from the calendar",
	description: "Click a due date, or press Enter on it: pick a day, a quick pick, or type “next fri”. Give a date field `presets` for its quick picks.",
	order: 5,
	stage: "fill",
}
