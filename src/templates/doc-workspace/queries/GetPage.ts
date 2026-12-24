import { Query } from "effect/ui"
import { Schema } from "effect"
import { PageDetail, PageNotFound, PagesTag } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** One page with its databases, comments and sharing, for the page screen. */
export class GetPage extends Query.Service<GetPage>()("doc-workspace/GetPage", {
	args: { id: Schema.String },
	success: PageDetail,
	error: Schema.Union([PageNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ id }) => docs.page(id)))
}
