import { Query } from "effect/ui"
import { Schema } from "effect"
import { PageAnalytics, PageNotFound, PagesTag } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Who read a page and how often, over the last 28 days. */
export class GetAnalytics extends Query.Service<GetAnalytics>()("doc-workspace/GetAnalytics", {
	args: { id: Schema.String },
	success: PageAnalytics,
	error: Schema.Union([PageNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ id }) => docs.analytics(id)))
}
