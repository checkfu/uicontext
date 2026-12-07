import { Command } from "effect/ui"
import { Schema } from "effect"
import { BoardNotFound, BoardsTag, BoardThread } from "../domain/Board.ts"
import { Boards } from "../services/Boards.ts"

// The one write the phone makes: a board's comment threads, over the same `Boards` service as the
// browser's. The phone views a board; drawing stays in the browser.

/** A board's threads, after a comment is added. */
export class SaveThreads extends Command.Service<SaveThreads>()("whiteboard/native/SaveThreads", {
	args: { id: Schema.String, threads: Schema.Array(BoardThread) },
	success: Schema.Void,
	error: BoardNotFound,
	mode: "queue",
	invalidates: () => [BoardsTag],
}) {
	static readonly layer = this.toLayer(Boards.useSync((boards) => ({ id, threads }) => boards.saveThreads(id, threads)))
}
