import { Query } from "effect/ui"
import { TreeTag, Workspace } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The page tree, the favorites and the trash count, for the sidebar and the breadcrumbs. */
export class GetWorkspace extends Query.Service<GetWorkspace>()("doc-workspace/GetWorkspace", {
	success: Workspace,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => () => docs.workspace))
}
