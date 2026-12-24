import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { LibraryChange } from "../../../canvas/FileLibrary.core.ts"
import { BoardLibrary, BoardNotFound, BoardsTag } from "../domain/Board.ts"
import { Boards } from "../services/Boards.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The team's boards and folders, for the home. Asked again on the way back, so each card shows the board as last drawn. */
export class GetBoardLibrary extends Query.Service<GetBoardLibrary>()("whiteboard/GetBoardLibrary", {
	args: {},
	success: BoardLibrary,
	error: Unreachable,
	staleTime: 0,
	tags: [Reads, BoardsTag],
}) {
	static readonly layer = this.toLayer(Boards.useSync((boards) => () => boards.library))
}

/** Makes, renames, copies, moves, trashes, restores or deletes a board, or makes, renames or deletes a folder. */
export class ChangeBoardLibrary extends Command.Service<ChangeBoardLibrary>()("whiteboard/ChangeBoardLibrary", {
	args: { change: LibraryChange, at: Schema.String },
	success: Schema.Void,
	error: Schema.Union([BoardNotFound, Unreachable]),
	invalidates: () => [BoardsTag],
}) {
	static readonly layer = this.toLayer(Boards.useSync((boards) => ({ change, at }) => boards.changeLibrary(change, at)))
}

/** Asks for the boards again: Try again after a failed load. */
export const ReloadBoardLibrary = Command.make("whiteboard/ReloadBoardLibrary", {}, () => Effect.as(GetBoardLibrary.invalidate(), Component.noop))
