import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { FileLibrary, LibraryFile, LibraryFolder, TRASH } from "../../../../src/canvas/FileLibrary.ts"
import { habitScreens, retroBoard } from "../_shared/canvas.ts"

const now = "2026-11-30T13:45:00.000Z"
const ago = (minutes: number) => new Date(Date.parse(now) - minutes * 60_000).toISOString()

const folders: ReadonlyArray<LibraryFolder> = [{ id: "mobile", name: "Mobile" }, { id: "rituals", name: "Team rituals" }]
const files: ReadonlyArray<LibraryFile> = [
	{ id: "habit", name: "Habit app — v2", folder: "mobile", trashed: false, edited: ago(12), pages: 4, role: "owner", cover: habitScreens },
	{ id: "retro", name: "Sprint 14 retro", folder: "rituals", trashed: false, edited: ago(60 * 26), pages: 1, role: "editor", cover: retroBoard, look: "board" },
	{ id: "onboarding", name: "Onboarding flows", folder: null, trashed: false, edited: ago(60 * 24 * 6), pages: 2, role: "viewer", cover: habitScreens },
	{ id: "old", name: "Old icons", folder: null, trashed: true, edited: ago(60 * 24 * 40), pages: 1, role: "owner", cover: [] },
]

const Message = UiSchema.TaggedEnum({
	Browsed: { place: Schema.NullOr(Schema.String) },
	Opened: { id: Schema.String },
	Changed: { files: Schema.Array(LibraryFile) },
	ChangedFolders: { folders: Schema.Array(LibraryFolder) },
})

// The library asks for each change; here they apply at once. A real app sends them to its server.
export const TeamFiles = Html.component({
	name: "TeamFiles",
	model: Schema.Struct({ files: Schema.Array(LibraryFile), folders: Schema.Array(LibraryFolder), place: Schema.NullOr(Schema.String), made: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ files, folders, place: null, made: 0 }),
	update: {
		Browsed: ($, { place }) => $.evolve({ place }),
		Opened: ($) => $.model,
		Changed: ($, { files: next }) => $.evolve({ files: next, made: (n) => n + 1 }),
		ChangedFolders: ($, { folders: next }) => {
			const place = $.model.place
			return $.evolve({ folders: next, made: (n) => n + 1, place: place === null || place === TRASH || next.some((f) => f.id === place) ? place : null })
		},
	},
	view: (h, m) => {
		const edit = (id: string, change: Partial<LibraryFile>) => Message.Changed({ files: m.files.map((f) => (f.id === id ? { ...f, ...change, edited: now } : f)) })
		return FileLibrary(h, {
			key: "files",
			props: { label: "Files", files: m.files, folders: m.folders, place: m.place, now },
			onEmit: {
				RequestedPlace: ({ place }) => Message.Browsed({ place }),
				RequestedOpen: ({ id }) => Message.Opened({ id }),
				RequestedNewFile: ({ folder }) => Message.Changed({ files: [{ id: `new-${m.made}`, name: "Untitled", folder, trashed: false, edited: now, pages: 1, role: "owner", cover: [] }, ...m.files] }),
				RequestedRename: ({ id, name }) => edit(id, { name }),
				RequestedDuplicate: ({ id }) => {
					const file = m.files.find((f) => f.id === id)
					return file === undefined ? undefined : Message.Changed({ files: [{ ...file, id: `copy-${m.made}`, name: `${file.name} (copy)`, role: "owner", edited: now }, ...m.files] })
				},
				RequestedMove: ({ id, folder }) => edit(id, { folder }),
				RequestedTrash: ({ id }) => edit(id, { trashed: true }),
				RequestedRestore: ({ id }) => edit(id, { trashed: false }),
				RequestedDelete: ({ id }) => Message.Changed({ files: m.files.filter((f) => f.id !== id) }),
				RequestedNewFolder: ({ name }) => Message.ChangedFolders({ folders: [...m.folders, { id: `folder-${m.made}`, name }] }),
				RequestedRenameFolder: ({ id, name }) => Message.ChangedFolders({ folders: m.folders.map((f) => (f.id === id ? { ...f, name } : f)) }),
				RequestedDeleteFolder: ({ id }) => Message.ChangedFolders({ folders: m.folders.filter((f) => f.id !== id) }),
			},
		})
	},
})

export const example = { title: "A team's files", description: "Search across folders, open a file, and use its menu to rename, copy, move or trash it." }
