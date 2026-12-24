import { Query } from "effect/ui"
import { Schema } from "effect"
import { Connection } from "../domain/Apps.ts"
import { ConnectionsTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Your connected accounts and the ones others shared with the workspace, with whether each sign-in still works. */
export class ListConnections extends Query.Service<ListConnections>()("automation-builder/ListConnections", {
	success: Schema.Array(Connection),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, ConnectionsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.connections))
}
