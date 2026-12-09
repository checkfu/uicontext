import { Command, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { FileLibrary, TRASH } from "../../../canvas/FileLibrary.ts"
import { frame, PageBar } from "../../../AppFrame.ts"
import { ButtonLink } from "../../../Button.ts"
import { QueryView } from "../../../QueryView.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { sx } from "../../../Sx.ts"
import { color, space } from "../../../tokens.stylex.ts"
import { copiedNote, LibraryChange } from "../domain/Design.ts"
import { makeRequestNonce } from "../../../RequestNonce.ts"
import { ChangeLibrary, GetLibrary, ReloadLibrary } from "../queries/GetLibrary.ts"
import { DesignRoute, filesHref, settingsHref } from "../routes.ts"

// Home: the team's files, each drawn from its first page. Search, folders and a trash narrow the
// list; each file opens on its first page, and its menu renames, copies, moves or trashes it. The
// open folder is in the URL, so Back goes from a folder to every file.

export const FilesPageMessage = UiSchema.TaggedEnum({
	Browsed: { place: Schema.NullOr(Schema.String) },
	Opened: { id: Schema.String },
	AskedNewFile: { folder: Schema.NullOr(Schema.String) },
	Changed: { change: LibraryChange },
	AskedDuplicate: { id: Schema.String },
	AskedFolder: { name: Schema.String },
	Made: { file: Schema.String },
	/** a copy landed; `skipped` layers lost a link on the way */
	Copied: { skipped: Schema.Number },
	/** joined a team file on opening it */
	Joined: { file: Schema.String },
	Failed: { note: Schema.String },
	Settled: {},
	Retried: {},
})
type FilesPageMessage = typeof FilesPageMessage.Type

const styles = stylex.create({
	body: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.app },
	content: { boxSizing: "border-box", width: "100%", maxWidth: 1200, marginInline: "auto", padding: { default: space.xl, "@media (max-width: 639px)": space.md }, paddingBlockEnd: space.xxl },
	note: { margin: 0, marginBlockEnd: space.md, color: color.danger },
	copied: { margin: 0, marginBlockEnd: space.md, color: color.muted },
	quiet: { margin: 0 },
})


export const FilesPage = Html.component({
	name: "DesignFiles",
	props: Schema.Struct({ folder: Schema.NullOr(Schema.String), now: Schema.String }),
	model: Schema.Struct({ copying: Schema.NullOr(Schema.String), opening: Schema.NullOr(Schema.String), note: Schema.NullOr(Schema.String), copied: Schema.NullOr(Schema.String), nonce: Schema.String, made: Schema.Number, creating: Schema.Boolean }),
	message: FilesPageMessage,
	queries: { library: { query: GetLibrary, args: () => ({}) } },
}).make({
	init: () => ({ copying: null, opening: null, note: null, copied: null, nonce: makeRequestNonce().slice(0, 6), made: 0, creating: false }),
	update: {
		Browsed: ($, { place }) => $.run(Router.push(DesignRoute, DesignRoute.Files({ search: place === null ? {} : { folder: place } })).pipe(Command.asNoop)),
		Opened: ($, { id }) => {
			// a team file the person isn't on yet: join it, then open it
			const file = AsyncResult.getOrElse($.queries.library, () => undefined)?.files.find((f) => f.id === id)
			if (file?.joined === false) return $.model.opening !== null ? $.model : $.evolve({ opening: id, note: null }).run(change({ _tag: "JoinFile", id }, $.props.now, FilesPageMessage.Joined({ file: id })))
			return $.run(Router.push(DesignRoute, DesignRoute.File({ params: { file: id } })).pipe(Command.asNoop))
		},
		Joined: ($, { file }) => $.evolve({ opening: null }).run(Router.push(DesignRoute, DesignRoute.File({ params: { file } })).pipe(Command.asNoop)),
		AskedNewFile: ($, { folder }) => {
			const id = `file-${$.model.nonce}-${$.model.made}`
			return $.evolve({ note: null, made: $.model.made + 1, creating: true }).run(change({ _tag: "CreateFile", id, name: "Untitled", page: "page-1", folder }, $.props.now, FilesPageMessage.Made({ file: id })))
		},
		AskedDuplicate: ($, { id }) =>
			$.evolve({ copying: id, note: null, copied: null, made: $.model.made + 1 }).run(
				ChangeLibrary.make({ change: { _tag: "DuplicateFile", id, copy: `file-${$.model.nonce}-${$.model.made}` }, at: $.props.now }).pipe(Command.match({ onSuccess: ({ skipped }) => FilesPageMessage.Copied({ skipped }), onFailure: () => FilesPageMessage.Failed({ note: "That didn’t save. Try again." }) })),
			),
		AskedFolder: ($, { name }) =>
			$.evolve({ note: null, made: $.model.made + 1 }).run(change({ _tag: "CreateFolder", id: `folder-${$.model.nonce}-${$.model.made}`, name }, $.props.now, FilesPageMessage.Settled())),
		Changed: ($, { change: c }) => $.evolve({ note: null, copied: null }).run(change(c, $.props.now, FilesPageMessage.Settled())),
		Made: ($, { file }) => $.evolve({ creating: false }).run(Router.push(DesignRoute, DesignRoute.File({ params: { file } })).pipe(Command.asNoop)),
		Copied: ($, { skipped }) => $.evolve({ copying: null, copied: copiedNote(skipped) }),
		Failed: ($, { note }) => $.evolve({ copying: null, opening: null, creating: false, note }),
		Settled: ($) => $.model,
		Retried: ($) => $.run(ReloadLibrary.make()),
	},
	view: (h, model) => {
		const folder = h.props.folder
		const library = AsyncResult.getOrElse(h.queries.library, () => undefined)
		const shown = library?.folders.find((f) => f.id === folder)
		const trail = [{ label: "Files", ...(folder === null ? {} : { href: filesHref() }) }, ...(folder === TRASH ? [{ label: "Trash" }] : shown === undefined ? [] : [{ label: shown.name }])]
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { trail, actions: [ButtonLink(h, settingsHref(), { emphasis: "ghost", size: "sm" }).children("Settings")] }),
			h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.content)).children(
					model.note !== null && h.p.attrs({ role: "alert", ...sx(styles.note) }).children(model.note),
					h.p.attrs({ role: "status", ...sx(model.copied === null ? styles.quiet : styles.copied) }).children(model.copied ?? ""),
					QueryView(h, h.queries.library, {
						label: "Loading files",
						loading: () => SkeletonList(h, { label: "Loading files", count: 6 }),
						copy: { Unreachable: "Couldn’t load the files." },
						retry: FilesPageMessage.Retried(),
						ready: (lib) =>
							FileLibrary(h, {
								key: "library",
								props: { label: "Files", files: lib.files, folders: lib.folders, place: folder, now: h.props.now, creating: model.creating, copying: model.copying, opening: model.opening },
								onEmit: {
									RequestedPlace: ({ place }) => FilesPageMessage.Browsed({ place }),
									RequestedOpen: ({ id }) => FilesPageMessage.Opened({ id }),
									RequestedNewFile: ({ folder: into }) => FilesPageMessage.AskedNewFile({ folder: into }),
									RequestedRename: ({ id, name }) => FilesPageMessage.Changed({ change: { _tag: "RenameFile", id, name } }),
									RequestedDuplicate: ({ id }) => FilesPageMessage.AskedDuplicate({ id }),
									RequestedMove: ({ id, folder: to }) => FilesPageMessage.Changed({ change: { _tag: "MoveFile", id, folder: to } }),
									RequestedTrash: ({ id }) => FilesPageMessage.Changed({ change: { _tag: "TrashFile", id } }),
									RequestedRestore: ({ id }) => FilesPageMessage.Changed({ change: { _tag: "RestoreFile", id } }),
									RequestedDelete: ({ id }) => FilesPageMessage.Changed({ change: { _tag: "DeleteFile", id } }),
									RequestedNewFolder: ({ name }) => FilesPageMessage.AskedFolder({ name }),
									RequestedRenameFolder: ({ id, name }) => FilesPageMessage.Changed({ change: { _tag: "RenameFolder", id, name } }),
									RequestedDeleteFolder: ({ id }) => FilesPageMessage.Changed({ change: { _tag: "DeleteFolder", id } }),
								},
							}),
					}),
				),
			),
		)
	},
})

/** Sends one change; a refusal says so, in plain words. */
const change = (c: LibraryChange, at: string, done: FilesPageMessage) =>
	ChangeLibrary.make({ change: c, at }).pipe(Command.match({ onSuccess: () => done, onFailure: () => FilesPageMessage.Failed({ note: "That didn’t save. Try again." }) }))
