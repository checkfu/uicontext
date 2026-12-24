import { Query } from "effect/ui"
import { Schema } from "effect"
import { TrashEntry, TrashTag } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The pages in the trash, newest first. */
export class ListTrash extends Query.Service<ListTrash>()("doc-workspace/ListTrash", {
	success: Schema.Array(TrashEntry),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, TrashTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => () => docs.trash))
}
