import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { formatNumber } from "./domain/Format.ts"
import { Input, Select } from "./FormControls.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { fileBrowserLabels } from "./locale/en/fileBrowser.ts"

const { t } = labels(fileBrowserLabels)

// FileBrowser: folders and files to find, open and tidy: a shared drive, a project's documents,
// what an agent saved to its workspace. The path runs across the top, each folder in it a way back;
// the list sorts by name, date or size with folders first. It works like a desktop's: click
// selects, Ctrl or Cmd adds, Shift takes in a range, double-click or Enter opens. From the
// keyboard: arrows move, Shift with them selects, Ctrl or Cmd with A takes all, a letter jumps to
// the next name starting with it, Backspace goes up a folder, F2 renames, Delete deletes. Drag
// files onto a folder, or onto a folder in the path, to move them; Move to does the same by keyboard.
// The app owns the files and the open folder: the browser asks for each change, and shows what it.s given.
//
//   FileBrowser(h, { props: { label: "Team drive", items: drive.items, value: drive.folder },
//     onEmit: { RequestedOpen: ({ id }) => Msg.Open({ id }), RequestedMove: ({ ids, to }) => …,
//       RequestedRename: ({ id, name }) => …, RequestedDelete: ({ ids }) => …,
//       RequestedCreateFolder: ({ parent }) => …, RequestedChange: ({ value }) => Msg.Browsed({ folder: value }) } })
//
// `pathTo` and `sortItems` work on the items alone.

export const FileItem = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	kind: Schema.Literals(["folder", "file"]),
	/** The folder it's in; null at the top. */
	parent: Schema.NullOr(Schema.String),
	/** in bytes */
	size: Schema.optional(Schema.Number),
	/** "2026-03-04"; sorts as text, and shows as given. */
	modified: Schema.optional(Schema.String),
})
export type FileItem = typeof FileItem.Type

export const SortBy = /* @__PURE__ */ Schema.Literals(["name", "modified", "size"])
export type SortBy = typeof SortBy.Type

/** The folders from the top down to `folder`, itself included. */
export const pathTo = (items: ReadonlyArray<FileItem>, folder: string | null): ReadonlyArray<FileItem> => {
	const byId = new Map(items.map((i) => [i.id, i]))
	const out: Array<FileItem> = []
	for (let at = folder === null ? undefined : byId.get(folder); at !== undefined && out.length < 64; at = at.parent === null ? undefined : byId.get(at.parent)) out.unshift(at)
	return out
}

/** Folders first, then by the field; names compare the way people count: "File 2" before "File 10". */
export const sortItems = (items: ReadonlyArray<FileItem>, by: SortBy, descending: boolean): ReadonlyArray<FileItem> => {
	const name = (a: FileItem, b: FileItem) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
	const field = (a: FileItem, b: FileItem) =>
		by === "size" ? (a.size ?? 0) - (b.size ?? 0) : by === "modified" ? (a.modified ?? "").localeCompare(b.modified ?? "") : name(a, b)
	return [...items].sort((a, b) => (a.kind !== b.kind ? (a.kind === "folder" ? -1 : 1) : (descending ? -1 : 1) * (field(a, b) || name(a, b))))
}

export const FileBrowserProps = /* @__PURE__ */ Schema.Struct({
	/** What the files are: "Team drive". */
	label: Schema.String,
	items: Schema.Array(FileItem),
	/** The open folder; the top when null or left out. The app keeps it and hears each change. */
	value: Schema.optional(Schema.NullOr(Schema.String)),
	/** Files can be opened but not changed. */
	readOnly: Schema.optional(Schema.Boolean),
	/** Starts the ids inside it, unique on the page; "files" by default. */
	id: Schema.optional(Schema.String),
	/** For sizes and counts; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type FileBrowserProps = typeof FileBrowserProps.Type

export const FileBrowserEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** A folder was opened: its id, or null for the top. */
	RequestedChange: { value: Schema.NullOr(Schema.String) },
	/** A file was opened. */
	RequestedOpen: { id: Schema.String },
	/** A new name, trimmed and changed. */
	RequestedRename: { id: Schema.String, name: Schema.String },
	/** Items to move into a folder, or to the top when `to` is null. */
	RequestedMove: { ids: Schema.Array(Schema.String), to: Schema.NullOr(Schema.String) },
	/** Items to delete; a folder goes with what is in it, if the app says so. */
	RequestedDelete: { ids: Schema.Array(Schema.String) },
	/** New folder was pressed in this folder; the app picks the name. */
	RequestedCreateFolder: { parent: Schema.NullOr(Schema.String) },
})

const FileBrowserMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PressedKey: { key: Schema.String, shift: Schema.Boolean, mod: Schema.Boolean, alt: Schema.Boolean },
	ClickedItem: { id: Schema.String, shift: Schema.Boolean, mod: Schema.Boolean },
	OpenedItem: { id: Schema.String },
	ClickedCrumb: { folder: Schema.NullOr(Schema.String) },
	ClickedSort: { by: SortBy },
	ClickedOpen: {},
	ClickedRename: {},
	UpdatedDraft: { name: Schema.String },
	PressedDraftKey: { key: Schema.String },
	BlurredDraft: {},
	PickedMoveTo: { to: Schema.String },
	ClickedDelete: {},
	ClickedNewFolder: {},
	StartedDrag: { id: Schema.String },
	/** The drop target under the pointer while dragging: a folder id, TOP, or null for none. */
	DraggedOver: { to: Schema.NullOr(Schema.String) },
	Dropped: { to: Schema.NullOr(Schema.String) },
})

const List = /* @__PURE__ */ Html.ref("FileBrowser.list", "div")
const Draft = /* @__PURE__ */ Html.ref("FileBrowser.draft", "input")
const Row = /* @__PURE__ */ Html.ref("FileBrowser.row", "div")
const silent = () => Component.noop
const TOP = "\u0000top"

/** Drag and drop between rows and path folders; the model decides what moves. */
const HearDrags = /* @__PURE__ */ Mount.makeStream("FileBrowser.HearDrags", {}, (node: HTMLElement) =>
	Stream.callback<typeof FileBrowserMessage.Type>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const target = (event: DragEvent) => (event.target instanceof Element ? event.target.closest<HTMLElement>("[data-drop]") : null)
				const start = (event: DragEvent) => {
					const row = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-drag]") : null
					if (row === null) return
					event.dataTransfer?.setData("text/plain", row.dataset.drag!)
					if (event.dataTransfer !== null) event.dataTransfer.effectAllowed = "move"
					Queue.offerUnsafe(queue, FileBrowserMessage.StartedDrag({ id: row.dataset.drag! }))
				}
				// the target under the pointer, told only when it changes; the view draws it
				let last: string | null = null
				const tell = (to: string | null) => {
					if (to === last) return
					last = to
					Queue.offerUnsafe(queue, FileBrowserMessage.DraggedOver({ to }))
				}
				const over = (event: DragEvent) => {
					const t = target(event)
					tell(t === null ? null : t.dataset.drop!)
					if (t === null) return
					event.preventDefault()
					if (event.dataTransfer !== null) event.dataTransfer.dropEffect = "move"
				}
				const leave = (event: DragEvent) => {
					if (!(event.relatedTarget instanceof Node && node.contains(event.relatedTarget))) tell(null)
				}
				const end = () => tell(null)
				const drop = (event: DragEvent) => {
					const t = target(event)
					tell(null)
					if (t === null) return
					event.preventDefault()
					Queue.offerUnsafe(queue, FileBrowserMessage.Dropped({ to: t.dataset.drop === TOP ? null : t.dataset.drop! }))
				}
				node.addEventListener("dragstart", start)
				node.addEventListener("dragover", over)
				node.addEventListener("dragleave", leave)
				node.addEventListener("drop", drop)
				node.addEventListener("dragend", end)
				return () => {
					node.removeEventListener("dragend", end)
					node.removeEventListener("dragstart", start)
					node.removeEventListener("dragover", over)
					node.removeEventListener("dragleave", leave)
					node.removeEventListener("drop", drop)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	))

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.sm, minInlineSize: 0, containerType: "inline-size", inlineSize: "100%" },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm, minBlockSize: density.control },
	crumbs: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xxs, margin: 0, padding: 0, listStyle: "none", minInlineSize: 0, fontSize: font.sm },
	crumbItem: { display: "inline-flex", alignItems: "center", gap: space.xxs, minInlineSize: 0 },
	sep: { color: color.faint },
	crumb: {
		position: "relative",
		maxInlineSize: "14rem",
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":is([data-over])": tint.accentSoft },
		color: { default: color.muted, ":is([aria-current=page])": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: { default: weight.regular, ":is([aria-current=page])": weight.semibold },
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs },
	action: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.fg, ":disabled": color.faint },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
	},
	danger: { color: { default: color.danger, ":disabled": color.faint } },
	moveTo: { inlineSize: "auto", maxInlineSize: "12rem", minBlockSize: { default: null, "@media (pointer: coarse)": 44 } },
	frame: { borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, overflow: "hidden" },
	cols: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) 8rem 6rem", "@container (max-width: 520px)": "minmax(0, 1fr) 5rem" },
		alignItems: "center",
		gap: space.md,
		paddingInline: space.md,
	},
	head: { minBlockSize: density.control, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, backgroundColor: color.app },
	sort: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minInlineSize: { default: null, "@media (pointer: coarse)": 44 },
		// over its own column, which starts where the names do
		justifySelf: "start",
		minBlockSize: { default: `calc(${density.control} - 2px)`, "@media (pointer: coarse)": 44 },
		// its ring sits inside the head, which cuts what passes it, a little clear of the words
		paddingBlock: 0,
		paddingInline: space.xs,
		marginInline: `calc(-1 * ${space.xs})`,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	sortEnd: { justifySelf: "end" },
	hideNarrow: { display: { default: null, "@container (max-width: 520px)": "none" } },
	list: {
		// about eleven rows, then it scrolls
		maxBlockSize: `calc(${density.row} * 11.5)`,
		overflowY: "auto",
		overscrollBehavior: "contain",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	row: {
		minBlockSize: { default: density.row, "@media (pointer: coarse)": 48 },
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
		backgroundColor: {
			default: "transparent",
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([aria-selected=true])": tint.accentSoft,
			":is([data-over])": tint.accentStrong,
		},
		cursor: "default",
		userSelect: "none",
		fontSize: font.sm,
	},
	active: { boxShadow: { default: "none", ":is(:focus-visible *)": `inset 0 0 0 ${stroke.focus} ${color.focusRing}` } },
	nameCell: { display: "flex", alignItems: "center", gap: space.sm, minInlineSize: 0 },
	icon: { flexShrink: 0, color: color.muted },
	folderIcon: { color: color.accent },
	name: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg },
	meta: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", textAlign: "end", unicodeBidi: "plaintext" },
	draft: { flexGrow: 1, minInlineSize: 0 },
	foot: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: space.sm, fontSize: font.xs, color: color.muted },
	plain: { unicodeBidi: "plaintext" },
	empty: { margin: 0, padding: space.xl, textAlign: "center", fontSize: font.sm, color: color.muted },
})

const extension = (name: string) => (name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "")

const glyph = (item: FileItem): ReadonlyArray<string> => {
	if (item.kind === "folder") return ["M1.5 4.5a1 1 0 0 1 1-1h3.6l1.5 1.5h5.9a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z"]
	const ext = extension(item.name)
	const page = "M4 1.5h5.5L12.5 4.5v10h-8.5z"
	if (["png", "jpg", "jpeg", "gif", "webp", "svg", "heic"].includes(ext)) return [page, "M5.5 12l2-2.5 1.5 1.5 1-1 1.5 2", "M6.5 7.2a.7.7 0 1 0 0-1.4.7.7 0 0 0 0 1.4z"]
	if (["csv", "xlsx", "xls", "numbers"].includes(ext)) return [page, "M5.5 7.5h5.5M5.5 10h5.5M5.5 12.5h5.5M8.2 7.5v5"]
	if (["ts", "js", "json", "py", "go", "rs", "sql", "md", "html", "css", "yml", "yaml"].includes(ext)) return [page, "M7 8l-1.5 1.5L7 11M9.5 8L11 9.5 9.5 11"]
	if (["zip", "tar", "gz", "rar"].includes(ext)) return [page, "M8 2v1.5M8 4.5v1.5M8 7v1.5M7.2 10h1.6v2H7.2z"]
	if (["mp3", "wav", "m4a", "mp4", "mov", "webm"].includes(ext)) return [page, "M7 8v4l3.2-2z"]
	return [page, "M5.5 8h5.5M5.5 10.5h5.5M5.5 13h3.5"]
}

const bytes = (n: number | undefined, locale: string | undefined) =>
	n === undefined ? "—" : n < 1000 ? `${formatNumber(n, locale)} B` : n < 1e6 ? `${formatNumber(n / 1e3, locale, { maximumFractionDigits: 0 })} KB` : n < 1e9 ? `${formatNumber(n / 1e6, locale, { maximumFractionDigits: 1 })} MB` : `${formatNumber(n / 1e9, locale, { maximumFractionDigits: 1 })} GB`

const visible = (props: FileBrowserProps, folder: string | null, sort: { readonly by: SortBy; readonly descending: boolean }) =>
	sortItems(props.items.filter((i) => i.parent === folder), sort.by, sort.descending)

/** Folders and files with a path to walk back up, desktop-style selection, renaming, moving by drag or menu. */
export const FileBrowser = /* @__PURE__ */ Html.component({
	name: "FileBrowser",
	props: FileBrowserProps,
	model: Schema.Struct({
		selected: Schema.Array(Schema.String),
		anchor: Schema.NullOr(Schema.String),
		active: Schema.NullOr(Schema.String),
		renaming: Schema.NullOr(Schema.String),
		/** The drop target being dragged over, so the view can mark it. */
		over: Schema.NullOr(Schema.String),
		draft: Schema.String,
		sort: Schema.Struct({ by: SortBy, descending: Schema.Boolean }),
	}),
	message: FileBrowserMessage,
	events: FileBrowserEvents,
	reads: { locale: localeSource },
}).make({
	// the open folder is the app's: drawn from `value`, changed only by asking
	init: () => ({ selected: [], anchor: null, active: null, renaming: null, over: null, draft: "", sort: { by: "name", descending: false } }),
	update: {
		ClickedItem: ($, { id, shift, mod }) => {
			const rows = visible($.props, $.props.value ?? null, $.model.sort).map((i) => i.id)
			if (shift && $.model.anchor !== null) {
				const a = rows.indexOf($.model.anchor)
				const b = rows.indexOf(id)
				return $.evolve({ selected: rows.slice(Math.min(a, b), Math.max(a, b) + 1), active: id })
			}
			if (mod) {
				const has = $.model.selected.includes(id)
				return $.evolve({ selected: has ? $.model.selected.filter((x) => x !== id) : [...$.model.selected, id], anchor: id, active: id })
			}
			return $.evolve({ selected: [id], anchor: id, active: id })
		},
		OpenedItem: ($, { id }) => {
			// a double-click in the rename field picks a word; it doesn't open the item
			if ($.model.renaming === id) return $.model
			const item = $.props.items.find((i) => i.id === id)
			if (item === undefined) return $.model
			if (item.kind === "file") return $.emit(FileBrowserEvents.RequestedOpen({ id }))
			return $.evolve({ selected: [], anchor: null, active: null, renaming: null }).emit(FileBrowserEvents.RequestedChange({ value: id })).run(HtmlCommand.focus(List, silent))
		},
		ClickedCrumb: ($, { folder }) =>
			$.evolve({ selected: [], anchor: null, active: null, renaming: null }).emit(FileBrowserEvents.RequestedChange({ value: folder })).run(HtmlCommand.focus(List, silent)),
		ClickedSort: ($, { by }) => $.evolve({ sort: { by, descending: $.model.sort.by === by ? !$.model.sort.descending : by !== "name" } }),
		ClickedOpen: ($) => {
			const id = $.model.selected.length === 1 ? $.model.selected[0]! : null
			if (id === null) return $.model
			const item = $.props.items.find((i) => i.id === id)
			if (item === undefined) return $.model
			if (item.kind === "file") return $.emit(FileBrowserEvents.RequestedOpen({ id }))
			return $.evolve({ selected: [], anchor: null, active: null }).emit(FileBrowserEvents.RequestedChange({ value: id })).run(HtmlCommand.focus(List, silent))
		},
		ClickedRename: ($) => {
			const id = $.model.selected.length === 1 ? $.model.selected[0]! : null
			const item = id === null ? undefined : $.props.items.find((i) => i.id === id)
			if (item === undefined || $.props.readOnly === true) return $.model
			return $.evolve({ renaming: item.id, draft: item.name }).run(HtmlCommand.focus(Draft, silent), HtmlCommand.select(Draft, silent, { start: 0, end: item.kind === "file" && item.name.lastIndexOf(".") > 0 ? item.name.lastIndexOf(".") : item.name.length }))
		},
		UpdatedDraft: ($, { name }) => $.evolve({ draft: name }),
		PressedDraftKey: ($, { key }) => {
			if (key === "Escape") return $.evolve({ renaming: null }).run(HtmlCommand.focus(List, silent))
			if (key !== "Enter") return $.model
			const id = $.model.renaming
			const name = $.model.draft.trim()
			const item = $.props.items.find((i) => i.id === id)
			const next = $.evolve({ renaming: null }).run(HtmlCommand.focus(List, silent))
			return id === null || name === "" || item === undefined || name === item.name ? next : next.emit(FileBrowserEvents.RequestedRename({ id, name }))
		},
		BlurredDraft: ($) => {
			const id = $.model.renaming
			const name = $.model.draft.trim()
			const item = $.props.items.find((i) => i.id === id)
			const next = $.evolve({ renaming: null })
			return id === null || name === "" || item === undefined || name === item.name ? next : next.emit(FileBrowserEvents.RequestedRename({ id, name }))
		},
		PickedMoveTo: ($, { to }) => {
			if ($.model.selected.length === 0 || to === "") return $.model
			const target = to === TOP ? null : to
			const ids = $.model.selected.filter((id) => id !== target)
			return ids.length === 0 ? $.model : $.evolve({ selected: [] }).emit(FileBrowserEvents.RequestedMove({ ids, to: target }))
		},
		ClickedDelete: ($) => ($.model.selected.length === 0 || $.props.readOnly === true ? $.model : $.evolve({ selected: [] }).emit(FileBrowserEvents.RequestedDelete({ ids: $.model.selected }))),
		ClickedNewFolder: ($) => ($.props.readOnly === true ? $.model : $.emit(FileBrowserEvents.RequestedCreateFolder({ parent: $.props.value ?? null }))),
		StartedDrag: ($, { id }) => ($.model.selected.includes(id) ? $.model : $.evolve({ selected: [id], anchor: id, active: id })),
		DraggedOver: ($, { to }) => $.evolve({ over: to }),
		Dropped: ($, { to }) => {
			// a folder can't go into itself or anything inside it
			const inside = (folder: string | null): boolean => folder !== null && ($.model.selected.includes(folder) || inside($.props.items.find((i) => i.id === folder)?.parent ?? null))
			if ($.props.readOnly === true || $.model.selected.length === 0 || inside(to)) return $.model
			const ids = $.model.selected.filter((id) => $.props.items.find((i) => i.id === id)?.parent !== to)
			return ids.length === 0 ? $.model : $.evolve({ selected: [] }).emit(FileBrowserEvents.RequestedMove({ ids, to }))
		},
		PressedKey: ($, { key, shift, mod, alt }) => {
			const rows = visible($.props, $.props.value ?? null, $.model.sort)
			const ids = rows.map((i) => i.id)
			const at = $.model.active === null ? -1 : ids.indexOf($.model.active)
			const go = (to: number) => {
				const id = ids[Math.max(0, Math.min(ids.length - 1, to))]
				if (id === undefined) return $.model
				if (shift) {
					const anchor = $.model.anchor ?? $.model.active ?? id
					const a = ids.indexOf(anchor)
					const b = ids.indexOf(id)
					return $.evolve({ active: id, anchor, selected: ids.slice(Math.min(a, b), Math.max(a, b) + 1) }).run(HtmlCommand.scrollIntoView(Row.at(id), silent, { block: "nearest" }))
				}
				return $.evolve({ active: id, anchor: id, selected: [id] }).run(HtmlCommand.scrollIntoView(Row.at(id), silent, { block: "nearest" }))
			}
			if (key === "ArrowDown") return go(at + 1)
			if ((key === "ArrowUp" && alt) || key === "Backspace") {
				// up a folder, with the one we came from picked
				const from = $.props.value ?? null
				if (from === null) return $.model
				const parent = $.props.items.find((i) => i.id === from)?.parent ?? null
				return $.evolve({ selected: [from], anchor: from, active: from, renaming: null }).emit(FileBrowserEvents.RequestedChange({ value: parent }))
			}
			if (key === "ArrowUp") return go(at === -1 ? 0 : at - 1)
			if (key === "Home") return go(0)
			if (key === "End") return go(ids.length - 1)
			if (key === "a" && mod) return $.evolve({ selected: ids })
			if (key === "Enter") {
				const item = rows.find((i) => i.id === $.model.active)
				if (item === undefined) return $.model
				if (item.kind === "file") return $.emit(FileBrowserEvents.RequestedOpen({ id: item.id }))
				return $.evolve({ selected: [], anchor: null, active: null, renaming: null }).emit(FileBrowserEvents.RequestedChange({ value: item.id }))
			}
			if (key === " " && $.model.active !== null) {
				const id = $.model.active
				return $.evolve({ selected: $.model.selected.includes(id) ? $.model.selected.filter((x) => x !== id) : [...$.model.selected, id], anchor: id })
			}
			if (key === "F2") {
				const id = $.model.active
				const item = id === null ? undefined : $.props.items.find((i) => i.id === id)
				if (item === undefined || $.props.readOnly === true) return $.model
				return $.evolve({ renaming: item.id, draft: item.name, selected: [item.id] }).run(HtmlCommand.focus(Draft, silent))
			}
			if (key === "Delete") return $.model.selected.length === 0 || $.props.readOnly === true ? $.model : $.evolve({ selected: [] }).emit(FileBrowserEvents.RequestedDelete({ ids: $.model.selected }))
			if (key.length === 1 && !mod) {
				// a letter jumps to the next name starting with it, wrapping round
				const lower = key.toLocaleLowerCase()
				for (let step = 1; step <= ids.length; step++) {
					const i = (at + step) % ids.length
					if (rows[i]!.name.toLocaleLowerCase().startsWith(lower)) return go(i)
				}
			}
			return $.model
		},
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "files"
		const readOnly = props.readOnly === true
		const folder = props.value ?? null
		const rows = visible(props, folder, model.sort)
		const path = pathTo(props.items, folder)
		const selected = new Set(model.selected)
		const one = model.selected.length === 1 ? props.items.find((i) => i.id === model.selected[0]) : undefined
		const folders = sortItems(props.items.filter((i) => i.kind === "folder"), "name", false)
		const selectedBytes = rows.filter((r) => selected.has(r.id) && r.kind === "file").reduce((n, r) => n + (r.size ?? 0), 0)
		// the arrow is for the eye; the words after it say the same
		const sortLabel = (by: SortBy, text: string) => [
			text,
			model.sort.by !== by ? null : h.span.attrs({ "aria-hidden": "true" }).children(model.sort.descending ? "↓" : "↑"),
			h.span.attrs(sx(visuallyHidden)).children(model.sort.by !== by ? t(h, "fileBrowser.sort") : (model.sort.descending ? t(h, "fileBrowser.sortedDescending") : t(h, "fileBrowser.sortedAscending"))),
		]
		const folderPath = (f: FileItem) => pathTo(props.items, f.id).map((p) => p.name).join(" / ")
		return h.div.attrs(sx(styles.root)).onMount(HearDrags({})).children(
			h.div.attrs(sx(styles.bar)).children(
				h.nav.attrs({ "aria-label": t(h, "fileBrowser.labelFolderPath", { label: props.label }) }).children(
					h.ol.attrs(sx(styles.crumbs)).children(
						h.li.key(TOP).attrs(sx(styles.crumbItem)).children(
							h.button.attrs({ type: "button", "data-drop": TOP, "data-over": model.over === TOP ? "" : undefined, "aria-current": folder === null ? "page" : undefined, ...sx(styles.crumb) }).on("click", FileBrowserMessage.ClickedCrumb({ folder: null })).children(props.label),
						),
						...path.map((f) =>
							h.li.key(f.id).attrs(sx(styles.crumbItem)).children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.sep) }).children("/"),
								h.button.attrs({ type: "button", "data-drop": f.id, "data-over": model.over === f.id ? "" : undefined, "aria-current": f.id === folder ? "page" : undefined, ...sx(styles.crumb) }).on("click", FileBrowserMessage.ClickedCrumb({ folder: f.id })).children(f.name),
							)),
					),
				),
				h.div.attrs({ role: "toolbar", "aria-label": t(h, "fileBrowser.actions"), "aria-controls": `${base}-list`, ...sx(styles.actions) }).children(
					readOnly ? null : h.button.attrs({ type: "button", ...sx(styles.action) }).on("click", FileBrowserMessage.ClickedNewFolder()).children(t(h, "fileBrowser.newFolder")),
					h.button.attrs({ type: "button", ...sx(styles.action) }).disabled(one === undefined).on("click", FileBrowserMessage.ClickedOpen()).children(t(h, "fileBrowser.open")),
					readOnly ? null : h.button.attrs({ type: "button", "aria-keyshortcuts": "F2", ...sx(styles.action) }).disabled(one === undefined).on("click", FileBrowserMessage.ClickedRename()).children(t(h, "fileBrowser.rename")),
					readOnly
						? null
						: Select(h, { size: "sm", style: styles.moveTo })
							.attrs({ "aria-label": t(h, "fileBrowser.moveTo") })
							.disabled(model.selected.length === 0)
							.value("")
							.on("change", ({ value }) => FileBrowserMessage.PickedMoveTo({ to: value }))
							.children(
								h.option.attrs({ value: "" }).children(t(h, "fileBrowser.moveTo2")),
								h.option.attrs({ value: TOP }).children(props.label),
								folders.filter((f) => !selected.has(f.id)).map((f) => h.option.key(f.id).attrs({ value: f.id }).children(folderPath(f))),
							),
					readOnly ? null : h.button.attrs({ type: "button", "aria-keyshortcuts": "Delete", ...sx(styles.action, styles.danger) }).disabled(model.selected.length === 0).on("click", FileBrowserMessage.ClickedDelete()).children(t(h, "fileBrowser.delete")),
				),
			),
			h.div.attrs(sx(styles.frame)).children(
				h.div.attrs(sx(styles.cols, styles.head)).children(
					h.button.attrs({ type: "button", ...sx(styles.sort) }).on("click", FileBrowserMessage.ClickedSort({ by: "name" })).children(sortLabel("name", "Name")),
					h.button.attrs({ type: "button", ...sx(styles.sort, styles.sortEnd, styles.hideNarrow) }).on("click", FileBrowserMessage.ClickedSort({ by: "modified" })).children(sortLabel("modified", "Modified")),
					h.button.attrs({ type: "button", ...sx(styles.sort, styles.sortEnd) }).on("click", FileBrowserMessage.ClickedSort({ by: "size" })).children(sortLabel("size", "Size")),
				),
				rows.length === 0
					? h.p.attrs({ "data-drop": folder ?? TOP, "data-over": model.over !== null && model.over === (folder ?? TOP) ? "" : undefined, ...sx(styles.empty) }).children(readOnly ? t(h, "fileBrowser.thisFolderIsEmpty") : t(h, "fileBrowser.thisFolderIsEmpty2"))
					: h.div
						.ref(List)
						.attrs({
							id: `${base}-list`,
							role: "listbox",
							"aria-multiselectable": "true",
							"aria-label": path.at(-1)?.name ?? props.label,
							"aria-activedescendant": model.active === null ? undefined : `${base}-item-${model.active}`,
							tabindex: "0",
							...sx(styles.list),
						})
						.on("keydown", ({ key, shift, ctrl, meta, alt }) => {
							// while renaming, keys belong to the field: Backspace edits, it doesn't go up a folder
							if (model.renaming !== null || key === "Tab" || key === "Escape") return undefined
							return FileBrowserMessage.PressedKey({ key, shift, mod: ctrl || meta, alt })
						}, { preventDefault: true })
						.children(
							rows.map((item) => {
								const isSel = selected.has(item.id)
								const renaming = model.renaming === item.id
								return h.div
									.key(item.id)
									.ref(Row.at(item.id))
									.attrs({
										id: `${base}-item-${item.id}`,
										role: "option",
										"aria-selected": isSel ? "true" : "false",
										draggable: readOnly || renaming ? undefined : "true",
										"data-drag": item.id,
										...(item.kind === "folder" ? { "data-drop": item.id, "data-over": model.over === item.id ? "" : undefined } : {}),
										...sx(styles.cols, styles.row, model.active === item.id && styles.active),
									})
									.on("click", ({ shift, ctrl, meta }) => FileBrowserMessage.ClickedItem({ id: item.id, shift, mod: ctrl || meta }))
									.on("dblclick", FileBrowserMessage.OpenedItem({ id: item.id }))
									.children(
										h.span.attrs(sx(styles.nameCell)).children(
											h.svg.attrs({ viewBox: "0 0 16 16", width: "16", height: "16", fill: "none", "aria-hidden": "true", ...sx(styles.icon, item.kind === "folder" && styles.folderIcon) }).children(
												...glyph(item).map((d) => h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.3", "stroke-linejoin": "round", "stroke-linecap": "round" })),
											),
											renaming
												? Input(h, { size: "sm", style: styles.draft })
													.ref(Draft)
													.attrs({ "aria-label": t(h, "fileBrowser.renameName", { name: item.name }), autocomplete: "off", spellcheck: "false" })
													.value(model.draft)
													.on("input", ({ value }) => FileBrowserMessage.UpdatedDraft({ name: value }))
													.on("keydown", ({ key }) => (key === "Enter" || key === "Escape" ? FileBrowserMessage.PressedDraftKey({ key }) : undefined))
													.on("blur", FileBrowserMessage.BlurredDraft())
												: h.span.attrs(sx(styles.name)).children(item.name),
										),
										h.span.attrs(sx(styles.meta, styles.hideNarrow)).children(item.modified ?? "—"),
										h.span.attrs(sx(styles.meta)).children(item.kind === "folder" ? countLabel(h, props.items.filter((i) => i.parent === item.id).length, "item", localeOf(h, props.locale)) : bytes(item.size, localeOf(h, props.locale))),
									)
							}),
						),
			),
			h.div.attrs({ role: "status", ...sx(styles.foot) }).children(
				h.span.attrs(sx(styles.plain)).children(
					model.selected.length === 0 ? countLabel(h, rows.length, "item", localeOf(h, props.locale)) : t(h, "fileBrowser.formatnumberOfFormatcountSelected", { formatNumber: formatNumber(model.selected.length, localeOf(h, props.locale)), formatCount: countLabel(h, rows.length, "item", localeOf(h, props.locale)), value: (selectedBytes === 0 ? "" : `, ${bytes(selectedBytes, localeOf(h, props.locale))}`) }),
				),
				h.span.attrs(sx(styles.plain)).children(readOnly ? t(h, "fileBrowser.doubleClickOrEnter") : t(h, "fileBrowser.doubleClickOrEnter2")),
			),
		)
	},
})

