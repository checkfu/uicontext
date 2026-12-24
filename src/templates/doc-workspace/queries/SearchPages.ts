import { Query } from "effect/ui"
import { Schema } from "effect"
import { SearchFilters, SearchHit } from "../domain/Brain.ts"
import { PagesTag, TreeTag } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Reads } from "../../shared/Reload.ts"

/** The pages that match a query under filters, best first, for the search modal. */
export class SearchPages extends Query.Service<SearchPages>()("doc-workspace/SearchPages", {
	args: { query: Schema.String, filters: SearchFilters },
	success: Schema.Array(SearchHit),
	staleTime: "30 seconds",
	tags: [Reads, PagesTag, TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ query, filters }) => docs.search(query, filters)))
}
