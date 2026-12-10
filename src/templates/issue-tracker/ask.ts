import { Command, Component, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { ConversationMessage, MessageAction } from "../../Conversation.core.ts"
import { AiInput } from "../../domain/AiInput.ts"
import { Citation } from "../../domain/Citation.ts"
import { accepted, Outcome, pending, refused } from "../../domain/Outcome.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { type AskChat, AskChunk, AskScope, type AskTurn, questionProblem, workspaceScope } from "./domain/Ask.ts"
import { type Credits, featureOn } from "./domain/Credits.ts"
import { me } from "./domain/Issue.ts"
import { AskWorkspace, ChangeChat, ListChats, ReloadChats } from "./queries/Ask.ts"
import { GetCredits } from "./queries/Credits.ts"
import { askRoute, IssueTrackerRoute } from "./routes.ts"

// Ask's behavior, the same in the browser (pages/ask/AskPage.ts) and on a phone (native/screens/Ask.ts):
// the chat on screen, the question being written with its files, the answer arriving (with Stop),
// and the answer to a proposed change. The chats themselves live in the service, so every screen sees the same.

export const AskMessage = UiSchema.TaggedEnum({
	Attached: { inputs: Schema.Array(AiInput) },
	Detached: { id: Schema.String },
	/** the composer's send, under its request id */
	Sent: { text: Schema.String, request: Schema.String },
	/** a piece of the answer to the send under `request` */
	Streamed: { request: Schema.String, chunk: AskChunk },
	Refused: { reason: Schema.String, request: Schema.String },
	/** Stop on the answer arriving */
	PressedStop: {},
	Stopped: { request: Schema.String },
	/** an action on a message in the conversation: a thumb */
	Acted: { message: Schema.String, action: Schema.String, choice: Schema.optional(Schema.String) },
	/** Confirm or Decline on a proposed change, by the approval's id (`chat:turn`) */
	Picked: { approval: Schema.String, choice: Schema.String },
	Settled: { approval: Schema.String },
	RefusedChange: { approval: Schema.String, reason: Schema.String },
	Deleted: { chat: Schema.String },
	/** a chat from the history, or a new one (null): its own address */
	Opened: { chat: Schema.NullOr(Schema.String) },
	/** the phone's chat history, in a sheet */
	ShowedHistory: { open: Schema.Boolean },
	/** an answer's sources in full, by its turn; null closes them */
	ShowedSources: { turn: Schema.NullOr(Schema.String) },
	/** a source pressed: its page */
	OpenedCitation: { turn: Schema.String, citation: Schema.String },
	PressedRetry: {},
})
export type AskMessage = typeof AskMessage.Type

/** A question sent, and its answer so far. */
export const Asking = /* @__PURE__ */ Schema.Struct({
	question: Schema.String,
	files: Schema.Array(Schema.String),
	/** the composer's request it came from */
	request: Schema.String,
	/** where it went and its turn, once it starts */
	chat: Schema.NullOr(Schema.String),
	turn: Schema.NullOr(Schema.String),
	body: Schema.String,
	citations: Schema.Array(Citation),
	stopping: Schema.Boolean,
	/** all in, or stopped (with `stopping`): shown until the chat holds it */
	done: Schema.Boolean,
})
export type Asking = typeof Asking.Type

/** An answer is arriving: Send waits, and Stop shows once it starts. */
export const answering = (asking: Asking | null) => asking !== null && !asking.done

const AskDefinition = Component.define({
	name: "TrackerAsk",
	props: Schema.Struct({
		/** what a new chat is about: the workspace, or the issue, cycle or project it was opened from */
		scope: AskScope,
		/** a chat to open, from its address */
		chat: Schema.NullOr(Schema.String),
		now: Schema.String,
		/** the phone's large title, as native/LargeTitle.ts's PageProp; the browser leaves it out */
		page: Schema.optional(Schema.Struct({ title: Schema.String, scroll: Schema.String, ground: Schema.optional(Schema.Literal("grouped")), past: Schema.optional(Schema.Number) })),
	}),
	model: Schema.Struct({
		chat: Schema.NullOr(Schema.String),
		/** the composer's last send: it keeps the question until the answer comes, and again if refused */
		send: Schema.NullOr(Outcome),
		inputs: Schema.Array(AiInput),
		/** the question on its way and its answer as it arrives, shown until the chat holds it */
		asking: Schema.NullOr(Asking),
		/** the answer to a proposed change, while it travels or once refused */
		outcome: Schema.NullOr(Outcome),
		/** thumbs given here, ahead of the service */
		history: Schema.Boolean,
		/** the answer whose sources are open */
		sources: Schema.NullOr(Schema.String),
		rated: Schema.Record(Schema.String, Schema.NullOr(Schema.Literals(["good", "bad"]))),
	}),
	message: AskMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: {
		chats: { query: ListChats, args: () => ({}) },
		credits: { query: GetCredits, args: () => ({}) },
	},
})

/** The chat on screen, once the chats are in. */
export const chatOf = (chats: AsyncResult.AsyncResult<ReadonlyArray<AskChat>, unknown>, id: string | null): AskChat | null =>
	id === null || !AsyncResult.isSuccess(chats) ? null : (chats.value.find((c) => c.id === id) ?? null)

/** Ask is off when an admin switched it off under Settings, Credits. */
export const askOn = (credits: AsyncResult.AsyncResult<Pick<Credits, "off">, unknown>) => !AsyncResult.isSuccess(credits) || featureOn(credits.value, "ask")

const split = (approval: string) => {
	const at = approval.indexOf(":")
	return { chat: approval.slice(0, at), turn: approval.slice(at + 1) }
}

export const AskLogic = AskDefinition.logic({
	init: ($) => ({ chat: $.props.chat, send: null, inputs: [], asking: null, outcome: null, history: false, sources: null, rated: {} }),
	update: ($, message) => {
		// the answer is in, or stopped: a new chat takes its own address, so the history and New chat find it
		const settled = (asking: Asking) => {
			const chat = asking.chat ?? $.model.chat
			const next = $.evolve({ chat, asking: { ...asking, done: true } })
			return chat === null || $.model.chat === chat ? next : next.run(Router.replace(IssueTrackerRoute, askRoute($.props.scope, chat)).pipe(Command.asNoop))
		}
		const openCitation = (turnId: string, citation: string) => {
			const citations = citationsOf(chatOf($.queries.chats, $.model.chat), $.model.asking, turnId)
			const href = citations.find((c) => c.id === citation && c.unavailable !== true)?.href
			return Option.match(href === undefined ? Option.none() : IssueTrackerRoute.parse(href), {
				onNone: () => $.model,
				onSome: (to) => $.evolve({ sources: null }).run(Router.push(IssueTrackerRoute, to).pipe(Command.asNoop)),
			})
		}
		switch (message._tag) {
			case "Attached": return $.evolve({ inputs: (all) => [...all, ...message.inputs] })
			case "Detached": return $.evolve({ inputs: (all) => all.filter((i) => i.id !== message.id) })
			case "Sent": {
				const question = message.text.trim()
				if (answering($.model.asking)) return $.evolve({ send: refused(message.request, "Wait for the answer first.") })
				const problem = questionProblem(question)
				if (problem !== null) return $.evolve({ send: refused(message.request, problem) })
				const files = $.model.inputs.map((i) => ({ id: i.id, name: i.name, type: i.type }))
				const scope = chatOf($.queries.chats, $.model.chat)?.scope ?? $.props.scope
				const asking: Asking = { question, files: files.map((f) => f.name), request: message.request, chat: null, turn: null, body: "", citations: [], stopping: false, done: false }
				return $.evolve({ send: pending(message.request), inputs: [], asking }).run(
					AskWorkspace.make({ chat: $.model.chat, question, scope, files }).pipe(Command.match({
						onSuccess: (chunk) => AskMessage.Streamed({ chunk, request: message.request }),
						onFailure: ({ reason }) => AskMessage.Refused({ reason, request: message.request }),
					})),
				)
			}
			case "Streamed": {
				const asking = $.model.asking
				if (asking === null || asking.request !== message.request || asking.done) return $.model
				const chunk = message.chunk
				switch (chunk._tag) {
					// the question is in: the composer empties and Send turns to Stop
					case "Started": return $.evolve({ send: accepted(message.request), asking: { ...asking, chat: chunk.chat, turn: chunk.turn, citations: chunk.citations } })
					case "Wrote": return $.evolve({ asking: { ...asking, body: asking.body + chunk.text } })
					case "Finished": return settled(asking)
				}
			}
			case "PressedStop": {
				const asking = $.model.asking
				if (asking === null || asking.done || asking.stopping || asking.chat === null || asking.turn === null) return $.model
				// already in by the time Stop lands: it finishes as it would have
				return $.evolve({ asking: { ...asking, stopping: true } }).run(
					ChangeChat.make({ change: { _tag: "Stop", chat: asking.chat, turn: asking.turn } }).pipe(Command.match({
						onSuccess: () => AskMessage.Stopped({ request: asking.request }),
						onFailure: () => Component.noop,
					})),
				)
			}
			case "Stopped": {
				const asking = $.model.asking
				return asking === null || asking.request !== message.request || asking.done ? $.model : settled(asking)
			}
			// the composer keeps the question, to send again
			case "Refused": return $.evolve({ send: refused(message.request, message.reason), asking: null })
			case "Acted": {
				if (message.action === "sources") return $.evolve({ sources: message.message })
				if (message.action === "open-citation") return message.choice === undefined ? $.model : openCitation(message.message, message.choice)
				if (message.action !== "good" && message.action !== "bad") return $.model
				const chat = chatOf($.queries.chats, $.model.chat)
				const turn = chat?.turns.find((t) => t.id === message.message)
				if (chat === null || turn === undefined) return $.model
				const current = message.message in $.model.rated ? $.model.rated[message.message] : turn.rating
				const rating = current === message.action ? null : message.action
				return $.evolve({ rated: (all) => ({ ...all, [message.message]: rating }) })
					.run(ChangeChat.make({ change: { _tag: "Rate", chat: chat.id, turn: turn.id, rating } }).pipe(Command.match({ onSuccess: () => Component.noop, onFailure: () => Component.noop })))
			}
			case "Picked": {
				const { chat, turn } = split(message.approval)
				return $.evolve({ outcome: pending(message.approval) }).run(
					ChangeChat.make({ change: { _tag: "Answer", chat, turn, confirm: message.choice === "confirm" } }).pipe(Command.match({
						onSuccess: () => AskMessage.Settled({ approval: message.approval }),
						onFailure: ({ reason }) => AskMessage.RefusedChange({ approval: message.approval, reason }),
					})),
				)
			}
			case "Settled": return $.evolve({ outcome: null })
			case "RefusedChange": return $.evolve({ outcome: refused(message.approval, message.reason) })
			case "Deleted": {
				// a chat already gone leaves nothing to show
				const deleting = ChangeChat.make({ change: { _tag: "Delete", chat: message.chat } }).pipe(Command.match({ onSuccess: () => Component.noop, onFailure: () => Component.noop }))
				if (message.chat !== $.model.chat) return $.run(deleting)
				return $.evolve({ chat: null }).run(deleting, Router.replace(IssueTrackerRoute, askRoute($.props.scope, null)).pipe(Command.asNoop))
			}
			case "Opened": return $.evolve({ history: false }).run(Router.replace(IssueTrackerRoute, message.chat === null ? askRoute($.props.scope) : askRoute(workspaceScope, message.chat)).pipe(Command.asNoop))
			case "ShowedHistory": return $.evolve({ history: message.open })
			case "ShowedSources": return $.evolve({ sources: message.turn })
			case "OpenedCitation": return openCitation(message.turn, message.citation)
			case "PressedRetry": return $.run(ReloadChats.make())
		}
	},
})

const assistant = { id: "assistant", name: "Assistant", kind: "agent" as const }
const you = { id: me.id, name: me.name, kind: "person" as const }

/** A proposed change's end, said under its answer. */
const writeNote = (turn: AskTurn) => {
	const write = turn.write
	if (write === null || write.status === "waiting") return ""
	return write.status === "declined" ? "\n\n**Declined.** Nothing changed." : `\n\n**${write.status === "done" ? "Confirmed" : "Didn't finish"}.** ${write.note ?? ""}`
}

/**
 * The chat as the kit's conversation shows it: each question, then its answer with what it cites and
 * a thumb. The question on its way shows with its answer as it arrives, until the chat holds it.
 */
export const messagesOf = (
	chat: AskChat | null,
	asking: Asking | null,
	rated: Readonly<Record<string, "good" | "bad" | null>>,
	now: string,
): ReadonlyArray<ConversationMessage> => {
	const out: Array<ConversationMessage> = []
	for (const turn of chat?.turns ?? []) {
		out.push({
			id: `${turn.id}:q`, actor: you, body: turn.question, at: turn.at,
			...(turn.files.length === 0 ? {} : { attachments: turn.files.map((f) => ({ id: f.id, name: f.name, type: f.type })) }),
			actions: [{ id: "copy", label: "Copy", consequential: false }],
		})
		const rating = turn.id in rated ? rated[turn.id] : turn.rating
		const actions: ReadonlyArray<MessageAction> = [
			{ id: "copy", label: "Copy", consequential: false },
			{ id: "good", label: "Good answer", consequential: false },
			{ id: "bad", label: "Bad answer", consequential: false },
		]
		out.push({
			id: turn.id, actor: assistant, body: `${turn.answer}${writeNote(turn)}`, at: turn.at, actions,
			...(turn.citations.length === 0 ? {} : { citations: turn.citations }),
			...(rating === null || rating === undefined ? {} : { feedback: rating }),
			...(turn.stopped === true ? { end: { status: "stopped" as const } } : {}),
		})
	}
	if (asking !== null && !(asking.done && chat?.turns.some((t) => t.id === asking.turn) === true)) {
		const writing = !asking.done
		out.push({ id: "asking:q", actor: you, body: asking.question, at: now, ...(asking.files.length === 0 ? {} : { attachments: asking.files.map((name, i) => ({ id: `asking-${i}`, name })) }) })
		out.push({
			id: asking.turn ?? "asking:a", actor: assistant, body: asking.body, at: now,
			...(asking.body === "" && writing ? { reasoning: { thinking: true } } : {}),
			...(writing ? { streaming: true } : {}),
			...(asking.citations.length === 0 ? {} : { citations: asking.citations }),
			...(asking.done && asking.stopping ? { end: { status: "stopped" as const } } : {}),
		})
	}
	return out
}

/** What an answer cites, by its turn: stored, or still arriving. */
export const citationsOf = (chat: AskChat | null, asking: Asking | null, turn: string | null): ReadonlyArray<Citation> =>
	turn === null ? [] : (chat?.turns.find((t) => t.id === turn)?.citations ?? (asking?.turn === turn ? asking.citations : []))

/** What the scope line says: "About WEB-12 Export invoices", or nothing for the workspace. */
export const aboutLine = (chat: AskChat | null, scope: AskScope, label: string | null) => {
	if (chat !== null) return chat.scope.kind === "workspace" ? null : `About ${chat.about}`
	return scope.kind === "workspace" || label === null ? null : `About ${label}`
}
