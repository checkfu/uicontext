import { Query } from "effect/ui"
import { Schema } from "effect"
import { Folder, FoldersTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The folders workflows are filed in, in the order they were made. */
export class ListFolders extends Query.Service<ListFolders>()("automation-builder/ListFolders", {
	success: Schema.Array(Folder),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, FoldersTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.folders))
}
