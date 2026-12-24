import { Query } from "effect/ui"
import { Schema } from "effect"
import { PageNotFound, PagesTag, PublicPage } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** A published page, or one under it, as anyone with the link reads it. Short-lived: a page taken off the web closes soon. */
export class GetPublicPage extends Query.Service<GetPublicPage>()("doc-workspace/GetPublicPage", {
	args: { link: Schema.String, page: Schema.NullOr(Schema.String) },
	success: PublicPage,
	error: Schema.Union([PageNotFound, Unreachable]),
	staleTime: "10 seconds",
	tags: [Reads, PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ link, page }) => docs.publicPage(link, page)))
}
