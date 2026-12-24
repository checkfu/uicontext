import { Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { TrackerIssue } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { Unreachable } from "../../shared/sample.ts"
import { SettingsTag } from "./GetSettings.ts"
import { Reads } from "../../shared/Reload.ts"

/** The open issues a pull request can close; null while the issue tracker isn't connected. */
export class ListIssues extends Query.Service<ListIssues>()("agent-studio/ListIssues", {
	success: Schema.NullOr(Schema.Array(TrackerIssue)),
	error: Unreachable,
	staleTime: "1 minute",
	// connecting or disconnecting the tracker changes the settings
	tags: [Reads, SettingsTag],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => () => ws.listIssues === undefined ? Effect.succeed(null) : ws.listIssues()))
}
