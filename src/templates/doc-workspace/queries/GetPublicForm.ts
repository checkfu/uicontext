import { Query } from "effect/ui"
import { Schema } from "effect"
import { PageNotFound, PagesTag, PublicForm } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** A database's form as anyone with its link fills it. */
export class GetPublicForm extends Query.Service<GetPublicForm>()("doc-workspace/GetPublicForm", {
	args: { collection: Schema.String, view: Schema.NullOr(Schema.String) },
	success: PublicForm,
	error: Schema.Union([PageNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ collection, view }) => docs.publicForm(collection, view)))
}
