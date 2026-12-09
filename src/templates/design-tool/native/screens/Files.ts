import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { FileLibrary } from "../../../../native/canvas/FileLibrary.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { makeRequestNonce } from "../../../../RequestNonce.ts"
import { copiedNote, LibraryChange } from "../../domain/Design.ts"
import { ChangeLibrary, GetLibrary, ReloadLibrary } from "../../queries/GetLibrary.ts"
import { DesignRoute } from "../../routes.ts"

// The team's files on a phone: the same library, changes and routes as the browser's home. A file
// opens on top of the list, so Back comes home; a folder or the trash takes the list's place.

const FilesMessage = UiSchema.TaggedEnum({
	Browsed: { place: Schema.NullOr(Schema.String) },
	Opened: { id: Schema.String },
	AskedNewFile: { folder: Schema.NullOr(Schema.String) },
	AskedDuplicate: { id: Schema.String },
	AskedFolder: { name: Schema.String },
	Changed: { change: LibraryChange },
	Made: { file: Schema.String },
	/** a copy landed; `skipped` layers lost a link on the way */
	Copied: { skipped: Schema.Number },
	/** joined a team file on opening it */
	Joined: { file: Schema.String },
	Failed: { note: Schema.String },
	Settled: {},
	Retried: {},
})
type FilesMessage = typeof FilesMessage.Type

const styles = themed((t) => ({
	// the bar's color, so the bar, the large title and the files read as one surface
	scroll: { flex: 1, backgroundColor: t.color.panel },
	body: { paddingTop: t.space.sm, paddingBottom: t.space.xxl },
	titled: { paddingTop: 0 },
	note: { ...t.type.meta, color: t.color.danger, paddingHorizontal: t.space.md, paddingBottom: t.space.sm },
	copied: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.md, paddingBottom: t.space.sm },
}) as const)

const change = (c: LibraryChange, at: string, done: FilesMessage) =>
	ChangeLibrary.make({ change: c, at }).pipe(Command.match({ onSuccess: () => done, onFailure: () => FilesMessage.Failed({ note: "That didn’t save. Try again." }) }))

export const FilesScreen = Native.component({
	name: "DesignFilesScreen",
	props: Schema.Struct({ folder: Schema.NullOr(Schema.String), now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ copying: Schema.NullOr(Schema.String), opening: Schema.NullOr(Schema.String), creating: Schema.Boolean, note: Schema.NullOr(Schema.String), copied: Schema.NullOr(Schema.String), nonce: Schema.String, made: Schema.Number }),
	message: FilesMessage,
	reads: { theme: themeSource },
	queries: { library: { query: GetLibrary, args: () => ({}) } },
}).make({
	init: () => ({ copying: null, opening: null, creating: false, note: null, copied: null, nonce: makeRequestNonce().slice(0, 6), made: 0 }),
	update: {
		Browsed: ($, { place }) => $.run(Router.replace(DesignRoute, DesignRoute.Files({ search: place === null ? {} : { folder: place } })).pipe(Command.asNoop)),
		Opened: ($, { id }) => {
			// a team file the person isn't on yet: join it, then open it
			const file = AsyncResult.getOrElse($.queries.library, () => undefined)?.files.find((f) => f.id === id)
			if (file?.joined === false) return $.model.opening !== null ? $.model : $.evolve({ opening: id, note: null }).run(change({ _tag: "JoinFile", id }, $.props.now, FilesMessage.Joined({ file: id })))
			return $.run(Router.push(DesignRoute, DesignRoute.File({ params: { file: id } })).pipe(Command.asNoop))
		},
		Joined: ($, { file }) => $.evolve({ opening: null }).run(Router.push(DesignRoute, DesignRoute.File({ params: { file } })).pipe(Command.asNoop)),
		AskedNewFile: ($, { folder }) => {
			const id = `file-${$.model.nonce}-${$.model.made}`
			return $.evolve({ note: null, creating: true, made: $.model.made + 1 }).run(change({ _tag: "CreateFile", id, name: "Untitled", page: "page-1", folder }, $.props.now, FilesMessage.Made({ file: id })))
		},
		AskedDuplicate: ($, { id }) =>
			$.evolve({ copying: id, note: null, copied: null, made: $.model.made + 1 }).run(
				ChangeLibrary.make({ change: { _tag: "DuplicateFile", id, copy: `file-${$.model.nonce}-${$.model.made}` }, at: $.props.now }).pipe(Command.match({ onSuccess: ({ skipped }) => FilesMessage.Copied({ skipped }), onFailure: () => FilesMessage.Failed({ note: "That didn’t save. Try again." }) })),
			),
		AskedFolder: ($, { name }) =>
			$.evolve({ note: null, made: $.model.made + 1 }).run(change({ _tag: "CreateFolder", id: `folder-${$.model.nonce}-${$.model.made}`, name }, $.props.now, FilesMessage.Settled())),
		Changed: ($, { change: c }) => $.evolve({ note: null, copied: null }).run(change(c, $.props.now, FilesMessage.Settled())),
		Made: ($, { file }) => $.evolve({ creating: false }).run(Router.push(DesignRoute, DesignRoute.File({ params: { file } })).pipe(Command.asNoop)),
		Copied: ($, { skipped }) => $.evolve({ copying: null, copied: copiedNote(skipped) }),
		Failed: ($, { note }) => $.evolve({ copying: null, opening: null, creating: false, note }),
		Settled: ($) => $.model,
		Retried: ($) => $.run(ReloadLibrary.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		return h.scroll.style(s.scroll).contentContainerStyle({ ...s.body, ...(drawsLargeTitle(h, h.props.page) ? s.titled : {}) }).keyboardShouldPersistTaps("handled").prop("keyboardDismissMode", "on-drag").prop("testID", "design-files").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			model.note !== null && h.text.style(s.note).prop("role", "alert").children(model.note),
			model.copied !== null && h.text.style(s.copied).prop("accessibilityLiveRegion", "polite").prop("testID", "copied-note").children(model.copied),
			QueryView(h, h.queries.library, {
				label: "Loading files",
				copy: { Unreachable: "Couldn’t load the files." },
				retry: FilesMessage.Retried(),
				ready: (lib) =>
					FileLibrary(h, {
						key: "library",
						props: { label: "Files", files: lib.files, folders: lib.folders, place: h.props.folder, now: h.props.now, creating: model.creating, copying: model.copying, opening: model.opening },
						onEmit: {
							RequestedPlace: ({ place }) => FilesMessage.Browsed({ place }),
							RequestedOpen: ({ id }) => FilesMessage.Opened({ id }),
							RequestedNewFile: ({ folder }) => FilesMessage.AskedNewFile({ folder }),
							RequestedRename: ({ id, name }) => FilesMessage.Changed({ change: { _tag: "RenameFile", id, name } }),
							RequestedDuplicate: ({ id }) => FilesMessage.AskedDuplicate({ id }),
							RequestedMove: ({ id, folder }) => FilesMessage.Changed({ change: { _tag: "MoveFile", id, folder } }),
							RequestedTrash: ({ id }) => FilesMessage.Changed({ change: { _tag: "TrashFile", id } }),
							RequestedRestore: ({ id }) => FilesMessage.Changed({ change: { _tag: "RestoreFile", id } }),
							RequestedDelete: ({ id }) => FilesMessage.Changed({ change: { _tag: "DeleteFile", id } }),
							RequestedNewFolder: ({ name }) => FilesMessage.AskedFolder({ name }),
							RequestedRenameFolder: ({ id, name }) => FilesMessage.Changed({ change: { _tag: "RenameFolder", id, name } }),
							RequestedDeleteFolder: ({ id }) => FilesMessage.Changed({ change: { _tag: "DeleteFolder", id } }),
						},
					}),
			}),
		)
	},
})
