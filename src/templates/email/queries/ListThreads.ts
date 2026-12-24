import { Query } from "effect/ui"
import { Schema } from "effect"
import { MailTag, ThreadSummary } from "../domain/Mail.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Mail } from "../services/Mail.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every conversation as a row. Mailboxes, the split inbox and search filter it on the client. */
export class ListThreads extends Query.Service<ListThreads>()("email/ListThreads", {
	success: Schema.Array(ThreadSummary),
	error: Unreachable,
	staleTime: "30 seconds",
	// kept between visits once main.ts has `savedData`
	persist: true,
	tags: [Reads, MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => () => mail.threads))
}
