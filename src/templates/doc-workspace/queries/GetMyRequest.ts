import { Query } from "effect/ui"
import { Schema } from "effect"
import { MyRequest, PagesTag } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Where the person's own request for a page they can't open stands. */
export class GetMyRequest extends Query.Service<GetMyRequest>()("doc-workspace/GetMyRequest", {
	args: { page: Schema.String },
	success: MyRequest,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page }) => docs.myRequest(page)))
}
