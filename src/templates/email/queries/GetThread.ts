import { Query } from "effect/ui"
import { Schema } from "effect"
import { MailNotFound, MailTag, Thread } from "../domain/Mail.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Mail } from "../services/Mail.ts"
import { Reads } from "../../shared/Reload.ts"

/** One conversation with every message. */
export class GetThread extends Query.Service<GetThread>()("email/GetThread", {
	args: { id: Schema.String },
	success: Thread,
	error: Schema.Union([MailNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ id }) => mail.thread(id)))
}
