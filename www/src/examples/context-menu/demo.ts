import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "../../../../src/ContextMenu.ts"
import type { MenuEntry } from "../../../../src/Menu.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, density, font, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.md, inlineSize: "min(100%, 30rem)" },
	list: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, padding: space.xs },
	row: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderRadius: `calc(${corner.card} - 4px)`,
		fontSize: font.base,
		cursor: "default",
		userSelect: "none",
	},
	name: { flexGrow: 1, minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	star: { color: color.warning, flexShrink: 0 },
	meta: { flexShrink: 0, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	said: { margin: 0, minBlockSize: "1.4em", fontSize: font.sm, color: color.muted },
})

const files = [
	{ id: "q3-plan", name: "Q3 launch plan.pdf", size: "2.4 MB" },
	{ id: "pricing", name: "Pricing research — enterprise interviews.docx", size: "318 KB" },
	{ id: "roadmap", name: "Roadmap 2027.key", size: "41.2 MB" },
	{ id: "budget", name: "Marketing budget.xlsx", size: "96 KB" },
]

const nameOf = (file: string | null) => files.find((f) => f.id === file)?.name ?? "the file"

// what each action says it did; a real app does the work here
const done: Readonly<Record<string, string>> = {
	open: "Opened",
	rename: "Renaming",
	duplicate: "Made a copy of",
	"move:finance": "Moved to Finance:",
	"move:archive": "Archived",
	trash: "Moved to trash:",
}

const entriesFor = (starred: boolean): ReadonlyArray<MenuEntry> => [
	{ _tag: "Item", value: "open", label: "Open", shortcut: "enter" },
	{ _tag: "Item", value: "rename", label: "Rename", shortcut: "f2" },
	{ _tag: "Item", value: "duplicate", label: "Make a copy", shortcut: "mod+d" },
	{ _tag: "Checkbox", value: "star", label: "Starred", checked: starred },
	{
		_tag: "Submenu",
		value: "move",
		label: "Move to",
		entries: [
			{ _tag: "Item", value: "move:finance", label: "Finance" },
			{ _tag: "Item", value: "move:archive", label: "Archive" },
		],
	},
	{ _tag: "Separator" },
	{ _tag: "Item", value: "trash", label: "Move to trash", tone: "danger", shortcut: "delete" },
]

const Message = UiSchema.TaggedEnum({
	ChangedMenu: { menu: ContextMenuState },
	Picked: { value: Schema.String, file: Schema.NullOr(Schema.String) },
	Starred: { on: Schema.Boolean, file: Schema.NullOr(Schema.String) },
})

// a folder's files: right-click a row, long-press it on a phone, or focus it and press Shift+F10
export const FileRows = Html.component({
	name: "FileRows",
	model: Schema.Struct({ menu: ContextMenuState, starred: Schema.Array(Schema.String), said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ menu: contextMenuClosed, starred: ["roadmap"], said: "" }),
	update: {
		ChangedMenu: ($, { menu }) => $.evolve({ menu }),
		Starred: ($, { on, file }) =>
			file === null
				? $.model
				: $.evolve({ starred: (list) => (on ? [...list, file] : list.filter((id) => id !== file)), said: `${on ? "Starred" : "Unstarred"} “${nameOf(file)}”.` }),
		Picked: ($, { value, file }) => $.evolve({ said: `${done[value] ?? value} “${nameOf(file)}”.` }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			ContextMenu(h, {
				state: model.menu,
				onStateChange: (menu) => Message.ChangedMenu({ menu }),
				entries: entriesFor(model.menu.target !== null && model.starred.includes(model.menu.target)),
				onSelect: (event, file) =>
					event._tag === "RequestedToggle" ? Message.Starred({ on: event.checked, file }) : Message.Picked({ value: event.value, file }),
				view: (area) =>
					h.div.attrs({ role: "list", "aria-label": "Files in Marketing", ...sx(styles.list) }).children(
						files.map((file) =>
							area(h.div.key(file.id).attrs({ role: "listitem", "aria-label": file.name }), file.id, styles.row).children(
								h.span.attrs(sx(styles.name)).children(file.name),
								model.starred.includes(file.id) ? h.span.attrs({ role: "img", "aria-label": "Starred", ...sx(styles.star) }).children("★") : null,
								h.span.attrs(sx(styles.meta)).children(file.size),
							)),
					),
			}),
			h.p.attrs({ role: "status", ...sx(styles.said) }).children(model.said),
		),
})

export const example = { title: "Files" }
