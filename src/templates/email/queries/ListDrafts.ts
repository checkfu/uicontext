import { Query } from "effect/ui"
import { Schema } from "effect"
import { Draft, MailTag } from "../domain/Mail.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Mail } from "../services/Mail.ts"
import { Reads } from "../../shared/Reload.ts"

/** Unsent drafts, newest first. */
export class ListDrafts extends Query.Service<ListDrafts>()("email/ListDrafts", {
	success: Schema.Array(Draft),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => () => mail.drafts))
}
