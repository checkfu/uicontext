import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { labels } from "../locale/labels.ts"
import { fileLibraryLabels } from "../locale/en/fileLibrary.ts"
import { localeSource } from "../locale/key.ts"
import type { MenuEntry } from "../Menu.core.ts"
import { themeSource } from "../theme/key.ts"
import { Shape } from "./Scene.ts"

const { t } = labels(fileLibraryLabels)

// A team's canvas files with no view: design files or boards, each drawn from its first page, in
// folders, with a trash. A search looks through every folder; a folder or the trash narrows the
// list. Every member sees every file; a file's role says what they may do with it (a viewer opens
// and copies, an editor also renames and moves, an owner also trashes, restores and deletes for good).
// A team file the person has no seat on only opens, and opening it joins it.
// The app owns the files and which place is open; the library asks for each change. ./FileLibrary.ts
// draws it in the browser, ../native/canvas/FileLibrary.ts on a phone.

/** The trash, as a place. */
export const TRASH = "@trash"

export const LibraryRole = /* @__PURE__ */ Schema.Literals(["owner", "editor", "viewer"])
export type LibraryRole = typeof LibraryRole.Type

export const LibraryFile = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** the folder it's in; null, or a folder that's gone, is the top */
	folder: Schema.NullOr(Schema.String),
	trashed: Schema.Boolean,
	/** when it last changed, as an ISO time */
	edited: Schema.String,
	pages: Schema.Number,
	role: LibraryRole,
	/** its first page's layers, drawn small on the card */
	cover: Schema.Array(Shape),
	/** false for a team file the person has no seat on yet: opening it joins it */
	joined: Schema.optional(Schema.Boolean),
	/** how the cover draws: a design file's layers (the default), or a board's sketchy shapes */
	look: Schema.optional(Schema.Literals(["design", "board"])),
})
export type LibraryFile = typeof LibraryFile.Type

export const LibraryFolder = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String })
export type LibraryFolder = typeof LibraryFolder.Type

export const FileLibraryProps = /* @__PURE__ */ Schema.Struct({
	/** what the files are: "Files", "Boards" */
	label: Schema.String,
	/** the new button, the search box and every file's place, for files that aren't called files: "New board", "Search boards", "All boards" */
	newLabel: Schema.optional(Schema.String),
	searchLabel: Schema.optional(Schema.String),
	allLabel: Schema.optional(Schema.String),
	files: Schema.Array(LibraryFile),
	folders: Schema.Array(LibraryFolder),
	/** the open place: a folder's id, TRASH, or null for every file */
	place: Schema.NullOr(Schema.String),
	/** for "Edited 2 hours ago"; the date alone without it */
	now: Schema.optional(Schema.String),
	/** a file being made: New file waits */
	creating: Schema.optional(Schema.Boolean),
	/** a file being copied */
	copying: Schema.optional(Schema.NullOr(Schema.String)),
	/** a team file being joined, on its way open */
	opening: Schema.optional(Schema.NullOr(Schema.String)),
})
export type FileLibraryProps = typeof FileLibraryProps.Type

export const FileLibraryEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a folder, the trash or every file (null) was picked */
	RequestedPlace: { place: Schema.NullOr(Schema.String) },
	RequestedOpen: { id: Schema.String },
	/** New file, in the open folder if there is one */
	RequestedNewFile: { folder: Schema.NullOr(Schema.String) },
	/** a new name, trimmed and changed */
	RequestedRename: { id: Schema.String, name: Schema.String },
	RequestedDuplicate: { id: Schema.String },
	/** into a folder, or to the top when null */
	RequestedMove: { id: Schema.String, folder: Schema.NullOr(Schema.String) },
	RequestedTrash: { id: Schema.String },
	RequestedRestore: { id: Schema.String },
	/** for good, from the trash, after the person confirmed */
	RequestedDelete: { id: Schema.String },
	RequestedNewFolder: { name: Schema.String },
	RequestedRenameFolder: { id: Schema.String, name: Schema.String },
	/** its files move to the top; after the person confirmed */
	RequestedDeleteFolder: { id: Schema.String },
})
export type FileLibraryEvents = typeof FileLibraryEvents.Type

export const FileLibraryMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	TypedQuery: { query: Schema.String },
	PickedPlace: { place: Schema.NullOr(Schema.String) },
	PressedFile: { id: Schema.String },
	PressedNewFile: {},
	/** a file's menu: open, rename, duplicate, trash, restore, delete */
	PickedFileAction: { id: Schema.String, value: Schema.String },
	PickedMoveTo: { id: Schema.String, folder: Schema.String },
	PressedNewFolder: {},
	/** the open folder's menu: rename, delete */
	PickedFolderAction: { value: Schema.String },
	TypedDraft: { name: Schema.String },
	CommittedDraft: {},
	CancelledDraft: {},
	ConfirmedDelete: {},
	CancelledDelete: {},
})
export type FileLibraryMessage = typeof FileLibraryMessage.Type

export const FileLibraryModel = /* @__PURE__ */ Schema.Struct({
	query: Schema.String,
	/** what's being named: a file's id, `folder:<id>`, or NEW_FOLDER */
	naming: Schema.NullOr(Schema.String),
	draft: Schema.String,
	/** what waits for a confirmed delete: a file's id or `folder:<id>` */
	confirming: Schema.NullOr(Schema.String),
})
export type FileLibraryModel = typeof FileLibraryModel.Type

/** A change to the team's files or folders, as a library's home asks for it. */
export const LibraryChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("CreateFile", { id: Schema.String, name: Schema.String, page: Schema.String, folder: Schema.NullOr(Schema.String) }),
	Schema.TaggedStruct("RenameFile", { id: Schema.String, name: Schema.String }),
	Schema.TaggedStruct("DuplicateFile", { id: Schema.String, copy: Schema.String }),
	Schema.TaggedStruct("MoveFile", { id: Schema.String, folder: Schema.NullOr(Schema.String) }),
	Schema.TaggedStruct("TrashFile", { id: Schema.String }),
	Schema.TaggedStruct("RestoreFile", { id: Schema.String }),
	Schema.TaggedStruct("DeleteFile", { id: Schema.String }),
	Schema.TaggedStruct("CreateFolder", { id: Schema.String, name: Schema.String }),
	Schema.TaggedStruct("RenameFolder", { id: Schema.String, name: Schema.String }),
	Schema.TaggedStruct("DeleteFolder", { id: Schema.String }),
	/** a seat on a team file, as an editor: what opening one the person isn't on does */
	Schema.TaggedStruct("JoinFile", { id: Schema.String }),
])
export type LibraryChange = typeof LibraryChange.Type

/** "Habit app copy", "Habit app copy 2": a copy's name that no other file has. */
export const copyName = (name: string, taken: ReadonlyArray<string>) => {
	const base = `${name} copy`
	if (!taken.includes(base)) return base
	let n = 2
	while (taken.includes(`${base} ${n}`)) n++
	return `${base} ${n}`
}

export const NEW_FOLDER = "@new-folder"
const FOLDER = "folder:"

const rank = { viewer: 0, editor: 1, owner: 2 } as const
/** Whether `role` may do what needs `least`. */
export const can = (role: LibraryRole, least: LibraryRole) => rank[role] >= rank[least]

/** The folder a file shows in: null at the top, and for a folder that's gone. */
export const folderOf = (file: LibraryFile, folders: ReadonlyArray<LibraryFolder>): string | null =>
	file.folder !== null && folders.some((f) => f.id === file.folder) ? file.folder : null

const searchable = (text: string) => text.normalize("NFKD").replaceAll(/\p{M}/gu, "").toLowerCase()

/**
 * The files a place shows, most recently edited first: the trash shows trashed files; a search
 * looks in every folder (never the trash, unless it's open); a folder shows its own.
 */
export const shownFiles = (props: Pick<FileLibraryProps, "files" | "folders" | "place">, query: string): ReadonlyArray<LibraryFile> => {
	const q = searchable(query.trim())
	const inTrash = props.place === TRASH
	return props.files
		.filter((f) => f.trashed === inTrash)
		.filter((f) => (q === "" ? inTrash || props.place === null || folderOf(f, props.folders) === props.place : searchable(f.name).includes(q)))
		.toSorted((a, b) => (a.edited < b.edited ? 1 : a.edited > b.edited ? -1 : a.name.localeCompare(b.name)))
}

/** What an empty list says, by why it's empty. */
export const emptyNote = (from: object, place: string | null, query: string): { readonly title: string; readonly hint: string } =>
	query.trim() !== ""
		? { title: t(from, "fileLibrary.noMatch"), hint: t(from, "fileLibrary.noMatchHint") }
		: place === TRASH
			? { title: t(from, "fileLibrary.trashEmpty"), hint: t(from, "fileLibrary.trashEmptyHint") }
			: place !== null
				? { title: t(from, "fileLibrary.folderEmpty"), hint: t(from, "fileLibrary.folderEmptyHint") }
				: { title: t(from, "fileLibrary.noFiles"), hint: t(from, "fileLibrary.noFilesHint") }

/** A file's menu, by its role and whether it's in the trash. "Move to" lists the folders, the file's own checked. */
export const fileEntries = (from: object, file: LibraryFile, folders: ReadonlyArray<LibraryFolder>): ReadonlyArray<MenuEntry> => {
	if (file.trashed)
		return can(file.role, "owner")
			? [
					{ _tag: "Item", value: "restore", label: t(from, "fileLibrary.restore") },
					{ _tag: "Item", value: "delete", label: t(from, "fileLibrary.deleteForever"), tone: "danger" },
				]
			: []
	if (file.joined === false) return [{ _tag: "Item", value: "open", label: t(from, "fileLibrary.open") }]
	const at = folderOf(file, folders) ?? ""
	return [
		{ _tag: "Item", value: "open", label: t(from, "fileLibrary.open") },
		...(can(file.role, "editor") ? [{ _tag: "Item", value: "rename", label: t(from, "fileLibrary.rename") } as const] : []),
		{ _tag: "Item", value: "duplicate", label: t(from, "fileLibrary.duplicate") },
		...(can(file.role, "editor") && folders.length > 0
			? [{
					_tag: "Submenu",
					value: "move",
					label: t(from, "fileLibrary.moveTo"),
					entries: [{ _tag: "Radio", group: "folder", value: at, options: [{ value: "", label: t(from, "fileLibrary.noFolder") }, ...folders.map((f) => ({ value: f.id, label: f.name }))] }],
				} as const]
			: []),
		...(can(file.role, "owner")
			? [{ _tag: "Separator" } as const, { _tag: "Item", value: "trash", label: t(from, "fileLibrary.moveToTrash"), tone: "danger" } as const]
			: []),
	]
}

/** The open folder's menu. */
export const folderEntries = (from: object): ReadonlyArray<MenuEntry> => [
	{ _tag: "Item", value: "rename", label: t(from, "fileLibrary.renameFolder") },
	{ _tag: "Item", value: "delete", label: t(from, "fileLibrary.deleteFolder"), tone: "danger" },
]

/** "Edited 2 hours ago", as a card's quiet line. */
export const fileMeta = (from: object, edited: string) => t(from, "fileLibrary.meta", { edited })

/**
 * A card's quiet line: what's happening to it, else when it changed and what the person may do
 * with it ("Edited 2 hours ago · Can view"); an owner's says only when. A team file not joined yet says so.
 */
export const cardMeta = (from: object, file: LibraryFile, edited: string, props: Pick<FileLibraryProps, "copying" | "opening">) =>
	props.opening === file.id ? t(from, "fileLibrary.joining")
		: props.copying === file.id ? t(from, "fileLibrary.copying")
		: file.joined === false ? t(from, "fileLibrary.teamFile")
		: file.role === "owner" ? fileMeta(from, edited)
		: t(from, file.role === "editor" ? "fileLibrary.canEdit" : "fileLibrary.canView", { meta: fileMeta(from, edited) })

const FileLibraryDefinition = /* @__PURE__ */ Component.define({
	name: "FileLibrary",
	props: FileLibraryProps,
	model: FileLibraryModel,
	message: FileLibraryMessage,
	events: FileLibraryEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The library with no view; the browser and native finish it with their own. */
export const FileLibraryLogic = /* @__PURE__ */ FileLibraryDefinition.logic({
	init: () => ({ query: "", naming: null, draft: "", confirming: null }),
	update: ($, message) =>
		FileLibraryMessage.match(message, {
			TypedQuery: ({ query }) => $.evolve({ query }),
			PickedPlace: ({ place }) => $.evolve({ naming: null, confirming: null }).emit(FileLibraryEvents.RequestedPlace({ place })),
			PressedFile: ({ id }) => ($.model.naming === id || $.props.opening === id ? $.model : $.emit(FileLibraryEvents.RequestedOpen({ id }))),
			PressedNewFile: () => ($.props.creating === true ? $.model : $.emit(FileLibraryEvents.RequestedNewFile({ folder: $.props.place === TRASH ? null : $.props.place }))),
			PickedFileAction: ({ id, value }) => {
				const file = $.props.files.find((f) => f.id === id)
				if (file === undefined) return $.model
				switch (value) {
					case "open":
						return $.emit(FileLibraryEvents.RequestedOpen({ id }))
					case "rename":
						return can(file.role, "editor") ? $.evolve({ naming: id, draft: file.name, confirming: null }) : $.model
					case "duplicate":
						return $.emit(FileLibraryEvents.RequestedDuplicate({ id }))
					case "trash":
						return can(file.role, "owner") ? $.emit(FileLibraryEvents.RequestedTrash({ id })) : $.model
					case "restore":
						return can(file.role, "owner") ? $.emit(FileLibraryEvents.RequestedRestore({ id })) : $.model
					case "delete":
						return can(file.role, "owner") && file.trashed ? $.evolve({ confirming: id, naming: null }) : $.model
					default:
						return $.model
				}
			},
			PickedMoveTo: ({ id, folder }) => {
				const file = $.props.files.find((f) => f.id === id)
				const to = folder === "" ? null : folder
				return file === undefined || !can(file.role, "editor") || folderOf(file, $.props.folders) === to ? $.model : $.emit(FileLibraryEvents.RequestedMove({ id, folder: to }))
			},
			PressedNewFolder: () => $.evolve({ naming: NEW_FOLDER, draft: "", confirming: null }),
			PickedFolderAction: ({ value }) => {
				const folder = $.props.folders.find((f) => f.id === $.props.place)
				if (folder === undefined) return $.model
				return value === "rename" ? $.evolve({ naming: `${FOLDER}${folder.id}`, draft: folder.name, confirming: null })
					: value === "delete" ? $.evolve({ confirming: `${FOLDER}${folder.id}`, naming: null })
					: $.model
			},
			TypedDraft: ({ name }) => $.evolve({ draft: name }),
			CancelledDraft: () => $.evolve({ naming: null }),
			CommittedDraft: () => {
				const naming = $.model.naming
				const name = $.model.draft.trim()
				// closed first: Enter and the blur that follows both commit, and the second finds nothing
				const next = $.evolve({ naming: null, draft: "" })
				if (naming === null || name === "") return next
				if (naming === NEW_FOLDER) return next.emit(FileLibraryEvents.RequestedNewFolder({ name }))
				if (naming.startsWith(FOLDER)) {
					const id = naming.slice(FOLDER.length)
					return $.props.folders.find((f) => f.id === id)?.name === name ? next : next.emit(FileLibraryEvents.RequestedRenameFolder({ id, name }))
				}
				return $.props.files.find((f) => f.id === naming)?.name === name ? next : next.emit(FileLibraryEvents.RequestedRename({ id: naming, name }))
			},
			ConfirmedDelete: () => {
				const target = $.model.confirming
				const next = $.evolve({ confirming: null })
				if (target === null) return next
				return target.startsWith(FOLDER)
					? next.emit(FileLibraryEvents.RequestedDeleteFolder({ id: target.slice(FOLDER.length) }))
					: next.emit(FileLibraryEvents.RequestedDelete({ id: target }))
			},
			CancelledDelete: () => $.evolve({ confirming: null }),
		}),
})

/** What a pending delete names, for its dialog: the file's or folder's name, and whether it's a folder. */
export const confirmingOf = (props: FileLibraryProps, confirming: string | null): { readonly name: string; readonly folder: boolean } | null => {
	if (confirming === null) return null
	if (confirming.startsWith(FOLDER)) {
		const folder = props.folders.find((f) => f.id === confirming.slice(FOLDER.length))
		return folder === undefined ? null : { name: folder.name, folder: true }
	}
	const file = props.files.find((f) => f.id === confirming)
	return file === undefined ? null : { name: file.name, folder: false }
}

/** The folder being renamed, or null. */
export const renamingFolder = (naming: string | null) => (naming !== null && naming.startsWith(FOLDER) ? naming.slice(FOLDER.length) : null)
