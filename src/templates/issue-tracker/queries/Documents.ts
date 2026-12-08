import { Query } from "effect/ui"
import { Schema } from "effect"
import { DocumentDetail, DocumentNotFound, DocumentsTag, DocumentSummary } from "../domain/Documents.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"

/** Every document's row, for the lists on a project, an issue and a team. */
export class ListDocuments extends Query.Service<ListDocuments>()("issue-tracker/ListDocuments", {
	success: Schema.Array(DocumentSummary),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [DocumentsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.documents))
}

/** One document with its content and discussion. */
export class GetDocument extends Query.Service<GetDocument>()("issue-tracker/GetDocument", {
	args: { id: Schema.String },
	success: DocumentDetail,
	error: Schema.Union([DocumentNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [DocumentsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id }) => issues.document(id)))
}
