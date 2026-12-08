import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Address, type Draft, isMe, replySubject, type Settings } from "../domain/Mail.ts"
import { fullTime } from "./format.ts"

// Replies and forwards start from the message they answer: who it goes to, the subject with one
// "Re:", and the earlier text quoted below, folded away until wanted.

export const ReplyMode = Schema.Literals(["reply", "replyAll", "forward"])
export type ReplyMode = typeof ReplyMode.Type

/** The message a reply answers: enough to address it and quote it. */
export const ReplySource = Schema.Struct({
	thread: Schema.String,
	subject: Schema.String,
	from: Address,
	to: Schema.Array(Address),
	cc: Schema.Array(Address),
	at: Schema.String,
	body: Schema.String,
})
export type ReplySource = typeof ReplySource.Type

const unique = (list: ReadonlyArray<Address>) => {
	const seen = new Set<string>()
	return list.filter((a) => !isMe(a) && !seen.has(a.email.toLowerCase()) && (seen.add(a.email.toLowerCase()), true))
}

/** A new, empty message. */
/** The signature new messages start with, once settings have loaded. */
export const defaultSignature = (settings: AsyncResult.AsyncResult<Settings, unknown>): string | null =>
	AsyncResult.isSuccess(settings) ? settings.value.defaultSignature : null

export const newDraft = (id: string, now: string, signature: string | null): Draft =>
	({ id, thread: null, to: [], cc: [], bcc: [], subject: "", body: [], quoted: null, attachments: [], signature, updatedAt: now })

/** A reply, reply to all, or forward of `source`. */
export const replyDraft = (mode: ReplyMode, source: ReplySource, id: string, now: string, signature: string | null): Draft => {
	const name = source.from.name || source.from.email
	if (mode === "forward") {
		const header = ["---------- Forwarded message ---------", `From: ${name} <${source.from.email}>`, `Date: ${fullTime(source.at, now)}`, `Subject: ${source.subject}`,
			`To: ${source.to.map((a) => a.name || a.email).join(", ")}`, ""].join("\n")
		return { ...newDraft(id, now, signature), thread: source.thread, subject: replySubject(source.subject, true), quoted: `${header}\n${source.body}` }
	}
	// a reply to your own message goes to the people you wrote to
	const mine = isMe(source.from)
	const to = mine ? unique(source.to) : unique([source.from, ...(mode === "replyAll" ? source.to : [])])
	const cc = mode === "replyAll" ? unique(source.cc).filter((a) => !to.some((t) => t.email === a.email)) : []
	return {
		...newDraft(id, now, signature),
		thread: source.thread, to, cc,
		subject: replySubject(source.subject),
		quoted: `On ${fullTime(source.at, now)}, ${name} wrote:\n${source.body}`,
	}
}
