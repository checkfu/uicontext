import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Block, type BlockType, ensureLine, fromMarkdown, linkMentions, toMarkdown } from "./Blocks.ts"
import { Actor } from "./domain/Actor.ts"
import type { MentionOption } from "./Editor.core.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The box a comment is written in, on the kit's Editor: lists, quotes, code and bold as they're
// typed, and "@" offers the people and agents who can be mentioned. The comment stays Markdown, so
// the comments' core keeps its drafts, posts and mentions as they were ("@Name" in the text). The
// browser's is ./CommentEditor.ts, a phone's ./native/CommentEditor.ts; Comments loads either one
// with the first box it shows, and a plain text box stands in until it arrives.

/** What a comment can hold: no headings, tables or pictures. */
export const commentBlockTypes: ReadonlyArray<BlockType> = ["paragraph", "bulleted", "numbered", "todo", "quote", "code"]

export const CommentEditorProps = /* @__PURE__ */ Schema.Struct({
	/** unique on the page */
	id: Schema.String,
	/** the accessible name: "Reply…" */
	label: Schema.String,
	/** the comment so far, as Markdown */
	text: Schema.String,
	placeholder: Schema.optional(Schema.String),
	/** who "@" offers */
	mentionables: Schema.optional(Schema.Array(Actor)),
	/** no box around it: the text alone, at body size, as a create dialog's description */
	bare: Schema.optional(Schema.Boolean),
	/** take focus when it arrives, caret at the end, unless something else has it: the plain box it replaces had it */
	focus: Schema.optional(Schema.Boolean),
})
export type CommentEditorProps = typeof CommentEditorProps.Type

export const CommentEditorModel = /* @__PURE__ */ Schema.Struct({
	blocks: Schema.Array(Block),
	/** the Markdown `blocks` stand for: a `text` from the app that differs is someone else's */
	text: Schema.String,
	/** new blocks' ids count on from here, so each set of blocks from the app has its own */
	seq: Schema.Number,
})
export type CommentEditorModel = typeof CommentEditorModel.Type

export const CommentEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	EditedBlocks: { blocks: Schema.Array(Block) },
	ReceivedText: {},
	PressedPost: {},
})
export type CommentEditorMessage = typeof CommentEditorMessage.Type

export const CommentEditorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the comment's text changed, as Markdown */
	ChangedText: { text: Schema.String },
	/** Mod+Enter: post it */
	RequestedPost: {},
})
export type CommentEditorEvents = typeof CommentEditorEvents.Type

/** What "@" offers: each actor as a person or an agent, with no link, so the text reads "@Name". */
export const mentionOptionsOf = (actors: ReadonlyArray<Actor>): ReadonlyArray<MentionOption> =>
	actors.map((a) => ({ kind: a.kind === "person" ? "person" : "agent", id: a.id, label: a.name }))

/** A comment's Markdown as blocks, with each "@Name" a mention chip again; one empty line when there's none. */
export const commentBlocks = (text: string, actors: ReadonlyArray<Actor>, idPrefix: string): ReadonlyArray<Block> => {
	let n = 0
	const makeId = () => `${idPrefix}-${n++}`
	const refs = mentionOptionsOf(actors)
	const blocks = text.trim() === "" ? [] : fromMarkdown(text, makeId)
	return ensureLine(
		blocks.map((block) => (block.type === "code" ? block : { ...block, content: linkMentions(block.content, refs) })),
		makeId,
	)
}

/** The blocks as the comment's Markdown; an empty box is "". */
export const commentText = (blocks: ReadonlyArray<Block>) => {
	const text = toMarkdown(blocks)
	return text.trim() === "" ? "" : text
}

const fresh = (props: CommentEditorProps, seq: number) => ({
	blocks: commentBlocks(props.text, props.mentionables ?? [], `${props.id}.${seq}`),
	text: props.text,
	seq,
})

const CommentEditorDefinition = /* @__PURE__ */ Component.define({
	name: "CommentEditor",
	props: CommentEditorProps,
	model: CommentEditorModel,
	message: CommentEditorMessage,
	events: CommentEditorEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The box with no view: `Html.component(CommentEditorLogic)` and `Native.component(CommentEditorLogic)` draw it. */
export const CommentEditorLogic = /* @__PURE__ */ CommentEditorDefinition.logic({
	init: ($) => fresh($.props, 0),
	update: ($, message) =>
		CommentEditorMessage.match(message, {
			EditedBlocks: ({ blocks }) => {
				const text = commentText(blocks)
				const next = $.evolve({ blocks, text })
				return text === $.model.text ? next : next.emit(CommentEditorEvents.ChangedText({ text }))
			},
			// the app's text isn't what was typed here: it posted (and emptied the box) or put a refused comment back
			ReceivedText: () => ($.props.text === $.model.text ? $.model : $.evolve(fresh($.props, $.model.seq + 1))),
			PressedPost: () => $.emit(CommentEditorEvents.RequestedPost()),
		}),
	onPropsChange: (props, previous) => (props.text !== previous.text ? CommentEditorMessage.ReceivedText() : undefined),
})
