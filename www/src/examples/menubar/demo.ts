import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import type { MenuEntry } from "../../../../src/Menu.ts"
import { Menubar, menubarClosed, MenubarState } from "../../../../src/Menubar.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, leading, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	window: { display: "grid", inlineSize: "min(100%, 40rem)", overflow: "hidden", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	top: { paddingBlock: space.xs, paddingInline: space.sm, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	page: { minBlockSize: 140, paddingBlock: space.lg, paddingInline: space.xl, fontSize: font.base, lineHeight: leading.prose, color: color.fg },
	said: { margin: 0, paddingBlock: space.sm, paddingInline: space.xl, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line, fontSize: font.sm, color: color.muted },
})

const Message = UiSchema.TaggedEnum({
	ChangedMenus: { state: MenubarState },
	Picked: { value: Schema.String },
	Toggled: { value: Schema.String, checked: Schema.Boolean },
	Zoomed: { value: Schema.String },
})

const said: Readonly<Record<string, string>> = {
	new: "New document.",
	open: "Open a document…",
	"export:pdf": "Exported as PDF.",
	"export:docx": "Exported as Word.",
	"export:md": "Exported as Markdown.",
	print: "Printing…",
	undo: "Undid typing.",
	redo: "Nothing to redo.",
	cut: "Cut.",
	copy: "Copied.",
	paste: "Pasted.",
	find: "Find in document…",
	bold: "Bold.",
	italic: "Italic.",
	link: "Insert a link…",
	clear: "Cleared formatting.",
}

// a document editor's menus: actions with shortcuts, a submenu, settings that stay checked, a zoom level
export const DocumentEditor = Html.component({
	name: "DocumentEditor",
	model: Schema.Struct({ menus: MenubarState, ruler: Schema.Boolean, outline: Schema.Boolean, zoom: Schema.String, said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ menus: menubarClosed, ruler: true, outline: false, zoom: "100", said: "" }),
	update: {
		ChangedMenus: ($, { state }) => $.evolve({ menus: state }),
		Picked: ($, { value }) => $.evolve({ said: said[value] ?? value }),
		Toggled: ($, { value, checked }) => (value === "ruler" ? $.evolve({ ruler: checked, said: checked ? "Ruler shown." : "Ruler hidden." }) : $.evolve({ outline: checked, said: checked ? "Outline shown." : "Outline hidden." })),
		Zoomed: ($, { value }) => $.evolve({ zoom: value, said: `Zoom ${value}%.` }),
	},
	view: (h, model) => {
		const file: ReadonlyArray<MenuEntry> = [
			{ _tag: "Item", value: "new", label: "New", shortcut: "mod+n" },
			{ _tag: "Item", value: "open", label: "Open…", shortcut: "mod+o" },
			{ _tag: "Separator" },
			{
				_tag: "Submenu",
				value: "export",
				label: "Export as",
				entries: [
					{ _tag: "Item", value: "export:pdf", label: "PDF" },
					{ _tag: "Item", value: "export:docx", label: "Word (.docx)" },
					{ _tag: "Item", value: "export:md", label: "Markdown" },
				],
			},
			{ _tag: "Item", value: "print", label: "Print…", shortcut: "mod+p" },
		]
		const edit: ReadonlyArray<MenuEntry> = [
			{ _tag: "Item", value: "undo", label: "Undo", shortcut: "mod+z" },
			{ _tag: "Item", value: "redo", label: "Redo", shortcut: "mod+shift+z", disabled: true },
			{ _tag: "Separator" },
			{ _tag: "Item", value: "cut", label: "Cut", shortcut: "mod+x" },
			{ _tag: "Item", value: "copy", label: "Copy", shortcut: "mod+c" },
			{ _tag: "Item", value: "paste", label: "Paste", shortcut: "mod+v" },
			{ _tag: "Separator" },
			{ _tag: "Item", value: "find", label: "Find…", shortcut: "mod+f" },
		]
		const view: ReadonlyArray<MenuEntry> = [
			{ _tag: "Checkbox", value: "ruler", label: "Ruler", checked: model.ruler },
			{ _tag: "Checkbox", value: "outline", label: "Outline", checked: model.outline },
			{ _tag: "Separator" },
			{ _tag: "Radio", group: "zoom", label: "Zoom", value: model.zoom, options: [{ value: "75", label: "75%" }, { value: "100", label: "100%" }, { value: "150", label: "150%" }] },
		]
		const format: ReadonlyArray<MenuEntry> = [
			{ _tag: "Item", value: "bold", label: "Bold", shortcut: "mod+b" },
			{ _tag: "Item", value: "italic", label: "Italic", shortcut: "mod+i" },
			{ _tag: "Item", value: "link", label: "Link…", shortcut: "mod+k" },
			{ _tag: "Separator" },
			{ _tag: "Item", value: "clear", label: "Clear formatting", shortcut: "mod+\\" },
		]
		return h.div.attrs(sx(styles.window)).children(
			h.div.attrs(sx(styles.top)).children(
				Menubar(h, {
					key: "editor",
					label: "Document",
					menus: [{ name: "File", entries: file }, { name: "Edit", entries: edit }, { name: "View", entries: view }, { name: "Format", entries: format }, { name: "Help", entries: [{ _tag: "Item", value: "shortcuts", label: "Keyboard shortcuts", shortcut: "mod+/" }], disabled: false }],
					state: model.menus,
					onStateChange: (state) => Message.ChangedMenus({ state }),
					onSelect: (event) =>
						event._tag === "RequestedToggle" ? Message.Toggled({ value: event.value, checked: event.checked }) : event._tag === "RequestedPickRadio" ? Message.Zoomed({ value: event.value }) : Message.Picked({ value: event.value }),
				}),
			),
			h.div.attrs({ dir: "auto", ...sx(styles.page) }).children("Q1 launch plan. Pricing moves to seats on 1 February; the migration email goes out a week before."),
			h.p.attrs({ role: "status", ...sx(styles.said) }).children(model.said === "" ? `Zoom ${model.zoom}% · Ruler ${model.ruler ? "on" : "off"}` : model.said),
		)
	},
})

export const example = { title: "A document editor" }
