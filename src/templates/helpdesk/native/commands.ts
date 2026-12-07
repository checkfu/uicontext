import { Command } from "effect/ui"
import { Schema } from "effect"
import { Value } from "../../../domain/Record.ts"
import { HelpdeskNotFound, HelpdeskRefused, HelpdeskTag, NewPost, Post } from "../domain/Helpdesk.ts"
import { Helpdesk } from "../services/Helpdesk.ts"

// The writes the phone's screens make, over the same `Helpdesk` service as the browser's. Each answers
// with the service's own result; a screen maps it to its message with `Command.match`.

/** One field of one ticket: the ticket page's edits. */
export class EditTicket extends Command.Service<EditTicket>()("helpdesk/native/EditTicket", {
	args: { id: Schema.String, key: Schema.String, value: Value },
	success: Schema.Void,
	error: Schema.Union([HelpdeskRefused, HelpdeskNotFound]),
	mode: "queue",
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ id, key, value }) => desk.update({ id, key, value })))
}

/** A public reply or an internal note, with the status it sets. */
export class PostToTicket extends Command.Service<PostToTicket>()("helpdesk/native/PostToTicket", {
	args: { post: NewPost },
	success: Post,
	error: Schema.Union([HelpdeskRefused, HelpdeskNotFound]),
	mode: "queue",
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ post }) => desk.post(post)))
}
