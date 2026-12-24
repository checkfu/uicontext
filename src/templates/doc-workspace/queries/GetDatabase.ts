import { Query } from "effect/ui"
import { Schema } from "effect"
import { DatabaseDetail, PageNotFound, PagesTag } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** One database with the page it sits in, for its own screen. */
export class GetDatabase extends Query.Service<GetDatabase>()("doc-workspace/GetDatabase", {
	args: { id: Schema.String },
	success: DatabaseDetail,
	error: Schema.Union([PageNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ id }) => docs.database(id)))
}
