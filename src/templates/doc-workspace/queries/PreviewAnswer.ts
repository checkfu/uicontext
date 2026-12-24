import { Query } from "effect/ui"
import { Schema } from "effect"
import { AskTurn } from "../domain/Brain.ts"
import { PagesTag } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Reads } from "../../shared/Reload.ts"

/** A short answer to a question typed into search, shown above the results. */
export class PreviewAnswer extends Query.Service<PreviewAnswer>()("doc-workspace/PreviewAnswer", {
	args: { question: Schema.String },
	success: AskTurn,
	staleTime: "1 minute",
	tags: [Reads, PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ question }) => docs.preview(question)))
}
