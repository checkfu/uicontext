import { Query } from "effect/ui"
import { Schema } from "effect"
import { MyRequest, PagesTag } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"

/** Where the person's own request for a page they can't open stands. */
export class GetMyRequest extends Query.Service<GetMyRequest>()("doc-workspace/GetMyRequest", {
	args: { page: Schema.String },
	success: MyRequest,
	staleTime: "30 seconds",
	tags: [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page }) => docs.myRequest(page)))
}
