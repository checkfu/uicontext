import { Query } from "effect/ui"
import { Schema } from "effect"
import { Board, BoardNotFound, BoardsTag } from "../domain/Board.ts"
import { Boards } from "../services/Boards.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** One board with its shapes, threads and members. */
export class GetBoard extends Query.Service<GetBoard>()("whiteboard/GetBoard", {
	args: { id: Schema.String },
	success: Board,
	error: Schema.Union([BoardNotFound, Unreachable]),
	staleTime: "5 minutes",
	tags: [Reads, BoardsTag],
}) {
	static readonly layer = this.toLayer(Boards.useSync((boards) => ({ id }) => boards.board(id)))
}
