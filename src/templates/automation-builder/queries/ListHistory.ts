import { Query } from "effect/ui"
import { Schema } from "effect"
import { HistoryEntry, RunsTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every run of every workflow, newest first, each with its workflow's id. */
export class ListHistory extends Query.Service<ListHistory>()("automation-builder/ListHistory", {
	success: Schema.Array(HistoryEntry),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.history))
}
