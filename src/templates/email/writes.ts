import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { ChangeReceipt, Draft, InviteResponse, Label, MailNotFound, MailRefused, MailTag, Outgoing, Settings, ThreadChange } from "./domain/Mail.ts"
import { Mail } from "./services/Mail.ts"

// The writes both hosts make, over the `Mail` service. One that answers does so with the service's
// own result; a page or a screen maps it to its message with `Command.map` or `Command.match`.

/** Marks the conversation read as it opens. */
export class MarkRead extends Command.Service<MarkRead>()("email/MarkRead", {
	args: { id: Schema.String },
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ id }) => mail.markRead(id)))
}

/** Changes conversations; the receipt is what Undo takes back. */
export class ChangeThreads extends Command.Service<ChangeThreads>()("email/ChangeThreads", {
	args: { ids: Schema.Array(Schema.String), change: ThreadChange },
	success: ChangeReceipt,
	error: MailRefused,
	mode: "queue",
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ ids, change }) => mail.change(ids, change)))
}

/** Queues the message: it goes after the undo window, or at its scheduled time. */
export class SendDraft extends Command.Service<SendDraft>()("email/SendDraft", {
	args: { draft: Draft, at: Schema.NullOr(Schema.String) },
	success: Outgoing,
	error: MailRefused,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ draft, at }) => mail.send(draft, at)))
}

/** Saves the draft as it stands; answers it as saved. */
export class SaveDraft extends Command.Service<SaveDraft>()("email/SaveDraft", {
	args: { draft: Draft },
	success: Draft,
	mode: "queue",
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ draft }) => mail.saveDraft(draft)))
}

/** Saves signatures, filters and the vacation reply together. */
export class SaveSettings extends Command.Service<SaveSettings>()("email/SaveSettings", {
	args: { settings: Settings },
	success: Settings,
	error: MailRefused,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ settings }) => mail.saveSettings(settings)))
}

/** Takes the last change back: the receipt a change or a block answered with. */
export class UndoLast extends Command.Service<UndoLast>()("email/UndoLast", {
	args: { receipt: Schema.String },
	error: MailRefused,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ receipt }) => mail.undo(receipt)))
}

/** Sends a sender's mail to spam from now on; the receipt undoes it. */
export class BlockSender extends Command.Service<BlockSender>()("email/BlockSender", {
	args: { email: Schema.String },
	success: ChangeReceipt,
	error: MailRefused,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ email }) => mail.block(email)))
}

/** Makes a label; answers it with its color. */
export class CreateLabel extends Command.Service<CreateLabel>()("email/CreateLabel", {
	args: { name: Schema.String },
	success: Label,
	error: MailRefused,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ name }) => mail.createLabel(name)))
}

/** Stops a scheduled message; answers it as a draft again. */
export class CancelScheduled extends Command.Service<CancelScheduled>()("email/CancelScheduled", {
	args: { id: Schema.String },
	success: Draft,
	error: MailRefused,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ id }) => mail.cancelSend(id)))
}

/** Answers an invitation. */
export class RespondInvite extends Command.Service<RespondInvite>()("email/RespondInvite", {
	args: { message: Schema.String, response: InviteResponse },
	error: MailNotFound,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ message, response }) => mail.respond(message, response)))
}

/** Leaves a mailing list. */
export class Unsubscribe extends Command.Service<Unsubscribe>()("email/Unsubscribe", {
	args: { thread: Schema.String },
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ thread }) => Effect.ignore(mail.unsubscribe(thread))))
}
