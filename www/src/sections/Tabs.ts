import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { FormField, Input } from "../../../src/FormControls.ts"
import { Tabs } from "../../../src/kit/Tabs.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

const Item = Schema.Literals(["overview", "settings"])
const Message = UiSchema.TaggedEnum({ Selected: { value: Item }, ChangedName: { name: Schema.String } })
const items = [
	{ value: "overview", label: "Overview" },
	{ value: "settings", label: "Settings", keepMounted: true },
] as const

export const TabsSection = Html.component({
	name: "TabsSection",
	model: Schema.Struct({ value: Item, name: Schema.String }),
	message: Message,
}).make({
	init: () => ({ value: "overview", name: "Fieldwork" }),
	update: {
		Selected: ($, { value }) => $.evolve({ value }),
		ChangedName: ($, { name }) => $.evolve({ name }),
	},
	view: (h, { value, name }) =>
		Section(h, {
			title: "Tabs",
			children: [Tabs(h, {
				label: "Workspace",
				items,
				value,
				onSelect: (value) => Message.Selected({ value }),
				panel: (selected) => h.div.attrs(sx(gallery.column)).children(
					selected === "overview"
						? h.p.attrs(sx(gallery.note)).children(`Workspace: ${name}`)
						: FormField(h, { id: h.id("workspace-name"), label: "Workspace name" }, (attrs) =>
							Input(h).attrs(attrs).value(name).on("input", ({ value }) => Message.ChangedName({ name: value }))),
				),
			})],
		}),
})
