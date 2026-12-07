import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { ChangeReceipt, Draft, MailRefused, MailTag, Outgoing, Settings, ThreadChange } from "../domain/Mail.ts"
import { Mail } from "../services/Mail.ts"

// The writes the phone's screens make, over the same `Mail` service as the browser's. Each answers
// with the service's own result; a screen maps it to its message with `Command.match`.

/** Changes conversations; the receipt is what Undo takes back. */
export class ChangeThreads extends Command.Service<ChangeThreads>()("email/native/ChangeThreads", {
	args: { ids: Schema.Array(Schema.String), change: ThreadChange },
	success: ChangeReceipt,
	error: MailRefused,
	mode: "queue",
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ ids, change }) => mail.change(ids, change)))
}

/** Marks a conversation read as it opens. */
export class MarkRead extends Command.Service<MarkRead>()("email/native/MarkRead", {
	args: { id: Schema.String },
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ id }) => mail.markRead(id)))
}

/** Queues a message: it goes after the undo window. */
export class SendDraft extends Command.Service<SendDraft>()("email/native/SendDraft", {
	args: { draft: Draft },
	success: Outgoing,
	error: MailRefused,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ draft }) => mail.send(draft, null)))
}

/** Keeps what a closed message holds in Drafts. */
export class SaveDraft extends Command.Service<SaveDraft>()("email/native/SaveDraft", {
	args: { draft: Draft },
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ draft }) => Effect.asVoid(mail.saveDraft(draft))))
}

/** Saves signatures, filters and the vacation reply together. */
export class SaveSettings extends Command.Service<SaveSettings>()("email/native/SaveSettings", {
	args: { settings: Settings },
	success: Settings,
	error: MailRefused,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ settings }) => mail.saveSettings(settings)))
}
