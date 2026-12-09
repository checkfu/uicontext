import { Command, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { FileLibrary, TRASH } from "../../../canvas/FileLibrary.ts"
import { LibraryChange } from "../../../canvas/FileLibrary.core.ts"
import { frame, PageBar } from "../../../AppFrame.ts"
import { QueryView } from "../../../QueryView.ts"
import { makeRequestNonce } from "../../../RequestNonce.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { sx } from "../../../Sx.ts"
import { color, space } from "../../../tokens.stylex.ts"
import { ChangeBoardLibrary, GetBoardLibrary, ReloadBoardLibrary } from "../queries/BoardLibrary.ts"
import { BoardRoute, boardsHref } from "../routes.ts"

// The team's boards, each drawn from its shapes: search, folders and a trash narrow the list; a board
// opens on its canvas, and its menu renames, copies, moves or trashes it. The open folder is in the
// URL, so Back goes from a folder to every board.

const BoardsPageMessage = UiSchema.TaggedEnum({
	Browsed: { place: Schema.NullOr(Schema.String) },
	Opened: { id: Schema.String },
	AskedNewBoard: { folder: Schema.NullOr(Schema.String) },
	AskedDuplicate: { id: Schema.String },
	AskedFolder: { name: Schema.String },
	Changed: { change: LibraryChange },
	Made: { board: Schema.String },
	Copied: {},
	Failed: { note: Schema.String },
	Settled: {},
	Retried: {},
})
type BoardsPageMessage = typeof BoardsPageMessage.Type

const styles = stylex.create({
	body: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.app },
	content: { boxSizing: "border-box", width: "100%", maxWidth: 1200, marginInline: "auto", padding: { default: space.xl, "@media (max-width: 639px)": space.md }, paddingBlockEnd: space.xxl },
	note: { margin: 0, marginBlockEnd: space.md, color: color.danger },
})

const change = (c: LibraryChange, at: string, done: BoardsPageMessage) =>
	ChangeBoardLibrary.make({ change: c, at }).pipe(Command.match({ onSuccess: () => done, onFailure: () => BoardsPageMessage.Failed({ note: "That didn’t save. Try again." }) }))
const open = (id: string) => Router.push(BoardRoute, BoardRoute.Board({ params: { id }, search: {} })).pipe(Command.asNoop)

export const BoardsPage = Html.component({
	name: "WhiteboardBoards",
	props: Schema.Struct({ folder: Schema.NullOr(Schema.String), now: Schema.String }),
	model: Schema.Struct({ copying: Schema.NullOr(Schema.String), note: Schema.NullOr(Schema.String), nonce: Schema.String, made: Schema.Number, creating: Schema.Boolean }),
	message: BoardsPageMessage,
	queries: { library: { query: GetBoardLibrary, args: () => ({}) } },
}).make({
	init: () => ({ copying: null, note: null, nonce: makeRequestNonce().slice(0, 6), made: 0, creating: false }),
	update: {
		Browsed: ($, { place }) => $.run(Router.push(BoardRoute, BoardRoute.Boards({ search: place === null ? {} : { folder: place } })).pipe(Command.asNoop)),
		Opened: ($, { id }) => $.run(open(id)),
		AskedNewBoard: ($, { folder }) => {
			const id = `board-${$.model.nonce}-${$.model.made}`
			return $.evolve({ note: null, made: $.model.made + 1, creating: true }).run(change({ _tag: "CreateFile", id, name: "Untitled board", page: id, folder }, $.props.now, BoardsPageMessage.Made({ board: id })))
		},
		AskedDuplicate: ($, { id }) =>
			$.evolve({ copying: id, note: null, made: $.model.made + 1 }).run(change({ _tag: "DuplicateFile", id, copy: `board-${$.model.nonce}-${$.model.made}` }, $.props.now, BoardsPageMessage.Copied())),
		AskedFolder: ($, { name }) =>
			$.evolve({ note: null, made: $.model.made + 1 }).run(change({ _tag: "CreateFolder", id: `folder-${$.model.nonce}-${$.model.made}`, name }, $.props.now, BoardsPageMessage.Settled())),
		Changed: ($, { change: c }) => $.evolve({ note: null }).run(change(c, $.props.now, BoardsPageMessage.Settled())),
		Made: ($, { board }) => $.evolve({ creating: false }).run(open(board)),
		Copied: ($) => $.evolve({ copying: null }),
		Failed: ($, { note }) => $.evolve({ copying: null, creating: false, note }),
		Settled: ($) => $.model,
		Retried: ($) => $.run(ReloadBoardLibrary.make()),
	},
	view: (h, model) => {
		const folder = h.props.folder
		const library = h.queries.library
		const shown = AsyncResult.isSuccess(library) ? library.value.folders.find((f) => f.id === folder) : undefined
		const trail = [{ label: "Boards", ...(folder === null ? {} : { href: boardsHref() }) }, ...(folder === TRASH ? [{ label: "Trash" }] : shown === undefined ? [] : [{ label: shown.name }])]
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { trail }),
			h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.content)).children(
					model.note !== null && h.p.attrs({ role: "alert", ...sx(styles.note) }).children(model.note),
					QueryView(h, library, {
						label: "Loading boards",
						loading: () => SkeletonList(h, { label: "Loading boards", count: 6 }),
						copy: { Unreachable: "Couldn’t load the boards." },
						retry: BoardsPageMessage.Retried(),
						ready: (lib) =>
							FileLibrary(h, {
								key: "library",
								props: { label: "Boards", newLabel: "New board", searchLabel: "Search boards", allLabel: "All boards", files: lib.files, folders: lib.folders, place: folder, now: h.props.now, creating: model.creating, copying: model.copying },
								onEmit: {
									RequestedPlace: ({ place }) => BoardsPageMessage.Browsed({ place }),
									RequestedOpen: ({ id }) => BoardsPageMessage.Opened({ id }),
									RequestedNewFile: ({ folder: into }) => BoardsPageMessage.AskedNewBoard({ folder: into }),
									RequestedRename: ({ id, name }) => BoardsPageMessage.Changed({ change: { _tag: "RenameFile", id, name } }),
									RequestedDuplicate: ({ id }) => BoardsPageMessage.AskedDuplicate({ id }),
									RequestedMove: ({ id, folder: to }) => BoardsPageMessage.Changed({ change: { _tag: "MoveFile", id, folder: to } }),
									RequestedTrash: ({ id }) => BoardsPageMessage.Changed({ change: { _tag: "TrashFile", id } }),
									RequestedRestore: ({ id }) => BoardsPageMessage.Changed({ change: { _tag: "RestoreFile", id } }),
									RequestedDelete: ({ id }) => BoardsPageMessage.Changed({ change: { _tag: "DeleteFile", id } }),
									RequestedNewFolder: ({ name }) => BoardsPageMessage.AskedFolder({ name }),
									RequestedRenameFolder: ({ id, name }) => BoardsPageMessage.Changed({ change: { _tag: "RenameFolder", id, name } }),
									RequestedDeleteFolder: ({ id }) => BoardsPageMessage.Changed({ change: { _tag: "DeleteFolder", id } }),
								},
							}),
					}),
				),
			),
		)
	},
})
