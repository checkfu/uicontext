import { Query } from "effect/ui"
import { Schema } from "effect"
import { BoardsTag, BoardSummary } from "../domain/Board.ts"
import { Boards } from "../services/Boards.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every board the team has, for the board switcher. */
export class ListBoards extends Query.Service<ListBoards>()("whiteboard/ListBoards", {
	args: {},
	success: Schema.Array(BoardSummary),
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, BoardsTag],
}) {
	static readonly layer = this.toLayer(Boards.useSync((boards) => () => boards.list))
}
