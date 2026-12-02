import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Checkbox } from "../../../src/Checkbox.ts"
import { FormField } from "../../../src/FormControls.ts"
import { sx } from "../../../src/Sx.ts"
import { space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

const styles = stylex.create({
	list: { display: "flex", flexDirection: "column", gap: space.xxs, paddingInlineStart: space.xxl },
	field: { maxInlineSize: 420 },
})

const channels = [
	{ value: "email", label: "Email" },
	{ value: "push", label: "Push notifications" },
	{ value: "sms", label: "Text messages" },
] as const

const Message = UiSchema.TaggedEnum({
	ToggledAll: { checked: Schema.Boolean },
	ToggledChannel: { value: Schema.String, checked: Schema.Boolean },
	ToggledTerms: { checked: Schema.Boolean },
	ToggledArchive: { checked: Schema.Boolean },
})

export const CheckboxSection = Html.component({
	name: "CheckboxSection",
	model: Schema.Struct({ channels: Schema.Array(Schema.String), terms: Schema.Boolean, archive: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ channels: ["email"], terms: false, archive: true }),
	update: {
		ToggledAll: ($, { checked }) => $.evolve({ channels: checked ? channels.map((c) => c.value) : [] }),
		ToggledChannel: ($, { value, checked }) =>
			$.evolve({ channels: (list) => (checked ? [...list.filter((v) => v !== value), value] : list.filter((v) => v !== value)) }),
		ToggledTerms: ($, { checked }) => $.evolve({ terms: checked }),
		ToggledArchive: ($, { checked }) => $.evolve({ archive: checked }),
	},
	view: (h, model) => {
		const all = model.channels.length === channels.length
		const some = model.channels.length > 0 && !all
		return Section(h, {
			title: "Checkbox",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					Checkbox(h, {
						key: "all",
						checked: all,
						indeterminate: some,
						label: "Notify me everywhere",
						onToggle: (checked) => Message.ToggledAll({ checked }),
					}),
					h.div.attrs(sx(styles.list)).children(
						...channels.map((channel) =>
							Checkbox(h, {
								key: channel.value,
								checked: model.channels.includes(channel.value),
								label: channel.label,
								onToggle: (checked) => Message.ToggledChannel({ value: channel.value, checked }),
							}),
						),
					),
				),
				h.div.attrs(sx(gallery.row)).children(
					Checkbox(h, { key: "on", checked: true, label: "Ticked", onToggle: () => Message.ToggledArchive({ checked: true }) }),
					Checkbox(h, { key: "off", checked: false, label: "Unticked", onToggle: () => Message.ToggledArchive({ checked: true }) }),
					Checkbox(h, { key: "mixed", checked: false, indeterminate: true, label: "Mixed", onToggle: () => Message.ToggledArchive({ checked: true }) }),
					Checkbox(h, { key: "disabled", checked: true, disabled: true, label: "Disabled", onToggle: () => Message.ToggledArchive({ checked: true }) }),
				),
				h.div.attrs(sx(gallery.column, styles.field)).children(
					FormField(
						h,
						{
							id: h.id("terms"),
							label: "I accept the terms of service",
							description: "You can read them at any time from Settings.",
							layout: "inline",
							...(model.terms ? {} : { error: "Accept the terms to continue." }),
						},
						(field) =>
							Checkbox(h, {
								key: "terms",
								checked: model.terms,
								required: true,
								name: "terms",
								field,
								onToggle: (checked) => Message.ToggledTerms({ checked }),
							}),
					),
					FormField(
						h,
						{ id: h.id("archive"), label: "Archive finished issues", description: "Issues move to the archive a week after they're done.", layout: "inline" },
						(field) => Checkbox(h, { key: "archive", checked: model.archive, field, onToggle: (checked) => Message.ToggledArchive({ checked }) }),
					),
				),
			],
		})
	},
})
