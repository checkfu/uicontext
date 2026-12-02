import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { FormField } from "../../../src/FormControls.ts"
import { SegmentedControl } from "../../../src/SegmentedControl.ts"
import { sx } from "../../../src/Sx.ts"
import { color, font, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

const styles = stylex.create({
	toolbar: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.lg },
	heading: { margin: 0, fontSize: font.base, fontWeight: 600, color: color.fg },
	field: { maxInlineSize: 360 },
	caption: { margin: 0, fontSize: font.sm, color: color.muted },
})

const views = [
	{ value: "list", label: "List", icon: "☰" },
	{ value: "board", label: "Board", icon: "▦" },
	{ value: "timeline", label: "Timeline", icon: "▭" },
]
const ranges = [
	{ value: "day", label: "Day" },
	{ value: "week", label: "Week" },
	{ value: "month", label: "Month" },
	{ value: "year", label: "Year", disabled: true },
]

const Message = UiSchema.TaggedEnum({
	PickedView: { value: Schema.String },
	PickedRange: { value: Schema.String },
	PickedTheme: { value: Schema.String },
})

export const SegmentedControlSection = Html.component({
	name: "SegmentedControlSection",
	model: Schema.Struct({ view: Schema.String, range: Schema.String, theme: Schema.String }),
	message: Message,
}).make({
	init: () => ({ view: "board", range: "week", theme: "system" }),
	update: {
		PickedView: ($, { value }) => $.evolve({ view: value }),
		PickedRange: ($, { value }) => $.evolve({ range: value }),
		PickedTheme: ($, { value }) => $.evolve({ theme: value }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Segmented Control",
			children: [
				h.div.attrs(sx(styles.toolbar)).children(
					h.h3.attrs(sx(styles.heading)).children("Active issues"),
					SegmentedControl(h, {
						key: "view",
						label: "View",
						value: model.view,
						options: views,
						onPick: (value) => Message.PickedView({ value }),
					}),
				),
				h.div.attrs(sx(gallery.row)).children(
					SegmentedControl(h, {
						key: "range",
						label: "Range",
						size: "sm",
						value: model.range,
						options: ranges,
						onPick: (value) => Message.PickedRange({ value }),
					}),
					h.p.attrs(sx(styles.caption)).children(`Showing one ${model.range}`),
				),
				h.div.attrs(sx(gallery.column, styles.field)).children(
					FormField(h, { id: h.id("theme"), label: "Appearance", description: "System follows your device.", group: true }, (field) =>
						SegmentedControl(h, {
							key: "theme",
							value: model.theme,
							options: [
								{ value: "light", label: "Light" },
								{ value: "dark", label: "Dark" },
								{ value: "system", label: "System" },
							],
							fullWidth: true,
							name: "theme",
							field,
							onPick: (value) => Message.PickedTheme({ value }),
						}),
					),
					SegmentedControl(h, {
						key: "disabled",
						label: "Disabled",
						disabled: true,
						value: "week",
						options: ranges.slice(0, 3),
						onPick: (value) => Message.PickedRange({ value }),
					}),
				),
			],
		}),
})
