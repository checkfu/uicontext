import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { LibraryChange } from "../../../../canvas/FileLibrary.core.ts"
import { FileLibrary } from "../../../../native/canvas/FileLibrary.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { makeRequestNonce } from "../../../../RequestNonce.ts"
import { ChangeBoardLibrary, GetBoardLibrary, ReloadBoardLibrary } from "../../queries/BoardLibrary.ts"
import { BoardRoute } from "../../routes.ts"

// The team's boards on a phone: the browser's library, each board drawn from its shapes, in folders,
// with a trash. A board opens over the list, so Back comes home; a folder or the trash takes the
// list's place.

const BoardListMessage = UiSchema.TaggedEnum({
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
type BoardListMessage = typeof BoardListMessage.Type

const styles = themed((t) => ({
	// the bar's color, so the bar, the large title and the boards read as one surface
	scroll: { flex: 1, backgroundColor: t.color.panel },
	body: { paddingTop: t.space.sm, paddingBottom: t.space.xxl },
	titled: { paddingTop: 0 },
	note: { ...t.type.meta, color: t.color.danger, paddingHorizontal: t.space.md, paddingBottom: t.space.sm },
}) as const)

const change = (c: LibraryChange, at: string, done: BoardListMessage) =>
	ChangeBoardLibrary.make({ change: c, at }).pipe(Command.match({ onSuccess: () => done, onFailure: () => BoardListMessage.Failed({ note: "That didn’t save. Try again." }) }))
const open = (id: string) => Router.push(BoardRoute, BoardRoute.Board({ params: { id }, search: {} })).pipe(Command.asNoop)

export const BoardList = Native.component({
	name: "BoardList",
	props: Schema.Struct({ folder: Schema.NullOr(Schema.String), now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ copying: Schema.NullOr(Schema.String), creating: Schema.Boolean, note: Schema.NullOr(Schema.String), nonce: Schema.String, made: Schema.Number }),
	message: BoardListMessage,
	reads: { theme: themeSource },
	queries: { library: { query: GetBoardLibrary, args: () => ({}) } },
}).make({
	init: () => ({ copying: null, creating: false, note: null, nonce: makeRequestNonce().slice(0, 6), made: 0 }),
	update: {
		Browsed: ($, { place }) => $.run(Router.replace(BoardRoute, BoardRoute.Boards({ search: place === null ? {} : { folder: place } })).pipe(Command.asNoop)),
		Opened: ($, { id }) => $.run(open(id)),
		AskedNewBoard: ($, { folder }) => {
			const id = `board-${$.model.nonce}-${$.model.made}`
			return $.evolve({ note: null, creating: true, made: $.model.made + 1 }).run(change({ _tag: "CreateFile", id, name: "Untitled board", page: id, folder }, $.props.now, BoardListMessage.Made({ board: id })))
		},
		AskedDuplicate: ($, { id }) =>
			$.evolve({ copying: id, note: null, made: $.model.made + 1 }).run(change({ _tag: "DuplicateFile", id, copy: `board-${$.model.nonce}-${$.model.made}` }, $.props.now, BoardListMessage.Copied())),
		AskedFolder: ($, { name }) =>
			$.evolve({ note: null, made: $.model.made + 1 }).run(change({ _tag: "CreateFolder", id: `folder-${$.model.nonce}-${$.model.made}`, name }, $.props.now, BoardListMessage.Settled())),
		Changed: ($, { change: c }) => $.evolve({ note: null }).run(change(c, $.props.now, BoardListMessage.Settled())),
		Made: ($, { board }) => $.evolve({ creating: false }).run(open(board)),
		Copied: ($) => $.evolve({ copying: null }),
		Failed: ($, { note }) => $.evolve({ copying: null, creating: false, note }),
		Settled: ($) => $.model,
		Retried: ($) => $.run(ReloadBoardLibrary.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		return h.scroll.style(s.scroll).contentContainerStyle({ ...s.body, ...(drawsLargeTitle(h, h.props.page) ? s.titled : {}) }).keyboardShouldPersistTaps("handled").prop("keyboardDismissMode", "on-drag").prop("testID", "board-list").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			model.note !== null && h.text.style(s.note).prop("role", "alert").children(model.note),
			QueryView(h, h.queries.library, {
				label: "Loading boards",
				copy: { Unreachable: "Couldn’t load the boards." },
				retry: BoardListMessage.Retried(),
				ready: (lib) =>
					FileLibrary(h, {
						key: "library",
						props: { label: "Boards", newLabel: "New board", searchLabel: "Search boards", allLabel: "All boards", files: lib.files, folders: lib.folders, place: h.props.folder, now: h.props.now, creating: model.creating, copying: model.copying },
						onEmit: {
							RequestedPlace: ({ place }) => BoardListMessage.Browsed({ place }),
							RequestedOpen: ({ id }) => BoardListMessage.Opened({ id }),
							RequestedNewFile: ({ folder }) => BoardListMessage.AskedNewBoard({ folder }),
							RequestedRename: ({ id, name }) => BoardListMessage.Changed({ change: { _tag: "RenameFile", id, name } }),
							RequestedDuplicate: ({ id }) => BoardListMessage.AskedDuplicate({ id }),
							RequestedMove: ({ id, folder }) => BoardListMessage.Changed({ change: { _tag: "MoveFile", id, folder } }),
							RequestedTrash: ({ id }) => BoardListMessage.Changed({ change: { _tag: "TrashFile", id } }),
							RequestedRestore: ({ id }) => BoardListMessage.Changed({ change: { _tag: "RestoreFile", id } }),
							RequestedDelete: ({ id }) => BoardListMessage.Changed({ change: { _tag: "DeleteFile", id } }),
							RequestedNewFolder: ({ name }) => BoardListMessage.AskedFolder({ name }),
							RequestedRenameFolder: ({ id, name }) => BoardListMessage.Changed({ change: { _tag: "RenameFolder", id, name } }),
							RequestedDeleteFolder: ({ id }) => BoardListMessage.Changed({ change: { _tag: "DeleteFolder", id } }),
						},
					}),
			}),
		)
	},
})
