import { Context, Effect, Layer, Ref } from "effect"
import { type Shape, settle } from "../../../canvas/Scene.ts"
import { read, roundTrip, sampleFixture, type Unreachable } from "../../shared/sample.ts"
import type { LibraryItem } from "../components/library.ts"
import { copyName, type LibraryChange } from "../../../canvas/FileLibrary.core.ts"
import { type Board, type BoardLibrary, boardFile, BoardNotFound, type BoardSummary, type BoardThread, type LinkAccess } from "../domain/Board.ts"
import { seedBoardFolders, seedBoards } from "./seed.ts"
import { worstBoardFolders, worstBoards } from "./worst.ts"

// Every read and write the whiteboard makes: the list of boards, loading one, saving its shapes as
// people draw, its comment threads, its look, who the link lets in, and the team's Library. Implement
// `Boards` against your sync engine and point `BoardsLive` at it.

export class Boards extends Context.Service<Boards, {
	readonly list: Effect.Effect<ReadonlyArray<BoardSummary>, Unreachable>
	readonly board: (id: string) => Effect.Effect<Board, BoardNotFound | Unreachable>
	readonly create: (id: string, name: string) => Effect.Effect<Board, BoardNotFound>
	readonly rename: (id: string, name: string) => Effect.Effect<void, BoardNotFound>
	readonly saveShapes: (id: string, shapes: ReadonlyArray<Shape>) => Effect.Effect<void, BoardNotFound>
	readonly saveThreads: (id: string, threads: ReadonlyArray<BoardThread>) => Effect.Effect<void, BoardNotFound>
	readonly saveLook: (id: string, look: { readonly sketch: boolean; readonly access: LinkAccess }) => Effect.Effect<void, BoardNotFound>
	readonly saveLibrary: (id: string, library: ReadonlyArray<LibraryItem>) => Effect.Effect<void, BoardNotFound>
	/** stores a picture dropped, pasted or picked, read from its local `preview`, and answers with its address */
	readonly storeImage: (preview: string, name: string) => Effect.Effect<string, Unreachable>
	/** the team's boards and folders, the trash included */
	readonly library: Effect.Effect<BoardLibrary, Unreachable>
	/** a change the home asks for: a new board, a rename, a copy, a move, the trash, a folder */
	readonly changeLibrary: (change: LibraryChange, at: string) => Effect.Effect<void, BoardNotFound>
}>()("whiteboard/Boards") {
	/** The sample boards in memory, with a short delay on every call; `?fixture=edge` in development adds boards of every hard case. */
	static readonly sample = Layer.effect(Boards, Effect.gen(function* () {
		const worst = sampleFixture() === "worst"
		const boards = yield* Ref.make<ReadonlyArray<Board>>((worst ? [...worstBoards, ...seedBoards] : seedBoards).map((b) => ({ ...b, shapes: settle(b.shapes) })))
		const get = (id: string) => Effect.flatMap(Ref.get(boards), (all) => {
			const found = all.find((b) => b.id === id)
			return found === undefined ? Effect.fail(new BoardNotFound({ id })) : Effect.succeed(found)
		})
		const update = (id: string, f: (board: Board) => Board) => Effect.flatMap(get(id), () => Ref.update(boards, (all) => all.map((b) => (b.id === id ? f(b) : b))))
		const folders = yield* Ref.make(worst ? [...worstBoardFolders, ...seedBoardFolders] : seedBoardFolders)
		const blank = (id: string, name: string, folder: string | null, at: string) => Effect.map(Ref.get(boards), (all): Board => {
			const first = all[0]!
			return { ...first, id, name, shapes: [], threads: [], folder, trashed: false, edited: at, owner: first.me.id }
		})
		const change = (c: LibraryChange, at: string): Effect.Effect<void, BoardNotFound> => {
			switch (c._tag) {
				case "CreateFile":
					return Effect.flatMap(blank(c.id, c.name, c.folder, at), (board) => Ref.update(boards, (all) => [...all, board]))
				case "RenameFile":
					return update(c.id, (b) => ({ ...b, name: c.name, edited: at }))
				case "DuplicateFile":
					return Effect.flatMap(get(c.id), (from) => Ref.update(boards, (all) => [...all, { ...from, id: c.copy, name: copyName(from.name, all.map((b) => b.name)), threads: [], edited: at, owner: from.me.id, trashed: false }]))
				case "MoveFile":
					return update(c.id, (b) => ({ ...b, folder: c.folder }))
				case "TrashFile":
					return update(c.id, (b) => ({ ...b, trashed: true }))
				case "RestoreFile":
					return update(c.id, (b) => ({ ...b, trashed: false }))
				case "DeleteFile":
					return Effect.andThen(get(c.id), Ref.update(boards, (all) => all.filter((b) => b.id !== c.id)))
				case "CreateFolder":
					return Ref.update(folders, (all) => [...all, { id: c.id, name: c.name }])
				case "RenameFolder":
					return Ref.update(folders, (all) => all.map((f) => (f.id === c.id ? { ...f, name: c.name } : f)))
				case "DeleteFolder":
					// its boards go to the top
					return Effect.andThen(Ref.update(folders, (all) => all.filter((f) => f.id !== c.id)), Ref.update(boards, (all) => all.map((b) => (b.folder === c.id ? { ...b, folder: null } : b))))
				case "JoinFile":
					return Effect.void
			}
		}
		return {
			library: read(Effect.gen(function* () {
				return { files: (yield* Ref.get(boards)).map(boardFile), folders: yield* Ref.get(folders) }
			})),
			changeLibrary: (c, at) => roundTrip(change(c, at)),
			// the switcher and the drawer list the boards not in the trash
			list: read(Effect.map(Ref.get(boards), (all) => all.filter((b) => b.trashed !== true).map((b) => ({ id: b.id, name: b.name, team: b.team, shapes: b.shapes.length })))),
			board: (id) => read(get(id)),
			create: (id, name) => roundTrip(Effect.gen(function* () {
				const first = (yield* Ref.get(boards))[0]!
				const board: Board = { ...first, id, name, shapes: [], threads: [], library: first.library }
				yield* Ref.update(boards, (all) => [...all.filter((b) => b.id !== id), board])
				return board
			})),
			rename: (id, name) => roundTrip(update(id, (b) => ({ ...b, name }))),
			saveShapes: (id, shapes) => roundTrip(update(id, (b) => ({ ...b, shapes }))),
			saveThreads: (id, threads) => roundTrip(update(id, (b) => ({ ...b, threads }))),
			saveLook: (id, look) => roundTrip(update(id, (b) => ({ ...b, ...look }))),
			saveLibrary: (id, library) => roundTrip(update(id, (b) => ({ ...b, library }))),
			// the sample keeps each picture where it is, in the page's memory, for as long as the page is open
			storeImage: (preview) => roundTrip(Effect.succeed(preview)),
		}
	}))
}

export const BoardsLive = Boards.sample
