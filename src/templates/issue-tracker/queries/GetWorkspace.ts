import { Query } from "effect/ui"
import { Workspace, WorkspaceTag } from "../domain/Workspace.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The cycles and projects, for the fields' choices and the cycle and project pages. */
export class GetWorkspace extends Query.Service<GetWorkspace>()("issue-tracker/GetWorkspace", {
	success: Workspace,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.workspace))
}
