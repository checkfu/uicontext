import { Query } from "effect/ui"
import { Schema } from "effect"
import { RecordSend, RunsTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Records sent through workflows, newest first. */
export class ListSends extends Query.Service<ListSends>()("automation-builder/ListSends", {
	success: Schema.Array(RecordSend),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.sends))
}
