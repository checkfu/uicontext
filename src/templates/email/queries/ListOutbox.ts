import { Query } from "effect/ui"
import { Schema } from "effect"
import { MailTag, Outgoing } from "../domain/Mail.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Mail } from "../services/Mail.ts"
import { Reads } from "../../shared/Reload.ts"

/** Messages waiting to go: in their undo window, or scheduled for later. */
export class ListOutbox extends Query.Service<ListOutbox>()("email/ListOutbox", {
	success: Schema.Array(Outgoing),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => () => mail.outbox))
}
