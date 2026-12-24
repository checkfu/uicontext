import { Query } from "effect/ui"
import { Schema } from "effect"
import { PageNotFound, PagesTag, PageVersion } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** A page's saved versions, newest first, for its history. */
export class GetVersions extends Query.Service<GetVersions>()("doc-workspace/GetVersions", {
	args: { id: Schema.String },
	success: Schema.Array(PageVersion),
	error: Schema.Union([PageNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ id }) => docs.versions(id)))
}
