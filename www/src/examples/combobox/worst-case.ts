import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Combobox, type ComboboxOption } from "../../../../src/Picker.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle, worstPeople } from "../_shared/worst-data.ts"
import { unassigned } from "./options.ts"

const styles = stylex.create({
	panel: {
		display: "grid",
		gridTemplateColumns: "6rem minmax(0, 1fr)",
		alignItems: "center",
		columnGap: space.md,
		rowGap: space.xs,
		inlineSize: "min(100%, 20rem)",
	},
	label: { fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
})

// hard names first, then 1,284 people to filter through
const everyone: ReadonlyArray<ComboboxOption> = [
	...worstPeople,
	...Array.from({ length: 1284 - worstPeople.length }, (_, i) => {
		const name = `Member ${String(i + 1).padStart(4, "0")}`
		return { value: `m${i}`, label: name, glyph: { _tag: "Person" as const, id: `m${i}`, name, agent: false } }
	}),
]

// a label that wraps in its menu and cuts off on its button, one long German word, emoji, Chinese, Arabic
const labels: ReadonlyArray<ComboboxOption> = [
	{ value: "long", label: longTitle, glyph: { _tag: "Text", text: "●" } },
	{ value: "german", label: germanLabel, glyph: { _tag: "Text", text: "●" } },
	{ value: "emoji", label: "🔥🔥🔥", glyph: { _tag: "Text", text: "●" } },
	{ value: "cjk", label: "性能问题", glyph: { _tag: "Text", text: "●" } },
	{ value: "rtl", label: "مشكلة في الأداء", glyph: { _tag: "Text", text: "●" } },
]
const noLabel: ComboboxOption = { value: "", label: "No label", glyph: { _tag: "Text", text: "○" } }

const Message = UiSchema.TaggedEnum({
	PickedAssignee: { value: Schema.String },
	PickedLabel: { value: Schema.String },
})

export const ComboboxWorstCase = Html.component({
	name: "ComboboxWorstCase",
	model: Schema.Struct({ assignee: Schema.NullOr(Schema.String), label: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ assignee: "christopher", label: "long" }),
	update: {
		PickedAssignee: ($, { value }) => $.evolve({ assignee: value }),
		PickedLabel: ($, { value }) => $.evolve({ label: value }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.panel)).children(
			h.span.attrs(sx(styles.label)).children("Assignee"),
			Combobox(h, {
				key: "assignee",
				props: { name: "Assignee", options: everyone, selected: model.assignee, empty: unassigned },
				onEmit: { RequestedChange: ({ value }) => Message.PickedAssignee({ value }) },
			}),
			h.span.attrs(sx(styles.label)).children(germanLabel),
			Combobox(h, {
				key: "label",
				props: { name: "Label", options: labels, selected: model.label, empty: noLabel },
				onEmit: { RequestedChange: ({ value }) => Message.PickedLabel({ value }) },
			}),
			h.span.attrs(sx(styles.label)).children("Reviewer"),
			Combobox(h, {
				key: "reviewer",
				props: { name: "Reviewer", options: [], selected: null, empty: unassigned },
			}),
		),
})

export const example = { title: "Worst case" }
