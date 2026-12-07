import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Actor } from "./domain/Actor.ts"
import { Rating } from "./domain/Chat.ts"
import { Message } from "./domain/Message.ts"
import { RunStatus } from "./domain/Run.ts"

// The messages of a conversation as data, with no host: what a reply cites, the tools it called, the
// files and actions on a message. The browser's Conversation, Cite and ToolCall draw them; a phone's
// screens read the same shapes.

export const Citation = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what the chip shows: "1", or a short name */
	label: Schema.String,
	/** what it points to: "Q3 forecast.xlsx", "Ana's email of 3 May" */
	title: Schema.String,
	href: Schema.optional(Schema.String),
	/** page, message, email, file, row, web, comment, code, or the app's own word */
	kind: Schema.optional(Schema.String),
	/** where it lives: "Drive", "#support", "acme/api" */
	source: Schema.optional(Schema.String),
	/** a short quote of what was used, shown on hover */
	snippet: Schema.optional(Schema.String),
	/** the source can't be opened any more (deleted, or its connection removed) */
	unavailable: Schema.optional(Schema.Boolean),
})
export type Citation = typeof Citation.Type

/** What a screen reader hears for a citation. */
export const citationName = (c: Citation) =>
	`Source ${c.label}: ${c.title}${c.source === undefined ? "" : ` (${c.source})`}${c.unavailable === true ? ", no longer available" : ""}`

const MARKER = /\[(\d+)\]/gu

/** Splits text on `[n]` markers, where n is a citation's label. */
export const splitCitations = (text: string, citations: ReadonlyArray<Citation>): ReadonlyArray<string | Citation> => {
	const parts: Array<string | Citation> = []
	let last = 0
	for (const match of text.matchAll(MARKER)) {
		const citation = citations.find((c) => c.label === match[1])
		if (citation === undefined) continue
		if (match.index > last) parts.push(text.slice(last, match.index))
		parts.push(citation)
		last = match.index + match[0].length
	}
	if (last < text.length) parts.push(text.slice(last))
	return parts
}

/** Where a source lives, for its line: its `source`, or its link's host ("docs.example.dev"). */
export const sourceHost = (c: Citation) => c.source ?? /^https?:\/\/(?:www\.)?([^/?#]+)/iu.exec(c.href ?? "")?.[1]

/** One call to a tool: a web search, a page read, a calendar lookup, code that ran. */
export const ToolCall = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what it did, in the past tense: "Searched the web", "Read 3 pages" */
	title: Schema.String,
	/** what it's doing, in the present tense, while it runs: "Searching the web" */
	active: Schema.optional(Schema.String),
	status: RunStatus,
	/** which tool, for its mark: web, read, code, files, calendar, mail, or the app's word */
	tool: Schema.optional(Schema.String),
	/** what it found, short: "8 sources", "4 results"; counted from `sources` when left out */
	summary: Schema.optional(Schema.String),
	/** the call's input and result, already formatted (often JSON) */
	input: Schema.optional(Schema.String),
	result: Schema.optional(Schema.String),
	/** already formatted: "1.2s" */
	duration: Schema.optional(Schema.String),
	/** for a failed or refused call: what went wrong, in a sentence, shown without opening it */
	error: Schema.optional(Schema.String),
	/** what it read: shown as a list when the row opens */
	sources: Schema.optional(Schema.Array(Citation)),
})
export type ToolCall = typeof ToolCall.Type

/** The icons the action bar knows; an action without one shows its label. */
export const MessageActionIcon = /* @__PURE__ */ Schema.Literals(["copy", "retry", "edit", "react", "reply", "delete", "more", "good", "bad", "speak", "stop", "share"])
export type MessageActionIcon = typeof MessageActionIcon.Type

export const MessageAction = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	tone: Schema.optional(Schema.Literals(["neutral", "danger"])),
	/** an agent taking it asks the person first; true unless it changes nothing (Copy) */
	consequential: Schema.optional(Schema.Boolean),
	/** the bar's icon; actions with a known id (copy, retry, edit, react, reply, delete, good, bad, speak, share) get theirs */
	icon: Schema.optional(MessageActionIcon),
	/** a toggle that's on: a thumbs-up already given, reading aloud now */
	pressed: Schema.optional(Schema.Boolean),
	/**
	 * Variants to pick from a menu beside the action (ConversationView only): Retry with another model.
	 * The pick arrives as `RequestedAction { action, choice }`.
	 */
	choices: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String }))),
})
export type MessageAction = typeof MessageAction.Type

/** A file sent with a message: shown as a chip under its text, a link when it has `href`. */
export const MessageAttachment = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** in bytes */
	size: Schema.optional(Schema.Number),
	/** the media type: "image/png", "text/plain" */
	type: Schema.optional(Schema.String),
	href: Schema.optional(Schema.String),
	/** an image's thumbnail URL: the chip shows the picture */
	preview: Schema.optional(Schema.String),
})
export type MessageAttachment = typeof MessageAttachment.Type

/** Something a reply made, as its card shows it. */
export const MessageArtifact = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** document, page, code, chart, or the app's word: picks the card's mark */
	kind: Schema.String,
	title: Schema.String,
	/** the card's second line: "Document · Version 2" */
	detail: Schema.optional(Schema.String),
	/** still being written */
	writing: Schema.optional(Schema.Boolean),
	/** it's the one open beside the conversation */
	open: Schema.optional(Schema.Boolean),
})
export type MessageArtifact = typeof MessageArtifact.Type

/** A thread message: the domain's Message (actor, body, ISO `at`), plus what the viewer may do to it. */
export const ConversationMessage = /* @__PURE__ */ Schema.Struct({
	...Message.fields,
	/** files sent with it, shown under its text */
	attachments: Schema.optional(Schema.Array(MessageAttachment)),
	/** what the viewer may do to this message (ConversationView only) */
	actions: Schema.optional(Schema.Array(MessageAction)),
	/** an agent's reasoning: "Thought for 12s", collapsed, above the reply; `thinking` while it still thinks */
	reasoning: Schema.optional(Schema.Struct({
		text: Schema.optional(Schema.String),
		seconds: Schema.optional(Schema.Number),
		thinking: Schema.optional(Schema.Boolean),
	})),
	/**
	 * Which version of this message shows, after edits or regenerations: `{ index: 2, count: 3 }`
	 * reads "2 / 3" with previous and next (ConversationView only). The app keeps the versions.
	 */
	branch: Schema.optional(Schema.Struct({ index: Schema.Number, count: Schema.Number })),
	/** the body is still arriving: an open code fence shows as code at once */
	streaming: Schema.optional(Schema.Boolean),
	/** a reply that ended early: stopped (by whom, in `reason`) or failed (why) */
	end: Schema.optional(Schema.Struct({ status: Schema.Literals(["stopped", "failed"]), reason: Schema.optional(Schema.String) })),
	/** the tools an agent called on the way: one past-tense row each, above its reply */
	steps: Schema.optional(Schema.Array(ToolCall)),
	/**
	 * What the reply drew on. Each `[n]` in the body whose n is a citation's label becomes its chip,
	 * and "8 sources" under the reply asks the app to show them all (action "sources").
	 */
	citations: Schema.optional(Schema.Array(Citation)),
	/**
	 * What the reply made: a document, a page, code, a chart. Each shows as a card that asks the app
	 * to open it (action "open-artifact", with the artifact's id as `choice`).
	 */
	artifacts: Schema.optional(Schema.Array(MessageArtifact)),
	/** how the reader rated this reply; the good and bad actions show it pressed */
	feedback: Schema.optional(Rating),
	/** a short note after the time: the model that wrote it */
	meta: Schema.optional(Schema.String),
})
export type ConversationMessage = typeof ConversationMessage.Type

export const SharedLink = /* @__PURE__ */ Schema.Struct({
	url: Schema.String,
	/** when the snapshot was taken, ISO */
	createdAt: Schema.String,
	/** how many messages the snapshot holds */
	messages: Schema.Number,
	/** the snapshot shows who wrote it */
	showName: Schema.Boolean,
})
export type SharedLink = typeof SharedLink.Type

// --- grouping --------------------------------------------------------------------------------------

/** Messages from one actor closer together than this read as one turn. */
export const GROUP_WINDOW_MS = 5 * 60 * 1000

/** A message's place in its group: the first carries the header, the last ends the group's spacing. */
export interface Grouped<T> {
	readonly message: T
	readonly first: boolean
	readonly last: boolean
}

const sameDay = (a: Date, b: Date) =>
	a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/**
 * Whether `next` continues `previous`'s group: the same actor (and the same person it acts for),
 * on the same day, within `windowMs` of the message before it. A timestamp that isn't a date never
 * groups.
 */
export const continuesGroup = (
	previous: Pick<ConversationMessage, "actor" | "at" | "onBehalfOf">,
	next: Pick<ConversationMessage, "actor" | "at" | "onBehalfOf">,
	windowMs = GROUP_WINDOW_MS,
) => {
	if (previous.actor.id !== next.actor.id || previous.onBehalfOf?.id !== next.onBehalfOf?.id) return false
	const a = new Date(previous.at)
	const b = new Date(next.at)
	if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return false
	const gap = b.getTime() - a.getTime()
	return gap >= 0 && gap <= windowMs && sameDay(a, b)
}

/** Messages in order, each marked first or last in its group of consecutive messages from one actor. */
export const groupMessages = <T extends Pick<ConversationMessage, "actor" | "at" | "onBehalfOf">>(
	messages: ReadonlyArray<T>,
	windowMs = GROUP_WINDOW_MS,
): ReadonlyArray<Grouped<T>> =>
	messages.map((message, i) => ({
		message,
		first: i === 0 || !continuesGroup(messages[i - 1]!, message, windowMs),
		last: i === messages.length - 1 || !continuesGroup(message, messages[i + 1]!, windowMs),
	}))

// --- a conversation with actions ------------------------------------------------------------------

export const ConversationViewProps = /* @__PURE__ */ Schema.Struct({
	/** the messages to show, oldest first */
	messages: Schema.Array(ConversationMessage),
	/** the signed-in person's id: their messages are right-aligned bubbles */
	me: Schema.optional(Schema.String),
	/** the list's accessible name; "Messages" by default */
	label: Schema.optional(Schema.String),
	/** who writes what's in the `pending` slot (a Stream); the slot shows only with an actor */
	pendingActor: Schema.optional(Actor),
	/** the id agents see this thread by; derived from `label` when left out */
	agentId: Schema.optional(Schema.String),
	/** formats each message's ISO `at`; the reader's own when left out */
	locale: Schema.optional(Schema.String),
	/** the time zone for message times; the reader's own when left out */
	timeZone: Schema.optional(Schema.String),
	/**
	 * An AI chat's layout: an agent's reply has no name line, its actions sit under it (always shown on the newest), and
	 * the reader's own message keeps its edit and copy beside it.
	 */
	actionsBelow: Schema.optional(Schema.Boolean),
	/** code blocks in these languages get a button with this label ("Run", "Preview"); a press arrives as action "run-code" */
	runnable: Schema.optional(Schema.Array(Schema.Struct({ language: Schema.String, label: Schema.String }))),
})
export type ConversationViewProps = typeof ConversationViewProps.Type

export const ConversationViewEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/**
	 * The person picked an action on a message, such as Copy or Retry. An "edit" of the reader's own
	 * message (ConversationView) arrives once they save, with the new `body`. Paging through versions
	 * arrives as "previous-branch" or "next-branch".
	 */
	RequestedAction: {
		message: Schema.String,
		action: Schema.String,
		/** an edit's new text, the code to run, or a rating's comment */
		body: Schema.optional(Schema.String),
		/** the variant picked from an action's `choices` (a model), or a code block's language */
		choice: Schema.optional(Schema.String),
		/** for action "feedback": what went wrong, by id (see `feedbackReasons`) */
		reasons: Schema.optional(Schema.Array(Schema.String)),
	},
})

/** A message by id, and one of its actions. */
export const messageOf = (props: ConversationViewProps, id: string) => props.messages.find((m) => m.id === id)
export const actionOf = (props: ConversationViewProps, message: string, action: string) =>
	messageOf(props, message)?.actions?.find((a) => a.id === action)

/** "Thought for 12s", "Thought for 2m 5s": how long an agent reasoned. */
export const thoughtFor = (seconds: number) => {
	const s = Math.max(1, Math.round(seconds))
	return s < 60 ? `Thought for ${s}s` : `Thought for ${Math.floor(s / 60)}m${s % 60 === 0 ? "" : ` ${s % 60}s`}`
}
