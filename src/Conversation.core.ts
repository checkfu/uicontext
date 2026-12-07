import { Schema } from "effect"
import { Rating } from "./domain/Chat.ts"
import { Message } from "./domain/Message.ts"
import { RunStatus } from "./domain/Run.ts"

// The messages of a conversation as data, with no host: what a reply cites, the tools it called, the
// files and actions on a message. The browser's Conversation, Cite and ToolCall draw them; a phone's
// screens read the same shapes.

export const Citation = Schema.Struct({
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

/** One call to a tool: a web search, a page read, a calendar lookup, code that ran. */
export const ToolCall = Schema.Struct({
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
export const MessageActionIcon = Schema.Literals(["copy", "retry", "edit", "react", "reply", "delete", "more", "good", "bad", "speak", "stop", "share"])
export type MessageActionIcon = typeof MessageActionIcon.Type

export const MessageAction = Schema.Struct({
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
export const MessageAttachment = Schema.Struct({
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
export const MessageArtifact = Schema.Struct({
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
export const ConversationMessage = Schema.Struct({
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

export const SharedLink = Schema.Struct({
	url: Schema.String,
	/** when the snapshot was taken, ISO */
	createdAt: Schema.String,
	/** how many messages the snapshot holds */
	messages: Schema.Number,
	/** the snapshot shows who wrote it */
	showName: Schema.Boolean,
})
export type SharedLink = typeof SharedLink.Type
