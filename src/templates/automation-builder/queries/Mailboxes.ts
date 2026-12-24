import { Command, Query } from "effect/ui"
import { Schema } from "effect"
import { Mailbox, MailboxRefused, MailboxTag, ParserTemplateSchema } from "../domain/Mailboxes.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The email parser's mailboxes, with their templates and emails. */
export class ListMailboxes extends Query.Service<ListMailboxes>()("automation-builder/ListMailboxes", {
	success: Schema.Array(Mailbox),
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, MailboxTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.mailboxes))
}

/** A new mailbox; its id. */
export class CreateMailbox extends Command.Service<CreateMailbox>()("automation-builder/CreateMailbox", {
	args: { name: Schema.String },
	success: Schema.String,
	error: MailboxRefused,
	invalidates: () => [MailboxTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ name }) => workflows.createMailbox(name)))
}

export class DeleteMailbox extends Command.Service<DeleteMailbox>()("automation-builder/DeleteMailbox", {
	args: { id: Schema.String },
	error: MailboxRefused,
	invalidates: () => [MailboxTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id }) => workflows.deleteMailbox(id)))
}

export class SaveTemplates extends Command.Service<SaveTemplates>()("automation-builder/SaveTemplates", {
	args: { id: Schema.String, templates: Schema.Array(ParserTemplateSchema) },
	error: MailboxRefused,
	invalidates: () => [MailboxTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, templates }) => workflows.saveTemplates(id, templates)))
}

export class PasteEmail extends Command.Service<PasteEmail>()("automation-builder/PasteEmail", {
	args: { id: Schema.String, from: Schema.String, subject: Schema.String, body: Schema.String },
	error: MailboxRefused,
	invalidates: () => [MailboxTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, ...email }) => workflows.pasteEmail(id, email)))
}

export const mailboxLayers = [ListMailboxes.layer, CreateMailbox.layer, DeleteMailbox.layer, SaveTemplates.layer, PasteEmail.layer] as const
