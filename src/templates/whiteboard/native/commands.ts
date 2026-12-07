import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { Shape } from "../../../canvas/Scene.ts"
import { BoardNotFound, BoardsTag, BoardThread } from "../domain/Board.ts"
import { Boards } from "../services/Boards.ts"

// The phone's writes, over the same `Boards` service as the browser's: a board's shapes as they're
// drawn, and its comment threads.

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

/** A board's shapes, once a burst of edits settles; a newer save replaces one still waiting. */
export class SaveShapes extends Command.Service<SaveShapes>()("whiteboard/native/SaveShapes", {
	args: { id: Schema.String, shapes: Schema.Array(Shape) },
	success: Schema.Void,
	error: BoardNotFound,
	mode: "switch",
}) {
	static readonly layer = this.toLayer(Boards.useSync((boards) => ({ id, shapes }) => Effect.andThen(Effect.sleep("700 millis"), boards.saveShapes(id, shapes))))
}
