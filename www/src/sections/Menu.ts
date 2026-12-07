import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Menu, type MenuEntry, MenuPreview } from "../../../src/Menu.ts"
import { sx } from "../../../src/Sx.ts"
import { color, font, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"
import { stageMarker } from "../site.stylex.ts"

const styles = stylex.create({
	status: { margin: 0, fontSize: font.sm, color: color.muted },
	stage: { display: "flex", flexDirection: "column", gap: space.xs, alignItems: "flex-start" },
	// the picture of the open menu steps aside while a real menu is open over it
	still: { visibility: { default: null, [stylex.when.ancestor(":has([data-popup-open])", stageMarker)]: "hidden" } },
})

const Message = UiSchema.TaggedEnum({
	Picked: { value: Schema.String },
	Toggled: { value: Schema.String, checked: Schema.Boolean },
	PickedRadio: { group: Schema.String, value: Schema.String },
})

export const MenuSection = Html.component({
	name: "MenuSection",
	model: Schema.Struct({
		last: Schema.String,
		pinned: Schema.Boolean,
		subscribed: Schema.Boolean,
		sort: Schema.String,
		density: Schema.String,
	}),
	message: Message,
}).make({
	init: () => ({ last: "", pinned: true, subscribed: false, sort: "updated", density: "comfortable" }),
	update: {
		Picked: ($, { value }) => $.evolve({ last: value }),
		Toggled: ($, { value, checked }) =>
			value === "pinned" ? $.evolve({ pinned: checked }) : value === "subscribed" ? $.evolve({ subscribed: checked }) : $.model,
		PickedRadio: ($, { group, value }) => (group === "sort" ? $.evolve({ sort: value }) : $.evolve({ density: value })),
	},
	view: (h, model) => {
		const issue: ReadonlyArray<MenuEntry> = [
			{ _tag: "Item", value: "rename", label: "Rename", shortcut: "r" },
			{ _tag: "Item", value: "duplicate", label: "Duplicate", shortcut: "mod+d" },
			{ _tag: "Item", value: "copy-link", label: "Copy link", shortcut: "mod+shift+c" },
			{
				_tag: "Submenu",
				value: "move",
				label: "Move to",
				entries: [
					{ _tag: "Label", label: "Projects" },
					{ _tag: "Item", value: "move:billing", label: "Billing" },
					{ _tag: "Item", value: "move:onboarding", label: "Onboarding" },
					{ _tag: "Item", value: "move:mobile", label: "Mobile app" },
				],
			},
			{ _tag: "Separator" },
			{ _tag: "Checkbox", value: "pinned", label: "Pinned", checked: model.pinned },
			{ _tag: "Checkbox", value: "subscribed", label: "Subscribed", checked: model.subscribed },
			{ _tag: "Item", value: "archive", label: "Archive", disabled: true },
			{ _tag: "Separator" },
			{ _tag: "Item", value: "delete", label: "Delete", tone: "danger", shortcut: "mod+backspace" },
		]
		const view: ReadonlyArray<MenuEntry> = [
			{
				_tag: "Radio",
				group: "sort",
				label: "Sort by",
				value: model.sort,
				options: [
					{ value: "updated", label: "Last updated" },
					{ value: "created", label: "Created" },
					{ value: "priority", label: "Priority" },
				],
			},
			{ _tag: "Separator" },
			{
				_tag: "Radio",
				group: "density",
				label: "Density",
				value: model.density,
				options: [
					{ value: "compact", label: "Compact" },
					{ value: "comfortable", label: "Comfortable" },
				],
			},
		]
		const on = {
			RequestedPick: ({ value }: { readonly value: string }) => Message.Picked({ value }),
			RequestedToggle: ({ value, checked }: { readonly value: string; readonly checked: boolean }) => Message.Toggled({ value, checked }),
			RequestedPickRadio: ({ group, value }: { readonly group: string; readonly value: string }) => Message.PickedRadio({ group, value }),
		}
		return Section(h, {
			title: "Menu",
			children: [
				h.div.attrs(sx(stageMarker)).children(
				h.div.attrs(sx(styles.stage)).children(
				h.div.attrs(sx(gallery.row)).children(
					Menu(h, { key: "issue", props: { label: "Issue actions", entries: issue }, onEmit: on }),
					Menu(h, { key: "view", props: { label: "View", entries: view, emphasis: "ghost" }, onEmit: on }),
					Menu(h, {
						key: "more",
						props: { label: "More actions", iconOnly: true, size: "sm", align: "end", entries: issue.slice(0, 3) },
						onEmit: on,
					}),
					Menu(h, { key: "disabled", props: { label: "Disabled", disabled: true, entries: issue }, onEmit: on }),
				),
					// how the issue menu looks open, under its button; it steps aside while a real one is open
					h.div.attrs(sx(styles.still)).children(MenuPreview(h, { entries: issue, highlighted: "duplicate" })),
				),
				),
				h.p.attrs({ role: "status", ...sx(styles.status) }).children(
					model.last === "" ? `Sorted by ${model.sort}, ${model.density} rows.` : `Picked “${model.last}”. Sorted by ${model.sort}.`,
				),
			],
		})
	},
})
