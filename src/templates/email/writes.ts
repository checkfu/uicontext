import { Command } from "effect/ui"
import { Schema } from "effect"
import { MailTag } from "./domain/Mail.ts"
import { Mail } from "./services/Mail.ts"

// Writes the browser's pages and the phone's screens both make, so both hosts run the same one.

/** Marks the conversation read as it opens. */
export class MarkRead extends Command.Service<MarkRead>()("email/MarkRead", {
	args: { id: Schema.String },
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ id }) => mail.markRead(id)))
}
