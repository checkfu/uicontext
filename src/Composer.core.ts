import { Command, Component, Subscription, UiSchema } from "effect/ui"
import { Effect, Schema, Stream } from "effect"
import { Actor } from "./domain/Actor.ts"
import { Outcome, refusalOf } from "./domain/Outcome.ts"
import { closedEmoji, emojiMatches, emojiQuery, insertEmoji } from "./Emoji.core.ts"
import { KeepKeptDraft, ReadKeptDraft } from "./KeptDraft.ts"
import { insertMention, mentionMatches, mentionQuery, mentionsIn, pathMatches, pathsIn } from "./Mention.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The composer's core: the draft, the "@", "#", ":" and "/" suggestions, Markdown formatting, sending
// and its outcome, Stop, and scheduling. It runs on any host. The browser draws it as a form with
// attachments (./Composer.ts), the terminal as a field (../tui/Composer.ts) and a phone as a growing
// field with a Send button (../native/Composer.ts); each maps its own keys
// onto these messages and adds what only it can do, such as focus, the selection and files. With
// `draftKey` it keeps the draft itself, where the host brings a `KeptDrafts` store (./KeptDraft.ts).

/** A file the person attached: plain facts about it, and a preview URL for an image. */
export const ComposerFile = /* @__PURE__ */ Schema.Struct({
	/** unique within the composer: `Attached.added` pairs it with its `File`, and `Sent.files` names it */
	id: Schema.String,
	name: Schema.String,
	size: Schema.Number,
	type: Schema.String,
	/** an object URL for an image's thumbnail, or null */
	preview: Schema.NullOr(Schema.String),
	/** where the file is, on a host without the browser's `File`: a phone's picked file, to upload from */
	uri: Schema.optional(Schema.String),
})
export type ComposerFile = typeof ComposerFile.Type

/**
 * How an attached file's upload stands, by the id `Attached.added` gave it: bytes sent, and the
 * app's answer (Pending while it goes, Accepted once stored, Refused with the reason).
 */
export const ComposerUpload = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	loaded: Schema.optional(Schema.Number),
	outcome: Schema.optional(Outcome),
})
export type ComposerUpload = typeof ComposerUpload.Type

/** A channel "#" offers: its id, and the name people type. */
export const ComposerChannel = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String })
export type ComposerChannel = typeof ComposerChannel.Type

/** A `File` the browser hands over in `Attached`; other hosts have none, so nothing here needs one. */
const BrowserFile = Schema.declare((u): u is File => typeof File !== "undefined" && u instanceof File, { expected: "File" })

/** A slash command the composer offers when the message starts with "/". */
export const ComposerCommand = /* @__PURE__ */ Schema.Struct({
	/** typed after the slash: "summarize" */
	name: Schema.String,
	/** what it does, in a few words: "Summarize this thread" */
	description: Schema.optional(Schema.String),
})
export type ComposerCommand = typeof ComposerCommand.Type

/** The messages every host shares. A host adds its own: the browser's file picks, drops and pastes. */
export const ComposerMessageFields = {
	ClickedRemoveQuote: { index: Schema.Int },
	UpdatedDraft: { text: Schema.String, caret: Schema.optional(Schema.NullOr(Schema.Number)), end: Schema.optional(Schema.NullOr(Schema.Number)) },
	/** the app's `initialDraft` changed before anything was typed: a draft saved elsewhere arrived */
	ChangedInitialDraft: { text: Schema.String },
	/** the draft kept under `draftKey`, read back: "" for none, or where nothing keeps drafts */
	RestoredDraft: { key: Schema.String, text: Schema.String },
	/** `draftKey` changed (the person became known): the draft kept under the new key is read */
	ChangedDraftKey: {},
	/** the app asked for the caret back in the field (`focusRequest`) */
	ReceivedFocusRequest: { request: Schema.String },
	/** the app handed messages back (`returned`) */
	ReceivedReturned: { id: Schema.String, text: Schema.String },
	MovedCaret: { caret: Schema.NullOr(Schema.Number), end: Schema.optional(Schema.NullOr(Schema.Number)) },
	ChangedMode: { mode: Schema.String },
	SubmittedDraft: {},
	ClickedFormatting: {},
	ClickedFormat: { format: Schema.String },
	PressedFormatKey: { format: Schema.String, start: Schema.NullOr(Schema.Number), end: Schema.NullOr(Schema.Number) },
	/** Put it back, beside the words of a refused send: they go back in the box, before what was written since */
	ClickedPutBack: {},
	/** the browser went offline or came back (heard with `keepsSending`) */
	ChangedConnection: { online: Schema.Boolean },
	PickedScheduleMenu: { value: Schema.String },
	PickedShortcutMenu: { value: Schema.String },
	SettledSubmission: { outcome: Outcome },
	PressedMentionKey: { key: Schema.String },
	PickedMention: { actor: Schema.String },
	PickedChannel: { name: Schema.String },
	PickedPath: { path: Schema.String },
	PickedEmoji: { emoji: Schema.String },
	PressedEditLastKey: {},
	/** Up or Down to step through `history` */
	PressedRecallKey: { direction: Schema.Literals(["up", "down"]) },
	/** a message from `history`, picked from a list: `at` steps back from the newest */
	PickedRecall: { at: Schema.Number },
	ToggledBroadcast: { checked: Schema.Boolean },
	PickedCommand: { name: Schema.String },
	ClickedStop: {},
	/** Retry on a file that didn't upload */
	ClickedRetryFile: { id: Schema.String },
	/** Escape in an empty field while the agent runs */
	PressedStopKey: {},
	/** ⌘↵ (Ctrl+↵) in an empty field */
	PressedConfirmKey: {},
} as const

export const ComposerMessage = /* @__PURE__ */ UiSchema.TaggedEnum(ComposerMessageFields)
export type ComposerMessage = typeof ComposerMessage.Type

/** What `RequestedSend` says of a message, as the person sent it; `queued` and `request` are said as it goes. */
const SentFields = {
	text: Schema.String,
	mode: Schema.NullOr(Schema.String),
	/** who the message mentions by "@Name", from `mentionables` */
	mentions: Schema.optional(Schema.Array(Actor)),
	/** the files the message names by "@path", from `paths` */
	paths: Schema.optional(Schema.Array(Schema.String)),
	/** the attached files, by the ids `Attached.added` gave their `File`s */
	files: Schema.optional(Schema.Array(ComposerFile)),
	/** the slash command the message starts with, from `commands`: "summarize" */
	command: Schema.optional(Schema.String),
	/** in a thread with `broadcast`: send the reply to the channel too */
	broadcast: Schema.optional(Schema.Boolean),
}

/** What the composer asks of the app. */
export const ComposerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/**
	 * the person sent what they wrote, with the chosen mode; `queued` while the agent is busy. With
	 * `outcome`, `request` names the send, and one message goes at a time
	 */
	RequestedSend: {
		...SentFields,
		queued: Schema.Boolean,
		request: Schema.optional(Schema.String),
	},
	/**
	 * The attachments changed: picked, pasted, dropped or removed. `files` is the list now, and
	 * `added` hands over the new `File`s, to upload or keep until `Sent` names them. `retained` names,
	 * by id, files that left the list with a message that hasn't gone yet: let go of a file only when
	 * neither has it.
	 */
	RequestedAttach: {
		names: Schema.Array(Schema.String),
		files: Schema.optional(Schema.Array(ComposerFile)),
		added: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, file: BrowserFile }))),
		retained: Schema.optional(Schema.Array(Schema.String)),
	},
	/** with `uploads`: try a file that didn't upload again, by its id */
	RequestedRetryUpload: { id: Schema.String },
	/** the person pressed Stop while the agent was running */
	RequestedStop: {},
	/** ⌘↵ (Ctrl+↵) with nothing to send: the app may take it as Yes to the one request waiting on the person */
	RequestedConfirm: {},
	/** Up in an empty field: open the person's last message for editing */
	RequestedEditLast: {},
	/** the text changed, by typing, a pick or a send that emptied it: keep it as the draft */
	RequestedDraft: { text: Schema.String },
	/**
	 * With `schedule`: send this later. `preset` is the id of one of `schedule`, or "custom" for a
	 * time the app asks for. The field empties, as on a send.
	 */
	RequestedSchedule: {
		preset: Schema.String,
		text: Schema.String,
		mentions: Schema.optional(Schema.Array(Actor)),
	},
	/** With `shortcuts`: one of them was picked from the lightning-bolt menu */
	RequestedPickShortcut: { id: Schema.String },
	/** With `quotes`: the person took the `index`th quote off the message */
	RequestedRemoveQuote: { index: Schema.Int },
})

/** When a message can go later: "Later today at 13:00". The composer adds "Custom time…" itself. */
export const ComposerSchedule = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String })
export type ComposerSchedule = typeof ComposerSchedule.Type

/** A shortcut the lightning-bolt menu offers: a workflow to run, a form to fill. */
export const ComposerShortcut = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String, description: Schema.optional(Schema.String) })
export type ComposerShortcut = typeof ComposerShortcut.Type

/** The formatting toolbar's buttons, each writing Markdown around the selection. */
export const ComposerFormat = /* @__PURE__ */ Schema.Literals(["bold", "italic", "strike", "code", "link", "bullets", "numbers", "quote"])
export type ComposerFormat = typeof ComposerFormat.Type

/** A message sent from a box whose sends the app answers: its words and files as they were written, to put back, and what was said of it, as it was sent. */
const Outgoing = /* @__PURE__ */ Schema.Struct({
	words: Schema.String,
	files: Schema.Array(ComposerFile),
	sent: Schema.Struct(SentFields),
})
type Outgoing = typeof Outgoing.Type

/**
 * A send the app answers (`outcome`), one state at a time. `Idle`: nothing. `Sending`: one on its way,
 * its words and files out of the box at once (kept, to put back), with those sent after it `queued`
 * behind it, each to go once the one before is taken. `Waiting`: the same, written while the browser is
 * offline with `keepsSending`: nothing went yet, and the first goes by itself once the browser is back.
 * `PutBack`: refused, its words back in the box that was still empty, with why. `Offered`: refused
 * once other words were written, its words offered, with why, to put back before them.
 */
const Send = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Idle", {}),
	Schema.TaggedStruct("Sending", { request: Schema.String, message: Outgoing, queued: Schema.Array(Outgoing) }),
	Schema.TaggedStruct("Waiting", { message: Outgoing, queued: Schema.Array(Outgoing) }),
	Schema.TaggedStruct("PutBack", { why: Schema.String }),
	Schema.TaggedStruct("Offered", { words: Schema.String, files: Schema.Array(ComposerFile), why: Schema.String }),
])
type Send = typeof Send.Type
const IDLE: Send = { _tag: "Idle" }

export const ComposerModel = /* @__PURE__ */ Schema.Struct({
	draft: Schema.String,
	/** the `initialDraft` the field holds; while the draft is still this, a newer one replaces it */
	seeded: Schema.optional(Schema.String),
	/** the last `returned` the field took in */
	returned: Schema.optional(Schema.String),
	caret: Schema.optional(Schema.NullOr(Schema.Number)),
	/** where the selection ends; the caret when nothing is selected */
	end: Schema.optional(Schema.NullOr(Schema.Number)),
	/** the formatting toolbar shows */
	formatting: Schema.optional(Schema.Boolean),
	mode: Schema.NullOr(Schema.String),
	files: Schema.Array(ComposerFile),
	/** the highlighted typeahead choice; null when the person dismissed it for this query */
	mention: Schema.optional(Schema.NullOr(Schema.Number)),
	/** how many files were ever attached, for the next file's id */
	fileSequence: Schema.optional(Schema.Number),
	/** files are being dragged over the composer */
	dropping: Schema.optional(Schema.Boolean),
	/** the thread reply goes to the channel too */
	broadcast: Schema.optional(Schema.Boolean),
	/** the `history` message the field holds, counted back from the newest; null when it holds none */
	recall: Schema.optional(Schema.NullOr(Schema.Number)),
	/** false while the browser is offline (heard only with `keepsSending`); unknown until then */
	online: Schema.optional(Schema.Boolean),
	submission: Schema.optional(Schema.Struct({
		nonce: Schema.String,
		sequence: Schema.Number,
		/** what stands with the send the app answers; a page kept by an earlier build has none: nothing is on its way */
		send: Send.pipe(Schema.withDecodingDefaultKey(Effect.succeed(IDLE))),
	})),
})
export type ComposerModel = typeof ComposerModel.Type
export type ComposerSubmission = NonNullable<ComposerModel["submission"]>

const FORMAT_MARKS: Partial<Record<ComposerFormat, string>> = { bold: "**", italic: "_", strike: "~~", code: "`" }
const LINE_MARKS: Partial<Record<ComposerFormat, (i: number) => string>> = { bullets: () => "- ", numbers: (i) => `${i + 1}. `, quote: () => "> " }
const LINE_PATTERN: Partial<Record<ComposerFormat, RegExp>> = { bullets: /^- /u, numbers: /^\d+\. /u, quote: /^> /u }

/**
 * The draft with Markdown for `format` around the selection `start`–`end`, and the selection after:
 * the same words inside the marks, or the caret between them. Marks already around the selection
 * come off instead; a list or a quote prefixes (or unprefixes) every line the selection touches. A
 * link puts the words in brackets and selects the address to type.
 */
export const applyFormat = (draft: string, start: number, end: number, format: ComposerFormat) => {
	const from = Math.max(0, Math.min(start, end, draft.length))
	const to = Math.min(Math.max(start, end), draft.length)
	const picked = draft.slice(from, to)
	const mark = FORMAT_MARKS[format]
	if (mark !== undefined) {
		const n = mark.length
		if (draft.slice(from - n, from) === mark && draft.slice(to, to + n) === mark) {
			return { text: draft.slice(0, from - n) + picked + draft.slice(to + n), start: from - n, end: to - n }
		}
		return { text: draft.slice(0, from) + mark + picked + mark + draft.slice(to), start: from + n, end: to + n }
	}
	if (format === "link") {
		const words = picked === "" ? "link" : picked
		const address = "https://"
		const text = `${draft.slice(0, from)}[${words}](${address})${draft.slice(to)}`
		const at = from + words.length + 3
		return { text, start: at, end: at + address.length }
	}
	const prefix = LINE_MARKS[format]!
	const pattern = LINE_PATTERN[format]!
	const lineStart = draft.lastIndexOf("\n", from - 1) + 1
	const next = draft.indexOf("\n", to)
	const lineEnd = next === -1 ? draft.length : next
	const lines = draft.slice(lineStart, lineEnd).split("\n")
	const off = lines.every((line) => pattern.test(line))
	const changed = lines.map((line, i) => (off ? line.replace(pattern, "") : prefix(i) + line)).join("\n")
	const text = draft.slice(0, lineStart) + changed + draft.slice(lineEnd)
	const moved = text.length - draft.length
	return picked === ""
		? { text, start: Math.max(lineStart, from + moved), end: Math.max(lineStart, from + moved) }
		: { text, start: lineStart, end: lineEnd + moved }
}

const initializeSubmission = (): ComposerSubmission => ({ nonce: makeRequestNonce(), sequence: 0, send: IDLE })
/** A message is on its way, or waiting for the browser to come back: a send queues behind it, and Stop doesn't take Send's place. */
export const isSending = (model: ComposerModel) => model.submission?.send._tag === "Sending" || model.submission?.send._tag === "Waiting"
/** Why the latest send was refused, while it says so: its words are back in the box, or offered to be. */
export const refusalIn = (model: ComposerModel): string | null => {
	const send = model.submission?.send
	return send?._tag === "PutBack" || send?._tag === "Offered" ? send.why : null
}
/** The mode in force: the one picked, while it is still offered; else the first offered. Modes may come after the composer does. */
export const modeOf = (model: Pick<ComposerModel, "mode">, props: Pick<ComposerProps, "modes">): string | null =>
	props.modes?.some((m) => m.id === model.mode) === true ? model.mode : (props.modes?.[0]?.id ?? null)
/** Something to send: words, or files on their own. */
export const hasContent = (model: ComposerModel) => model.draft.trim() !== "" || model.files.length > 0
export const canSubmit = (model: ComposerModel, props: ComposerProps) =>
	(props.disabledReason ?? null) === null && (hasContent(model) || (props.quotes ?? []).length > 0) && waitingFiles(model, props).length === 0

// Quotes: words the person picked from the conversation go ahead of what they write, each line behind
// a "> ", so the agent reads what they mean by "this".

/** Quotes one message may carry, and the length of each, so a stray selection can't make an enormous message. */
export const MAX_QUOTES = 5
export const MAX_QUOTE_CHARS = 4000

/** A quote as it's sent: each line behind a "> ", its Markdown kept. */
export const quoted = (markdown: string): string =>
	markdown.replaceAll(/\r\n?/gu, "\n").trim().split("\n").map((line) => (line === "" ? ">" : `> ${line}`)).join("\n")

/** A message with its quotes ahead of it. */
export const withQuotes = (quotes: ReadonlyArray<string>, text: string): string =>
	[...quotes.map(quoted), text].filter((part) => part.trim() !== "").join("\n\n")

/** A quote as its chip reads: the first words on one line, cut short. */
export const quoteLine = (markdown: string, limit = 80): string => {
	const line = markdown.replaceAll(/[`*_>~]|\[|\]\([^)]*\)/gu, "").replaceAll(/\s+/gu, " ").trim()
	return line.length > limit ? `${line.slice(0, limit - 1)}…` : line
}

/**
 * The quotes after adding `markdown`: cut to MAX_QUOTE_CHARS, the same words not twice, and a refusal past
 * MAX_QUOTES. Blank words add nothing.
 */
export const addQuote = (quotes: ReadonlyArray<string>, markdown: string): { readonly quotes: ReadonlyArray<string>; readonly refused: boolean } => {
	const text = markdown.trim().slice(0, MAX_QUOTE_CHARS)
	if (text === "" || quotes.includes(text)) return { quotes, refused: false }
	return quotes.length >= MAX_QUOTES ? { quotes, refused: true } : { quotes: [...quotes, text], refused: false }
}

/** Where an attached file's upload stands: stored, on its way (how far, 0 to 1), or failed and why. */
export type FileUpload =
	| { readonly _tag: "Done" }
	| { readonly _tag: "Uploading"; readonly fraction: number }
	| { readonly _tag: "Failed"; readonly reason: string }

/** A file's upload from `uploads`; every file is done when the app passes none. */
export const fileUpload = (file: ComposerFile, props: ComposerProps): FileUpload => {
	if (props.uploads === undefined) return { _tag: "Done" }
	const upload = props.uploads.find((u) => u.id === file.id)
	const outcome = upload?.outcome
	if (outcome?._tag === "Accepted") return { _tag: "Done" }
	if (outcome?._tag === "Refused") return { _tag: "Failed", reason: refusalOf(outcome) ?? "" }
	return { _tag: "Uploading", fraction: file.size <= 0 ? 0 : Math.min(1, Math.max(0, (upload?.loaded ?? 0) / file.size)) }
}

/** The files Send waits for: still uploading, or failed. */
export const waitingFiles = (model: ComposerModel, props: ComposerProps) =>
	model.files.flatMap((file) => {
		const upload = fileUpload(file, props)
		return upload._tag === "Done" ? [] : [{ file, upload }]
	})
/** Stop shows in the send button's place while the agent runs and there's nothing to send. */
export const showsStop = (model: ComposerModel, props: ComposerProps) =>
	props.running === true && !hasContent(model) && (props.quotes ?? []).length === 0 && !isSending(model)

/** Puts "/name " in place of the "/partial" before the caret. */
const insertCommand = (draft: string, caret: number | null | undefined, command: ComposerCommand) => {
	const at = caret ?? draft.length
	const rest = draft.slice(at).replace(/^\S*/u, "").replace(/^ /u, "")
	const text = `/${command.name} ${rest}`
	return { text, caret: command.name.length + 2 }
}

/** The typeahead's choices at the caret, or none when it's closed or dismissed. */
const mentionChoices = (model: ComposerModel, props: ComposerProps) => {
	if (model.mention === null || (props.mentionables ?? []).length === 0) return []
	const query = mentionQuery(model.draft, model.caret)
	return query === null ? [] : mentionMatches(props.mentionables ?? [], query)
}

/** The files "@" offers at the caret, when no person or agent matches. */
const pathChoices = (model: ComposerModel, props: ComposerProps) => {
	if (model.mention === null || (props.paths ?? []).length === 0) return []
	const query = mentionQuery(model.draft, model.caret)
	return query === null ? [] : pathMatches(props.paths ?? [], query)
}

/** A path as the mention helpers read it: a name to put after "@". */
export const pathActor = (path: string): Actor => ({ id: `path:${path}`, name: path, kind: "system" })

/** The "#query" just before the caret, or null. */
const channelQuery = (draft: string, caret?: number | null) =>
	/(?:^|\s)#([\p{L}\p{N}_-]*)$/u.exec(draft.slice(0, caret ?? draft.length))?.[1] ?? null

/** The channels "#" offers at the caret: names that start with what's typed, then names that hold it. */
const channelChoices = (model: ComposerModel, props: ComposerProps): ReadonlyArray<ComposerChannel> => {
	const channels = props.channels ?? []
	if (model.mention === null || channels.length === 0) return []
	const query = channelQuery(model.draft, model.caret)
	if (query === null) return []
	const q = query.toLowerCase()
	return [...channels.filter((c) => c.name.toLowerCase().startsWith(q)), ...channels.filter((c) => !c.name.toLowerCase().startsWith(q) && c.name.toLowerCase().includes(q))].slice(0, 6)
}

/** The emoji ":" offers at the caret. */
const emojiChoices = (model: ComposerModel, props: ComposerProps) => {
	if (model.mention === null || props.emoji !== true) return []
	const query = emojiQuery(model.draft, model.caret)
	return query === null ? [] : emojiMatches(query, 6)
}

/** The draft with "#query" before the caret replaced by "#name ". */
const insertChannel = (draft: string, caret: number | null | undefined, name: string) => {
	const at = Math.min(caret ?? draft.length, draft.length)
	const before = draft.slice(0, at).replace(/#([\p{L}\p{N}_-]*)$/u, `#${name} `)
	const after = draft.slice(at)
	return { text: before + (after.startsWith(" ") ? after.slice(1) : after), caret: before.length }
}

export type Typeahead =
	| { readonly kind: "command"; readonly items: ReadonlyArray<ComposerCommand> }
	| { readonly kind: "mention"; readonly items: ReadonlyArray<Actor> }
	| { readonly kind: "path"; readonly items: ReadonlyArray<string> }
	| { readonly kind: "channel"; readonly items: ReadonlyArray<ComposerChannel> }
	| { readonly kind: "emoji"; readonly items: ReadonlyArray<{ readonly emoji: string; readonly name: string }> }

/** What the typeahead offers at the caret: commands, people, channels or emoji, whichever is being typed. */
export const typeahead = (model: ComposerModel, props: ComposerProps): Typeahead | null => {
	const commands = commandChoices(model, props)
	if (commands.length > 0) return { kind: "command", items: commands }
	const mentions = mentionChoices(model, props)
	if (mentions.length > 0) return { kind: "mention", items: mentions }
	const paths = pathChoices(model, props)
	if (paths.length > 0) return { kind: "path", items: paths }
	const channels = channelChoices(model, props)
	if (channels.length > 0) return { kind: "channel", items: channels }
	const emoji = emojiChoices(model, props)
	if (emoji.length > 0) return { kind: "emoji", items: emoji }
	return null
}

/** The draft after picking the typeahead's `index`th choice. */
const pickChoice = (model: ComposerModel, choices: Typeahead, index: number) => {
	switch (choices.kind) {
		case "command":
			return insertCommand(model.draft, model.caret, choices.items[index]!)
		case "mention":
			return insertMention(model.draft, model.caret, choices.items[index]!)
		case "path":
			return insertMention(model.draft, model.caret, pathActor(choices.items[index]!))
		case "channel":
			return insertChannel(model.draft, model.caret, choices.items[index]!.name)
		case "emoji":
			return insertEmoji(model.draft, model.caret, choices.items[index]!.emoji)
	}
}

/** The slash commands that match what's typed, while the caret is still in a leading "/word". */
const commandChoices = (model: ComposerModel, props: ComposerProps): ReadonlyArray<ComposerCommand> => {
	const commands = props.commands ?? []
	if (model.mention === null || commands.length === 0) return []
	const caret = model.caret ?? model.draft.length
	const typed = /^\/([^\s/]*)$/u.exec(model.draft.slice(0, caret))
	if (typed === null) return []
	const query = typed[1]!.toLowerCase()
	return commands.filter((c) => c.name.toLowerCase().startsWith(query)).slice(0, 8)
}

/** The command a message starts with, when it names one of `commands`. */
const commandIn = (text: string, commands: ReadonlyArray<ComposerCommand>) => {
	const name = /^\/([^\s/]+)/u.exec(text)?.[1]
	return name === undefined ? undefined : commands.find((c) => c.name === name)?.name
}

/** The format a key press asks for in the field: Mod+B, Mod+I, Mod+Shift+X, Mod+E. */
export const formatKey = (press: { readonly key: string; readonly meta: boolean; readonly ctrl: boolean; readonly shift: boolean; readonly alt: boolean }): ComposerFormat | undefined => {
	if (!(press.meta || press.ctrl) || press.alt) return undefined
	const key = press.key.toLowerCase()
	if (press.shift) return key === "x" ? "strike" : undefined
	return key === "b" ? "bold" : key === "i" ? "italic" : key === "e" ? "code" : undefined
}

/** The composer's props, the same on every host; a host ignores what it can't do (files in a terminal). */
export const ComposerProps = /* @__PURE__ */ Schema.Struct({
	/** the id agents see this composer by; derived from `label` when left out */
	agentId: Schema.optional(Schema.String),
	/**
	 * puts the cursor in the field when it appears: a screen whose only job is to write, a chat as it
	 * opens. On a touch screen it waits for a tap, so the keyboard doesn't cover what just opened.
	 */
	autoFocus: Schema.optional(Schema.Boolean),
	/** the field's accessible name: "Message the agent" */
	label: Schema.String,
	/** hint text in the empty field; "Write a message…" when left out */
	placeholder: Schema.optional(Schema.String),
	/** the agent is working: sending queues the message */
	busy: Schema.optional(Schema.Boolean),
	/** the agent is running a reply: with nothing written, the send button is Stop */
	running: Schema.optional(Schema.Boolean),
	/** why the person can't send right now ("You've used this week's limit"), or null */
	disabledReason: Schema.optional(Schema.NullOr(Schema.String)),
	/** modes or models to pick from ("Agent", "Ask"); the first is the default, whenever they arrive, until one is picked */
	modes: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String }))),
	/** let the person attach files */
	attachments: Schema.optional(Schema.Boolean),
	/** with `attachments`: files dropped or pasted anywhere on the page attach here, as in a chat that is the whole page */
	dropAnywhere: Schema.optional(Schema.Boolean),
	/**
	 * with `attachments`: each file's upload, by the id `Attached.added` gave it. Send waits until
	 * every file is stored; one that failed shows why, with Retry (`RequestedRetryUpload`) and Remove.
	 * Leave out when files go with the message.
	 */
	uploads: Schema.optional(Schema.Array(ComposerUpload)),
	/** who "@" offers: the channel's members and agents */
	mentionables: Schema.optional(Schema.Array(Actor)),
	/** files "@" offers too, by path ("src/app/routes.ts"): a coding agent's repository; `Sent.paths` names the ones used */
	paths: Schema.optional(Schema.Array(Schema.String)),
	/** what "/" offers at the start of a message; `Sent.command` names the one used */
	commands: Schema.optional(Schema.Array(ComposerCommand)),
	/** what "#" offers: the channels a message can link to */
	channels: Schema.optional(Schema.Array(ComposerChannel)),
	/** Up in an empty field asks to edit the last message (`RequestedEditLast`) */
	editLast: Schema.optional(Schema.Boolean),
	/**
	 * What the person sent before, oldest first: Up in an empty field brings back the newest, again goes
	 * further back, Down comes forward to an empty field. A phone lists them instead. Wins over `editLast`.
	 */
	history: Schema.optional(Schema.Array(Schema.String)),
	/** ":" offers emoji by name, and a known name closed by its colon (":tada:") becomes its emoji */
	emoji: Schema.optional(Schema.Boolean),
	/** the text the field starts with: the draft the app kept from `RequestedDraft`. A later one fills the field until something is typed. */
	initialDraft: Schema.optional(Schema.String),
	/**
	 * where the composer keeps its own draft, under this key: what's typed comes back after a reload,
	 * into an empty field, and is let go of once sent. Name the place and the person
	 * ("ada@acme.com:channel:c1"), so no draft shows in another place or to another person. The
	 * browser keeps it in the tab's session storage (`KeptDrafts`); a host that provides no store keeps
	 * nothing. `initialDraft`, when it has words, comes first.
	 */
	draftKey: Schema.optional(Schema.String),
	/** a new value puts the caret in the field: after an edit that Up opened closes, say */
	focusRequest: Schema.optional(Schema.String),
	/** messages handed back, like the queue a Stop dropped: each new `id` puts its text ahead of what's typed */
	returned: Schema.optional(Schema.Struct({ id: Schema.String, text: Schema.String })),
	/** in a thread: the label of a checkbox that sends the reply to the channel too, "Also send to #general" */
	broadcast: Schema.optional(Schema.String),
	/** when a message can go later: Send gets a menu beside it with these and "Custom time…" (`RequestedSchedule`) */
	schedule: Schema.optional(Schema.Array(ComposerSchedule)),
	/**
	 * words quoted from the conversation, as Markdown: chips above the field, each with Remove
	 * (`RequestedRemoveQuote`), sent ahead of the message (`withQuotes`). A quote alone can be sent.
	 */
	quotes: Schema.optional(Schema.Array(Schema.String)),
	/** an "Aa" button that shows a formatting toolbar; Mod+B, Mod+I, Mod+Shift+X and Mod+Shift+C work either way */
	formatting: Schema.optional(Schema.Boolean),
	/** workflows and forms a lightning-bolt menu offers (`PickedShortcut`) */
	shortcuts: Schema.optional(Schema.Array(ComposerShortcut)),
	/** show the keyboard hints beside the send button (on by default where there's room) */
	hints: Schema.optional(Schema.Boolean),
	/**
	 * the key that sends: Enter (a chat), or Mod+Enter where messages run to paragraphs (an email, a
	 * support reply), so Enter starts a new line; Enter by default
	 */
	send: Schema.optional(Schema.Literals(["enter", "mod+enter"])),
	/** on a phone: at rest the composer is one line beside Send, and its tools show once the field has focus or text */
	collapsible: Schema.optional(Schema.Boolean),
	/** what the send button says, as words in place of the arrow: "Save" where the composer edits a text */
	submitLabel: Schema.optional(Schema.String),
	/**
	 * with `outcome`: a send made while the browser is offline waits, and goes by itself, once, when
	 * the browser is back. Without it, a send goes out whatever the connection is
	 */
	keepsSending: Schema.optional(Schema.Boolean),
	/**
	 * The app's answer to the latest send (`RequestedSend.request`). With it, the box empties the
	 * moment a message is sent and takes the next words at once; one message is on its way at a time,
	 * and a send made meanwhile waits behind it. Pass null on the first mount. A refusal puts the
	 * words back in an empty box, or offers to (with "Put it back") once other words were written.
	 */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type ComposerProps = typeof ComposerProps.Type

// --- the logic ---------------------------------------------------------------------------------------

const ComposerDefinition = /* @__PURE__ */ Component.define({
	name: "Composer",
	props: ComposerProps,
	model: ComposerModel,
	message: ComposerMessage,
	events: ComposerEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, theme: themeSource },
	/** `tools`: controls beside the attach button, such as a model picker, a mic or a context meter */
	slots: ["tools"],
	restore: (model, props) => {
		const { submission } = model
		const send = submission?.send
		const answered = props.outcome !== undefined
		// Back doesn't bring back a send on its way: nothing here would answer it, and the app heard it
		// already. What waited behind it was never sent, and goes back in the box, before what was written
		// since; so does all of it once the app no longer answers sends
		const unsent = !answered && send?._tag === "Waiting" ? [send.message, ...send.queued] : send?._tag === "Sending" ? send.queued : []
		const back = joined(unsent)
		return {
			...model,
			draft: [back.words, model.draft].filter((words) => words !== "").join("\n\n"),
			// object URLs don't outlive the page
			files: [...back.files, ...model.files].map((file) => ({ ...file, preview: null })),
			dropping: false,
			submission: !answered
				? undefined
				: submission === undefined
					? initializeSubmission()
					: send?._tag === "Sending" ? { ...submission, send: IDLE } : submission,
		}
	},
})

/** Whether `format` applies now: a known format, with nothing blocking. */
export const formatApplies = (model: ComposerModel, props: ComposerProps, format: string) =>
	ComposerFormat.literals.some((f) => f === format) && (props.disabledReason ?? null) === null

/** Markdown for `format` around `start`–`end`, with the same words selected after. */
const formatted = (format: string, start: number, end: number) => ComposerDefinition.update(($) => {
	const known = ComposerFormat.literals.find((f) => f === format)
	if (known === undefined || !formatApplies($.model, $.props, format)) return $.model
	const next = applyFormat($.model.draft, start, end, known)
	return drafted($.evolve({ draft: next.text, caret: next.start, end: next.end, mention: null }), $.props, next.text)
})

/** Nothing typed since the field opened: the draft is still the one the app gave it, and no message is on its way. */
const untouched = (model: ComposerModel) => model.draft === (model.seeded ?? "") && model.files.length === 0 && !isSending(model)

/** The draft kept under `key`, as `RestoredDraft`: "" for none. Nothing is read without a key. */
const restored = (key: string | undefined): ReadonlyArray<Command.Command<ComposerMessage>> =>
	key === undefined
		? []
		: [ReadKeptDraft.make({ key }).pipe(Command.map((text) => ComposerMessage.RestoredDraft({ key, text: text ?? "" })))]
/** Keeping `text` under `key`: the latest words replace the ones still waiting. Nothing is kept without a key. */
const keeping = (key: string | undefined, text: string): ReadonlyArray<Command.Command<Component.Noop>> => key === undefined ? [] : [KeepKeptDraft.make({ key, text })]
/**
 * `step`, with the field now holding `text`: the app hears of it (`RequestedDraft`), and a composer
 * with a `draftKey` keeps it there once the words rest; no words lets the draft go at once.
 */
const drafted = <L>(step: Component.Step<ComposerModel, ComposerMessage, typeof ComposerEvents.Type, never, L>, props: ComposerProps, text: string) =>
	step.emit(ComposerEvents.RequestedDraft({ text })).run(...keeping(props.draftKey, text))

/** A message ends with what's in the field emptied: words, files and the broadcast choice. */
const emptied = { draft: "", caret: null, end: null, files: [], broadcast: false, recall: null }

/** The box's words and files as a message to send, and what `RequestedSend` says of it, fixed as it was sent. */
const outgoingOf = (model: ComposerModel, props: ComposerProps): Outgoing => {
	const { draft, files } = model
	// who and what the message names, and its command, come from what the person typed, not what they quoted
	const typed = draft.trim()
	const mentions = props.mentionables === undefined ? undefined : [...mentionsIn(typed, props.mentionables)]
	const paths = props.paths === undefined ? undefined : [...pathsIn(typed, props.paths)]
	const command = commandIn(typed, props.commands ?? [])
	return {
		words: draft,
		files,
		sent: {
			text: withQuotes(props.quotes ?? [], typed),
			mode: modeOf(model, props),
			...(mentions === undefined ? {} : { mentions }),
			...(paths === undefined ? {} : { paths }),
			...(files.length === 0 ? {} : { files }),
			...(command === undefined ? {} : { command }),
			...(props.broadcast === undefined ? {} : { broadcast: model.broadcast === true }),
		},
	}
}

/** What the app hears as `message` goes: whether the agent is busy is said then, not when it was written. */
const sentOf = (message: Outgoing, busy: boolean) => ({ ...message.sent, queued: busy })

/** Messages put back together, in order: their words joined by blank lines, their files in turn. */
const joined = (messages: ReadonlyArray<Pick<Outgoing, "words" | "files">>) => ({
	words: messages.map((message) => message.words.trim()).filter((words) => words !== "").join("\n\n"),
	files: messages.flatMap((message) => message.files),
})

/** The files a message on its way, held back or offered again still needs, though the box no longer shows them. */
const retained = (send: Send | undefined): ReadonlyArray<string> =>
	(send?._tag === "Sending" || send?._tag === "Waiting" ? [send.message, ...send.queued].flatMap((message) => message.files)
	: send?._tag === "Offered" ? send.files
	: []).map((file) => file.id)

/** What the app hears when the attachments are `files` now. */
export const attached = (model: Pick<ComposerModel, "submission">, files: ReadonlyArray<ComposerFile>, added: ReadonlyArray<{ readonly id: string; readonly file: File }> = []) => {
	const needed = retained(model.submission?.send)
	return ComposerEvents.RequestedAttach({ names: files.map((file) => file.name), files, added, ...(needed.length === 0 ? {} : { retained: needed }) })
}

/** `message` on its way under the next request, `queued` behind it, and what the app hears of it now. */
const dispatched = (submission: ComposerSubmission, message: Outgoing, queued: ReadonlyArray<Outgoing>, busy: boolean) => {
	const request = `${submission.nonce}.${submission.sequence}`
	return {
		sequence: submission.sequence + 1,
		send: { _tag: "Sending", request, message, queued } as Send,
		heard: ComposerEvents.RequestedSend({ ...sentOf(message, busy), request }),
	}
}

/** Written with the browser offline (`keepsSending`): the message waits here, those after it behind it, until the browser is back. */
const waiting = (message: Outgoing, queued: ReadonlyArray<Outgoing>): Send => ({ _tag: "Waiting", message, queued })

/** The message `at` steps back from the newest in `history`. */
export const recalled = (history: ReadonlyArray<string>, at: number): string | undefined => history[history.length - 1 - at]

/** Whether the field still holds the `history` message it brought back, untouched: Up and Down keep stepping. */
export const recalling = (model: Pick<ComposerModel, "recall" | "draft">, history: ReadonlyArray<string> | undefined): boolean =>
	model.recall != null && history !== undefined && recalled(history, model.recall) === model.draft

/** Where Up (further back) or Down (forward, to an empty field) goes from `at`; null is the empty field. */
export const stepRecall = (at: number | null, direction: "up" | "down", total: number): number | null =>
	total === 0 ? null : direction === "up" ? (at === null ? 0 : Math.min(total - 1, at + 1)) : at === null || at === 0 ? null : at - 1

/** The words of a message on its way or waiting, as its line shows them: its words, or its files' names when it was files alone. */
export const shownWords = (message: Pick<Outgoing, "words" | "files">): string =>
	message.words.trim() === "" ? message.files.map((file) => file.name).join(", ") : message.words.trim()

/**
 * The composer with no view. Hosts finish it with their own (`Html.component(ComposerLogic)`,
 * `OpenTui.component(ComposerLogic)`, `Native.component(ComposerLogic)`), and a `Story` tests every rule here with no host at all.
 * Keys arrive by name ("ArrowDown", "Enter", "Escape"), whatever the host calls them.
 */
export const ComposerLogic = ComposerDefinition.logic({
	// the words the app gives come first; else the draft kept under `draftKey` fills the field, once read
	init: ($) => {
		const model = {
			draft: $.props.initialDraft ?? "",
			seeded: $.props.initialDraft ?? "",
			caret: null,
			mode: $.props.modes?.[0]?.id ?? null,
			files: [],
			mention: 0,
			submission: $.props.outcome === undefined ? undefined : initializeSubmission(),
		}
		return ($.props.initialDraft ?? "") !== "" ? model : $.set(model).run(...restored($.props.draftKey))
	},
	// a new key (the person became known) reads the draft kept under it
	onPropsChange: (props, previous) => props.draftKey !== previous.draftKey && props.draftKey !== undefined ? ComposerMessage.ChangedDraftKey() : undefined,
	subscriptions: ($) => {
		const outcome = $.props.outcome
		const initial = $.props.initialDraft
		const returned = $.props.returned
		const send = $.model.submission?.send
		return [
			// a draft that arrives after the field opened (saved on the way out, fetched again) fills it,
			// unless the person already typed
			initial !== undefined && initial !== ($.model.seeded ?? "") && untouched($.model) &&
				Subscription.make("composer-initial-draft", initial, () => Stream.make(ComposerMessage.ChangedInitialDraft({ text: initial }))),
			returned !== undefined && returned.id !== $.model.returned &&
				Subscription.make("composer-returned", returned.id, () => Stream.make(ComposerMessage.ReceivedReturned(returned))),
			$.props.focusRequest !== undefined &&
				Subscription.make("composer-focus-request", $.props.focusRequest, (request) => Stream.make(ComposerMessage.ReceivedFocusRequest({ request }))),
			outcome != null && outcome._tag !== "Pending" && send?._tag === "Sending" && outcome.request === send.request &&
				Subscription.make("composer-submission", outcome.request, () =>
					Stream.make(ComposerMessage.SettledSubmission({ outcome })),
				),
		]
	},
	update: {
		// the host puts the caret back: the browser's view focuses the field
		ReceivedFocusRequest: ($) => $.model,
		ReceivedReturned: ($, { id, text }) => {
			if (id === $.model.returned) return $.model
			const draft = $.model.draft.trim() === "" ? text : `${text}\n\n${$.model.draft}`
			return drafted($.evolve({ draft, returned: id, caret: null, end: null }), $.props, draft)
		},
		ChangedInitialDraft: ($, { text }) => (untouched($.model) ? $.evolve({ draft: text, seeded: text, caret: null, end: null }) : $.model),
		// a kept draft fills only a field nothing was typed in yet, and only while its key is the one in hand
		RestoredDraft: ($, { key, text }) => text === "" || key !== $.props.draftKey || $.model.draft !== "" ? $.model : $.evolve({ draft: text, caret: null, end: null }),
		// the key changed: the draft kept under the new one is read, into an empty field
		ChangedDraftKey: ($) => ($.props.draftKey === undefined || $.model.draft !== "" ? $.model : $.run(...restored($.props.draftKey))),
		// while a message is on its way the box is open: what's typed is the next one
		UpdatedDraft: ($, { text, caret, end }) => {
			// ":tada:" typed whole is 🎉, as a pick from the list is
			const closed = $.props.emoji === true && (end ?? caret) === caret ? closedEmoji(text, caret) : null
			const next = closed ?? { text, caret: caret ?? null }
			return drafted($.evolve({ draft: next.text, caret: next.caret, end: closed?.caret ?? end ?? next.caret, mention: 0 }), $.props, next.text)
		},
		ClickedFormatting: ($) => $.evolve({ formatting: $.model.formatting !== true }),
		ClickedFormat: ($, { format }) =>
			$.combine(formatted(format, $.model.caret ?? $.model.draft.length, $.model.end ?? $.model.caret ?? $.model.draft.length)),
		PressedFormatKey: ($, { format, start, end }) =>
			$.combine(formatted(format, start ?? $.model.caret ?? $.model.draft.length, end ?? start ?? $.model.end ?? $.model.draft.length)),
		PickedScheduleMenu: ($, { value }) => {
			if ($.props.schedule === undefined || !canSubmit($.model, $.props)) return $.model
			const text = $.model.draft.trim()
			const mentions = $.props.mentionables === undefined ? undefined : [...mentionsIn(text, $.props.mentionables)]
			return drafted(
				$.evolve(emptied).emit(ComposerEvents.RequestedSchedule({ preset: value, text, ...(mentions === undefined ? {} : { mentions }) })),
				$.props,
				"",
			)
		},
		PickedShortcutMenu: ($, { value }) =>
			($.props.shortcuts ?? []).some((s) => s.id === value) ? $.emit(ComposerEvents.RequestedPickShortcut({ id: value })) : $.model,
		PressedRecallKey: ($, { direction }) => {
			const history = $.props.history ?? []
			const holding = recalling($.model, history)
			if (!holding && !(direction === "up" && $.model.draft === "")) return $.model
			const at = stepRecall(holding ? $.model.recall ?? null : null, direction, history.length)
			const draft = at === null ? "" : recalled(history, at) ?? ""
			return drafted($.evolve({ draft, recall: at, caret: draft.length, end: draft.length, mention: null }), $.props, draft)
		},
		PickedRecall: ($, { at }) => {
			const draft = recalled($.props.history ?? [], at)
			if (draft === undefined) return $.model
			return drafted($.evolve({ draft, recall: at, caret: draft.length, end: draft.length, mention: null }), $.props, draft)
		},
		PressedEditLastKey: ($) => ($.model.draft === "" ? $.emit(ComposerEvents.RequestedEditLast()) : $.model),
		ToggledBroadcast: ($, { checked }) => $.evolve({ broadcast: checked }),
		PickedPath: ($, { path }) => {
			if (!($.props.paths ?? []).includes(path)) return $.model
			const next = insertMention($.model.draft, $.model.caret, pathActor(path))
			return drafted($.evolve({ draft: next.text, caret: next.caret, mention: 0 }), $.props, next.text)
		},
		PickedChannel: ($, { name }) => {
			const next = insertChannel($.model.draft, $.model.caret, name)
			return drafted($.evolve({ draft: next.text, caret: next.caret, mention: 0 }), $.props, next.text)
		},
		PickedEmoji: ($, { emoji }) => {
			const next = insertEmoji($.model.draft, $.model.caret, emoji)
			return drafted($.evolve({ draft: next.text, caret: next.caret, mention: 0 }), $.props, next.text)
		},
		MovedCaret: ($, { caret, end }) =>
			$.model.caret === caret && ($.model.end ?? caret) === (end ?? caret) ? $.model : $.evolve({ caret, end: end ?? caret }),
		ChangedMode: ($, { mode }) => $.evolve({ mode }),
		PressedMentionKey: ($, { key }) => {
			const choices = typeahead($.model, $.props)
			if (choices === null) return $.model
			const count = choices.items.length
			const index = Math.min($.model.mention ?? 0, count - 1)
			if (key === "ArrowDown" || key === "ArrowUp") {
				return $.evolve({ mention: (index + (key === "ArrowDown" ? 1 : -1) + count) % count })
			}
			if (key === "Escape") return $.evolve({ mention: null })
			const next = pickChoice($.model, choices, index)
			return drafted($.evolve({ draft: next.text, caret: next.caret, mention: 0 }), $.props, next.text)
		},
		PickedCommand: ($, { name }) => {
			const command = ($.props.commands ?? []).find((c) => c.name === name)
			if (command === undefined) return $.model
			const next = insertCommand($.model.draft, $.model.caret, command)
			return $.evolve({ draft: next.text, caret: next.caret, mention: 0 })
		},
		PressedStopKey: ($) => (showsStop($.model, $.props) ? $.emit(ComposerEvents.RequestedStop()) : $.model),
		PressedConfirmKey: ($) => (hasContent($.model) ? $.model : $.emit(ComposerEvents.RequestedConfirm())),
		PickedMention: ($, { actor }) => {
			const who = ($.props.mentionables ?? []).find((a) => a.id === actor)
			if (who === undefined) return $.model
			const next = insertMention($.model.draft, $.model.caret, who)
			return $.evolve({ draft: next.text, caret: next.caret, mention: 0 })
		},
		ClickedRetryFile: ($, { id }) => {
			const file = $.model.files.find((f) => f.id === id)
			return file !== undefined && fileUpload(file, $.props)._tag === "Failed" ? $.emit(ComposerEvents.RequestedRetryUpload({ id })) : $.model
		},
		ClickedRemoveQuote: ($, { index }) => (index < ($.props.quotes ?? []).length ? $.emit(ComposerEvents.RequestedRemoveQuote({ index })) : $.model),
		ClickedStop: ($) => ($.props.running === true ? $.emit(ComposerEvents.RequestedStop()) : $.model),
		// The field is controlled and messages arrive in order, so every key typed before Enter or Send
		// is in the draft by now, however slowly the device delivers them
		SubmittedDraft: ($) => {
			if (!canSubmit($.model, $.props)) return $.model
			const { submission } = $.model
			const message = outgoingOf($.model, $.props)
			if (submission === undefined) {
				return drafted($.evolve(emptied).emit(ComposerEvents.RequestedSend(sentOf(message, $.props.busy === true))), $.props, "")
			}
			const send = submission.send
			// one message on its way at a time: this one waits behind it, in order
			if (send._tag === "Sending" || send._tag === "Waiting") {
				return drafted($.evolve({ ...emptied, submission: { ...submission, send: { ...send, queued: [...send.queued, message] } } }), $.props, "")
			}
			// written with the browser offline (`keepsSending`): it waits, and goes by itself once the browser is back
			const go = $.props.keepsSending === true && $.model.online === false ? undefined : dispatched(submission, message, [], $.props.busy === true)
			// the box empties at once and takes the next words; the words sent stay with the send, to put back
			const next = $.evolve({
				...emptied,
				submission: { ...submission, sequence: go?.sequence ?? submission.sequence, send: go?.send ?? waiting(message, []) },
			})
			return drafted(go === undefined ? next : next.emit(go.heard), $.props, "")
		},
		SettledSubmission: ($, { outcome }) => {
			const { submission } = $.model
			const send = submission?.send
			if (outcome._tag === "Pending" || submission === undefined || send?._tag !== "Sending" || send.request !== outcome.request) return $.model
			const why = refusalOf(outcome)
			if (why === null) {
				// taken: the first waiting behind it goes next, the rest still behind that one
				const [first, ...rest] = send.queued
				if (first === undefined) return $.evolve({ submission: { ...submission, send: IDLE } })
				if ($.props.keepsSending === true && $.model.online === false) {
					return $.evolve({ submission: { ...submission, send: waiting(first, rest) } })
				}
				const go = dispatched(submission, first, rest, $.props.busy === true)
				return $.evolve({ submission: { ...submission, sequence: go.sequence, send: go.send } }).emit(go.heard)
			}
			// refused: it and all that waited behind it, in order; back in the box if nothing was written
			// since, else offered beside what was
			const back = joined([send.message, ...send.queued])
			if (hasContent($.model)) {
				return $.evolve({ submission: { ...submission, send: { _tag: "Offered", ...back, why } } })
			}
			const put = drafted(
				$.evolve({ ...emptied, draft: back.words, files: back.files, submission: { ...submission, send: { _tag: "PutBack", why } } }),
				$.props,
				back.words,
			)
			return back.files.length === 0
				? put
				: put.emit(attached({}, back.files))
		},
		// refused words offered beside newer ones go back before them, on a line of their own: neither is lost
		ClickedPutBack: ($) => {
			const { submission } = $.model
			if (submission === undefined || submission.send._tag !== "Offered") return $.model
			const { words, files } = submission.send
			const draft = $.model.draft === "" ? words : `${words}\n${$.model.draft}`
			const all = [...files, ...$.model.files]
			const back = drafted($.evolve({ draft, caret: words.length, end: words.length, files: all, submission: { ...submission, send: IDLE } }), $.props, draft)
			return files.length === 0
				? back
				: back.emit(attached({}, all))
		},
		// the browser came back: what was written offline goes now, the first of it, the rest still behind
		ChangedConnection: ($, { online }) => {
			const { submission } = $.model
			const send = submission?.send
			if (!online || submission === undefined || send?._tag !== "Waiting") return $.evolve({ online })
			const go = dispatched(submission, send.message, send.queued, $.props.busy === true)
			return $.evolve({ online, submission: { ...submission, sequence: go.sequence, send: go.send } }).emit(go.heard)
		},
	},
})
