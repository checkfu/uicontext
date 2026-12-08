import { Command, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { Value } from "../../../domain/Record.ts"
import { agentName, HelpdeskNotFound, HelpdeskRefused, HelpdeskTag, me, NewPost, Post, Status } from "../domain/Helpdesk.ts"
import { count } from "./format.ts"
import { Helpdesk } from "../services/Helpdesk.ts"

// The writes more than one screen makes: change a field, solve a batch, and take a batch back. Each
// answers with a message every page that runs it includes, by spreading `writeMessages` into its own.
// PostToTicket, which the phone makes too, answers with the service's result instead.

export const writeMessages = {
	SucceededWrite: { request: Schema.String },
	FailedWrite: { request: Schema.String, reason: Schema.String },
	/** a batch settled: what it did, and why any ticket was left as it was */
	SettledBatch: {
		action: Schema.Literals(["solve", "assign", "tag"]),
		done: Schema.Array(Schema.Struct({ id: Schema.String, status: Status, assignee: Schema.NullOr(Schema.String) })),
		refused: Schema.Array(Schema.Struct({ id: Schema.String, reason: Schema.String })),
		/** the assignee or tags the batch set, for the toast */
		value: Schema.String,
	},
} as const
export const WriteResult = UiSchema.TaggedEnum(writeMessages)

const reasonOf = (error: { readonly _tag: string; readonly reason?: string; readonly id?: string }) =>
	error._tag === "HelpdeskRefused" && error.reason !== undefined ? error.reason : "This ticket no longer exists."

/** One field of one ticket. */
export class UpdateTicket extends Command.Service<UpdateTicket>()("helpdesk/UpdateTicket", {
	args: { request: Schema.String, id: Schema.String, key: Schema.String, value: Value },
	success: WriteResult,
	mode: "queue",
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ request, id, key, value }) =>
		desk.update({ id, key, value }).pipe(Effect.match({
			onSuccess: () => WriteResult.SucceededWrite({ request }),
			onFailure: (error) => WriteResult.FailedWrite({ request, reason: reasonOf(error) }),
		}))))
}

/**
 * The same change on many tickets: solve them, give them to someone, or add tags. Each ticket's
 * status and owner from before come back with the answer, so the toast can offer Undo.
 */
export class ChangeTickets extends Command.Service<ChangeTickets>()("helpdesk/ChangeTickets", {
	args: {
		change: Schema.Union([
			Schema.TaggedStruct("Solve", {}),
			Schema.TaggedStruct("Assign", { assignee: Schema.NullOr(Schema.String) }),
			Schema.TaggedStruct("Tag", { tags: Schema.Array(Schema.String) }),
		]),
		tickets: Schema.Array(Schema.Struct({ id: Schema.String, status: Status, assignee: Schema.NullOr(Schema.String), tags: Schema.Array(Schema.String) })),
	},
	success: WriteResult,
	mode: "queue",
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ change, tickets }) => Effect.gen(function* () {
		const done: Array<{ id: string; status: Status; assignee: string | null }> = []
		const refused: Array<{ id: string; reason: string }> = []
		for (const ticket of tickets) {
			const edit = change._tag === "Solve" ? { key: "status", value: "solved" }
				: change._tag === "Assign" ? { key: "assignee", value: change.assignee }
				: { key: "tags", value: [...new Set([...ticket.tags, ...change.tags])] }
			const result = yield* Effect.result(desk.update({ id: ticket.id, ...edit }))
			if (result._tag === "Success") done.push({ id: ticket.id, status: ticket.status, assignee: ticket.assignee })
			else refused.push({ id: ticket.id, reason: reasonOf(result.failure) })
		}
		return WriteResult.SettledBatch({
			action: change._tag === "Solve" ? "solve" : change._tag === "Assign" ? "assign" : "tag",
			done, refused,
			value: change._tag === "Assign" ? change.assignee ?? "" : change._tag === "Tag" ? change.tags.join(", ") : "",
		})
	})))
}

/** Undo: each ticket goes back to the status and owner it had. */
export class RestoreTickets extends Command.Service<RestoreTickets>()("helpdesk/RestoreTickets", {
	args: { tickets: Schema.Array(Schema.Struct({ id: Schema.String, status: Status, assignee: Schema.NullOr(Schema.String) })) },
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ tickets }) =>
		Effect.forEach(tickets, ({ id, ...before }) => Effect.ignore(desk.restore(id, before)), { discard: true })))
}

/** Undo for a merge: the conversation goes back, and the ticket reopens as it was. */
export class UnmergeTicket extends Command.Service<UnmergeTicket>()("helpdesk/UnmergeTicket", {
	args: { from: Schema.String },
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ from }) => Effect.ignore(desk.unmerge(from))))
}

/** Merges `from` into `into`: its messages move over and it closes. */
export class MergeTickets extends Command.Service<MergeTickets>()("helpdesk/MergeTickets", {
	args: { from: Schema.String, into: Schema.String },
	success: Schema.Void,
	error: Schema.Union([HelpdeskRefused, HelpdeskNotFound]),
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ from, into }) => desk.merge(from, into)))
}

/** The sentence a refused merge shows. */
export const mergeRefusal = (error: HelpdeskRefused | HelpdeskNotFound) => (error._tag === "HelpdeskRefused" ? error.reason : `#${error.id} no longer exists.`)

/** The toast id that carries a merge's Undo: "unmerge:3:4816". */
export const unmergeId = (seq: number, from: string) => `unmerge:${seq}:${from}`
export const unmergeOf = (toast: string) => {
	const [kind, , from] = toast.split(":")
	return kind === "unmerge" && from !== undefined && from !== "" ? from : undefined
}

/**
 * The toast id that carries a batch's Undo: "undo:4820=new~,4819=open~ana". The root's Toaster reads
 * it back with `undoOf`, so Undo still works after the page that solved them is gone.
 */
export const undoId = (seq: number, done: ReadonlyArray<{ readonly id: string; readonly status: Status; readonly assignee: string | null }>) =>
	`undo:${seq}:${done.map((d) => `${d.id}=${d.status}~${d.assignee ?? ""}`).join(",")}`

/** What a settled batch says: a success toast carrying its Undo, and one for the tickets it left, if any. */
export const batchToasts = (
	settled: { readonly action: "solve" | "assign" | "tag"; readonly done: ReadonlyArray<{ readonly id: string; readonly status: Status; readonly assignee: string | null }>; readonly refused: ReadonlyArray<{ readonly reason: string }>; readonly value: string },
	seq: number,
	locale: string,
) => {
	const { action, done, refused, value } = settled
	const one = done.length === 1 ? `#${done[0]!.id}` : count(done.length, "ticket", "tickets", locale)
	const title = action === "solve" ? `Solved ${one}` : action === "assign" ? `Assigned ${one} to ${value === me.id ? "you" : agentName(value)}` : `Tagged ${one} ${value}`
	return {
		done: done.length === 0 ? undefined : { id: action === "tag" ? `tagged:${seq}` : undoId(seq, done), title, variant: "success" as const },
		refused: refused.length === 0 ? undefined : { id: `refused-batch:${seq}`, title: `${count(refused.length, "ticket", "tickets", locale)} unchanged`, description: refused[0]?.reason ?? "", variant: "danger" as const },
	}
}

export const undoOf = (toast: string) => {
	const [kind, , list] = toast.split(":")
	if (kind !== "undo" || list === undefined || list === "") return undefined
	const tickets = list.split(",").map((entry) => {
		const [id, rest] = entry.split("=")
		const [status, assignee] = (rest ?? "").split("~")
		return Schema.is(Status)(status) && id !== undefined ? { id, status, assignee: assignee === undefined || assignee === "" ? null : assignee } : undefined
	})
	return tickets.every((t) => t !== undefined) ? tickets : undefined
}

/** A public reply or an internal note, with the status it sets. */
export class PostToTicket extends Command.Service<PostToTicket>()("helpdesk/PostToTicket", {
	args: { post: NewPost },
	success: Post,
	error: Schema.Union([HelpdeskRefused, HelpdeskNotFound]),
	mode: "queue",
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ post }) => desk.post(post)))
}
