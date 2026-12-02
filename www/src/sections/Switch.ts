import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { FormField } from "../../../src/FormControls.ts"
import { Switch } from "../../../src/Switch.ts"
import { sx } from "../../../src/Sx.ts"
import { color, radius, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

const styles = stylex.create({
	settings: {
		display: "flex",
		flexDirection: "column",
		maxInlineSize: 480,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: radius.lg,
	},
	setting: {
		paddingInline: space.xl,
		paddingBlock: space.lg,
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
})

const Setting = Schema.Literals(["digest", "mentions", "sounds", "beta"])
type Setting = typeof Setting.Type
const Message = UiSchema.TaggedEnum({ Toggled: { setting: Setting, checked: Schema.Boolean } })

const rows: ReadonlyArray<{ readonly setting: Setting; readonly label: string; readonly description: string }> = [
	{ setting: "digest", label: "Weekly digest", description: "A summary of your team's activity every Monday." },
	{ setting: "mentions", label: "Mentions", description: "Tell me when someone mentions me in a comment." },
	{ setting: "sounds", label: "Sounds", description: "Play a sound when a notification arrives." },
]

export const SwitchSection = Html.component({
	name: "SwitchSection",
	model: Schema.Struct({ digest: Schema.Boolean, mentions: Schema.Boolean, sounds: Schema.Boolean, beta: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ digest: true, mentions: true, sounds: false, beta: false }),
	update: { Toggled: ($, { setting, checked }) => ({ ...$.model, [setting]: checked }) },
	view: (h, model) =>
		Section(h, {
			title: "Switch",
			children: [
				h.div.attrs(sx(styles.settings)).children(
					...rows.map((row) =>
						h.div.key(row.setting).attrs(sx(styles.setting)).children(
							FormField(h, { id: h.id(row.setting), label: row.label, description: row.description, layout: "inline-end" }, (field) =>
								Switch(h, {
									checked: model[row.setting],
									field,
									onToggle: (checked) => Message.Toggled({ setting: row.setting, checked }),
								}),
							),
						),
					),
				),
				h.div.attrs(sx(gallery.row)).children(
					Switch(h, { checked: model.beta, label: "Beta features", onToggle: (checked) => Message.Toggled({ setting: "beta", checked }) }),
					Switch(h, { checked: true, size: "sm", label: "Small", onToggle: (checked) => Message.Toggled({ setting: "beta", checked }) }),
					Switch(h, { checked: false, disabled: true, label: "Disabled off", onToggle: (checked) => Message.Toggled({ setting: "beta", checked }) }),
					Switch(h, { checked: true, disabled: true, label: "Disabled on", onToggle: (checked) => Message.Toggled({ setting: "beta", checked }) }),
				),
			],
		}),
})
