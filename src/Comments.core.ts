import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Actor } from "./domain/Actor.ts"
import { CommentThread } from "./domain/Comment.ts"
import { Outcome, outcomeFor } from "./domain/Outcome.ts"
import { allows, Can } from "./domain/Permission.ts"
import { insertMention, mentionMatches, mentionQuery, mentionsIn } from "./Mention.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { localeSource } from "./locale/key.ts"
import { MenuEntry } from "./Menu.core.ts"
import { themeSource } from "./theme/key.ts"

// The comments' core: threads, drafts and "@" mentions, posting, editing and deleting as requests
// shown at once, resolving, reactions and folded replies. It runs on any host. The browser draws it
// with Markdown and keyboard focus (./Comments.ts); a phone as cards with sheets (./native/Comments.ts).

/** What the reader may do: post and reply, resolve and reopen threads, react. All three when left out. */
export const CommentsCan = Can(["comment", "resolve", "react"])
export type CommentsCan = typeof CommentsCan.Type

export { CommentThread } from "./domain/Comment.ts"

export const CommentsProps = /* @__PURE__ */ Schema.Struct({
	/** what the comments are on, for screen readers and agents: "Comments on ENG-12" */
	label: Schema.String,
	/** this list's id for agents, unique on the page; `comments:<label>` by default */
	agentId: Schema.optional(Schema.String),
	/** the threads to show, each with its comments in order */
	threads: Schema.Array(CommentThread),
	/** who can be mentioned: people and agents */
	mentionables: Schema.optional(Schema.Array(Actor)),
	/** the reader, for the optimistic comment */
	me: Actor,
	/** what the reader may do; every action when left out */
	can: Schema.optional(CommentsCan),
	/** why the reader can't comment ("You can view this page, not comment"); hides the boxes */
	cannotComment: Schema.optional(Schema.String),
	/**
	 * where resolved threads go: "fold" keeps each in its place as one line (who took part, the
	 * summary) that opens again; "hide" moves them behind "Show N resolved" at the end. "fold" by default
	 */
	resolved: Schema.optional(Schema.Literals(["fold", "hide"])),
	/** a box for a new thread at the end; true by default (one running thread, as an issue has) */
	newThread: Schema.optional(Schema.Boolean),
	/** the text a new discussion is about, such as the selection, quoted above its box */
	quote: Schema.optional(Schema.String),
	/** what shows when there's no open discussion; an empty string shows nothing */
	empty: Schema.optional(Schema.String),
	/** a thread longer than this folds its middle replies behind "Show N more replies"; 6 by default */
	fold: Schema.optional(Schema.Number),
	/** the app's answer to each RequestedPost, RequestedEdit and RequestedDelete, by its request id */
	outcomes: Schema.optional(Schema.Array(Outcome)),
	/** now, as an ISO timestamp, for "5 minutes ago"; absolute dates when absent */
	now: Schema.optional(Schema.String),
	/** the locale numbers and dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
	/** the time zone times are shown in; the reader's when left out */
	timeZone: Schema.optional(Schema.String),
	/** ⌘ on a Mac, Ctrl elsewhere, for the keycaps; true by default */
	mac: Schema.optional(Schema.Boolean),
	/**
	 * the boxes are the kit's editor (lists, quotes, code, "@" chips), loaded with the first box; a
	 * plain text box stands in until it arrives. False keeps the plain box. True by default
	 */
	rich: Schema.optional(Schema.Boolean),
	/**
	 * each comment's "…" menu: "Copy link", "New issue from comment". A pick asks for
	 * `RequestedAction` with its value, the comment and its thread. No menu when left out
	 */
	more: Schema.optional(Schema.Array(MenuEntry)),
})
export type CommentsProps = typeof CommentsProps.Type

/** The box for a new thread, among the drafts keyed by thread id. */
export const NEW = ":new"

const Pending = /* @__PURE__ */ Schema.Struct({ request: Schema.String, thread: Schema.String, body: Schema.String })
/** an edit (with its new body) or a delete (without one) the app hasn't answered for good */
const Change = /* @__PURE__ */ Schema.Struct({ request: Schema.String, comment: Schema.String, body: Schema.NullOr(Schema.String) })

export const CommentsModel = /* @__PURE__ */ Schema.Struct({
	nonce: Schema.String,
	seq: Schema.Number,
	/** a draft per box: a thread id, or ":new" */
	drafts: Schema.Record(Schema.String, Schema.String),
	/** where the caret is in each box, so a mention is read where the person is typing */
	carets: Schema.Record(Schema.String, Schema.Number),
	editing: Schema.NullOr(Schema.Struct({ comment: Schema.String, draft: Schema.String })),
	/** the box whose mention list is open, and the highlighted choice */
	mention: Schema.NullOr(Schema.Struct({ box: Schema.String, index: Schema.Number })),
	pending: Schema.Array(Pending),
	dismissed: Schema.Array(Schema.String),
	showResolved: Schema.Boolean,
	/** edits and deletes in flight or refused */
	changes: Schema.Array(Change),
	/** the comment whose delete is waiting for a yes */
	deleting: Schema.NullOr(Schema.String),
	/** the comment whose reaction picker is open */
	picker: Schema.NullOr(Schema.String),
	/** threads whose folded replies are showing */
	unfolded: Schema.Array(Schema.String),
	/** resolved threads the reader opened again to read */
	opened: Schema.optional(Schema.Array(Schema.String)),
	/** the box whose plain field had focus last: the editor that takes its place takes it, if nothing else has */
	focusedBox: Schema.optional(Schema.NullOr(Schema.String)),
	/** the comment whose box or confirm just closed: a host gives focus back to its Edit or Delete */
	returnFocus: Schema.optional(Schema.NullOr(Schema.String)),
})
export type CommentsModel = typeof CommentsModel.Type

export const CommentsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedDraft: { box: Schema.String, text: Schema.String, caret: Schema.optional(Schema.NullOr(Schema.Number)) },
	MovedCaret: { box: Schema.String, caret: Schema.NullOr(Schema.Number) },
	/** a plain field took focus */
	FocusedPlainBox: { box: Schema.String },
	/** the rich box's text, as Markdown; its editor offers its own mentions */
	WroteDraft: { box: Schema.String, text: Schema.String },
	PressedBoxKey: { box: Schema.String, key: Schema.String, mod: Schema.Boolean },
	PickedMention: { box: Schema.String, actor: Schema.String },
	PostedComment: { thread: Schema.NullOr(Schema.String), body: Schema.optional(Schema.String) },
	ClickedEdit: { comment: Schema.String },
	UpdatedEditDraft: { text: Schema.String },
	SavedEdit: {},
	CanceledEdit: {},
	EditedComment: { comment: Schema.String, body: Schema.String },
	ClickedDelete: { comment: Schema.String },
	ConfirmedDelete: { comment: Schema.String },
	CanceledDelete: {},
	ClickedResolve: { thread: Schema.String, resolved: Schema.Boolean },
	ClickedStop: { comment: Schema.String },
	ToggledResolved: {},
	/** a folded resolved thread opened or closed */
	ToggledThread: { thread: Schema.String },
	ClickedDismiss: { request: Schema.String },
	ClickedRetry: { request: Schema.String },
	ClickedEditAgain: { request: Schema.String },
	ClickedDismissChange: { request: Schema.String },
	PickedReaction: { comment: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	ToggledPicker: { comment: Schema.String, open: Schema.Boolean },
	ClickedShowReplies: { thread: Schema.String },
	/** an item of a comment's "…" menu */
	PickedMore: { comment: Schema.String, action: Schema.String },
})
export type CommentsMessage = typeof CommentsMessage.Type

export const CommentsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a new comment (thread null: a new thread); answer through `outcomes` with the same request */
	RequestedPost: {
		request: Schema.String,
		thread: Schema.NullOr(Schema.String),
		body: Schema.String,
		mentions: Schema.Array(Schema.String),
	},
	/** the person changed the text of their comment; answer through `outcomes` with the same request */
	RequestedEdit: { request: Schema.String, comment: Schema.String, body: Schema.String },
	/** the person deleted their comment; answer through `outcomes` with the same request */
	RequestedDelete: { request: Schema.String, comment: Schema.String },
	/** add the reader's reaction (on) or take it back; `toggleReaction` applies it optimistically */
	RequestedReaction: { comment: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	/** the person resolved the thread, or reopened it */
	RequestedResolve: { thread: Schema.String, resolved: Schema.Boolean },
	/** stop an agent's reply that is still streaming */
	RequestedStop: { comment: Schema.String },
	/** an item of a comment's "…" menu (`more`), for that comment in that thread */
	RequestedAction: { action: Schema.String, comment: Schema.String, thread: Schema.String },
})
export type CommentsEvents = typeof CommentsEvents.Type

// --- mentions ------------------------------------------------------------------------------------

export { insertMention, mentionMatches, mentionQuery, mentionsIn }

export const findComment = (props: CommentsProps, id: string) =>
	props.threads.flatMap((t) => t.comments).find((c) => c.id === id)

/** what the reader may do; everything when `can` is left out, and no posting with `cannotComment` */
export const may = (props: CommentsProps, action: CommentsCan[number]) =>
	(props.can === undefined || allows(props.can, action)) && (action !== "comment" || props.cannotComment === undefined)

/** The people who wrote in a thread, each once, in the order they joined it. */
export const participants = (thread: CommentThread): ReadonlyArray<string> => [...new Set(thread.comments.map((c) => c.actor.name))]

/** Whether a resolved thread shows folded to one line. */
export const isFolded = (props: CommentsProps, model: CommentsModel, thread: CommentThread) =>
	thread.resolved === true && props.resolved !== "hide" && !(model.opened ?? []).includes(thread.id)

export const livePending = (model: CommentsModel, outcomes: ReadonlyArray<Outcome> | undefined) =>
	model.pending.filter(
		(p) => !model.dismissed.includes(p.request) && outcomeFor(outcomes, p.request)?._tag !== "Accepted",
	)

const CommentsDefinition = /* @__PURE__ */ Component.define({
	name: "Comments",
	props: CommentsProps,
	model: CommentsModel,
	message: CommentsMessage,
	events: CommentsEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), mention: null, deleting: null, picker: null, focusedBox: null }),
})

/** The comments with no view: `Html.component(CommentsLogic)` and `Native.component(CommentsLogic)` draw it. */
export const CommentsLogic = CommentsDefinition.logic({
	init: () => ({
		nonce: makeRequestNonce(),
		seq: 0,
		drafts: {},
		carets: {},
		editing: null,
		mention: null,
		pending: [],
		dismissed: [],
		showResolved: false,
		changes: [],
		deleting: null,
		picker: null,
		unfolded: [],
		opened: [],
	}),
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const actors = props.mentionables ?? []
		// posts the app answered with a comment are done; refusals stay until dismissed
		const pending = model.pending
			.filter((p) => outcomeFor(props.outcomes, p.request)?._tag !== "Accepted")
			.slice(-20)
		const changes = model.changes.filter((c) => outcomeFor(props.outcomes, c.request)?._tag !== "Accepted").slice(-20)
		const nextRequest = () => `${model.nonce}.${model.seq}`

		/** an edit or a delete: shown at once, and kept until the app answers */
		const change = (comment: string, body: string | null) => {
			const request = nextRequest()
			return $.evolve({
				seq: model.seq + 1,
				editing: null,
				deleting: null,
				returnFocus: null,
				changes: [...changes.filter((c) => c.comment !== comment), { request, comment, body }],
			}).emit(
				body === null
					? CommentsEvents.RequestedDelete({ request, comment })
					: CommentsEvents.RequestedEdit({ request, comment, body }),
			)
		}

		/** `again`: the refused request this one replaces; the box keeps what's typed in it now */
		const post = (thread: string | null, text: string, again?: string) => {
			const body = text.trim()
			if (body === "" || !may(props, "comment")) return $.model
			if (thread !== null && !props.threads.some((t) => t.id === thread)) return $.model
			const request = nextRequest()
			const box = thread ?? NEW
			return $.evolve({
				seq: model.seq + 1,
				drafts: again === undefined ? { ...model.drafts, [box]: "" } : model.drafts,
				dismissed: again === undefined ? model.dismissed : [...model.dismissed.slice(-49), again],
				mention: null,
				pending: [...pending.filter((p) => p.request !== again), { request, thread: box, body }],
			}).emit(
				CommentsEvents.RequestedPost({ request, thread, body, mentions: mentionsIn(body, actors).map((a) => a.id) }),
			)
		}

		return CommentsMessage.match(message, {
			UpdatedDraft: ({ box, text, caret }) => {
				const at = caret ?? text.length
				const query = mentionQuery(text, at)
				const open = query !== null && mentionMatches(actors, query).length > 0
				return $.evolve({
					drafts: { ...model.drafts, [box]: text },
					carets: { ...model.carets, [box]: at },
					mention: open ? { box, index: model.mention?.box === box ? Math.min(model.mention.index, 5) : 0 } : null,
				})
			},
			FocusedPlainBox: ({ box }) => (model.focusedBox === box ? $.model : $.evolve({ focusedBox: box })),
			WroteDraft: ({ box, text }) =>
				$.evolve({ drafts: { ...model.drafts, [box]: text }, mention: model.mention?.box === box ? null : model.mention }),
			MovedCaret: ({ box, caret }) => {
				const draft = model.drafts[box] ?? ""
				const at = caret ?? draft.length
				if (model.carets[box] === at) return $.model
				const query = mentionQuery(draft, at)
				const open = query !== null && mentionMatches(actors, query).length > 0
				return $.evolve({
					carets: { ...model.carets, [box]: at },
					mention: open
						? { box, index: model.mention?.box === box ? model.mention.index : 0 }
						: model.mention?.box === box
							? null
							: model.mention,
				})
			},
			PressedBoxKey: ({ box, key, mod }) => {
				const draft = model.drafts[box] ?? ""
				const caret = model.carets[box]
				const query = mentionQuery(draft, caret)
				const matches = query === null ? [] : mentionMatches(actors, query)
				if (model.mention?.box === box && matches.length > 0) {
					if (key === "ArrowDown" || key === "ArrowUp") {
						const index = (model.mention.index + (key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length
						return $.evolve({ mention: { box, index } })
					}
					if (key === "Enter" || key === "Tab") {
						const actor = matches[Math.min(model.mention.index, matches.length - 1)]!
						const next = insertMention(draft, caret, actor)
						return $.evolve({
							drafts: { ...model.drafts, [box]: next.text },
							carets: { ...model.carets, [box]: next.caret },
							mention: null,
						})
					}
					if (key === "Escape") return $.evolve({ mention: null })
				}
				if (key === "Enter" && mod) return post(box === NEW ? null : box, draft)
				return $.model
			},
			PickedMention: ({ box, actor }) => {
				const who = actors.find((a) => a.id === actor)
				if (who === undefined) return $.model
				const next = insertMention(model.drafts[box] ?? "", model.carets[box], who)
				return $.evolve({
					drafts: { ...model.drafts, [box]: next.text },
					carets: { ...model.carets, [box]: next.caret },
					mention: null,
				})
			},
			PostedComment: ({ thread, body }) => post(thread, body ?? model.drafts[thread ?? NEW] ?? ""),
			ClickedEdit: ({ comment }) => {
				const found = findComment(props, comment)
				return found?.mine === true
					? $.evolve({ editing: { comment, draft: found.body }, deleting: null })
					: $.model
			},
			UpdatedEditDraft: ({ text }) =>
				model.editing === null ? $.model : $.evolve({ editing: { ...model.editing, draft: text } }),
			SavedEdit: () => {
				if (model.editing === null) return $.model
				const { comment, draft } = model.editing
				const body = draft.trim()
				const found = findComment(props, comment)
				return body === "" || found === undefined || body === found.body
					? $.evolve({ editing: null, returnFocus: comment })
					: change(comment, body)
			},
			CanceledEdit: () =>
				model.editing === null ? $.model : $.evolve({ editing: null, returnFocus: model.editing.comment }),
			EditedComment: ({ comment, body }) =>
				findComment(props, comment)?.mine === true && body.trim() !== "" ? change(comment, body.trim()) : $.model,
			ClickedDelete: ({ comment }) =>
				findComment(props, comment)?.mine === true
					? $.evolve({ deleting: comment, editing: null })
					: $.model,
			ConfirmedDelete: ({ comment }) => (findComment(props, comment)?.mine === true ? change(comment, null) : $.evolve({ deleting: null })),
			CanceledDelete: () =>
				model.deleting === null ? $.model : $.evolve({ deleting: null, returnFocus: model.deleting }),
			// a thread resolved folds; one reopened doesn't come back open when it's resolved again
			ClickedResolve: ({ thread, resolved }) =>
				may(props, "resolve") && props.threads.some((t) => t.id === thread && (t.resolved === true) !== resolved)
					? $.evolve({ opened: (model.opened ?? []).filter((id) => id !== thread) }).emit(CommentsEvents.RequestedResolve({ thread, resolved }))
					: $.model,
			ClickedStop: ({ comment }) =>
				findComment(props, comment)?.streaming === true ? $.emit(CommentsEvents.RequestedStop({ comment })) : $.model,
			ToggledResolved: () => $.evolve({ showResolved: !model.showResolved }),
			ToggledThread: ({ thread }) => {
				const opened = model.opened ?? []
				return $.evolve({ opened: opened.includes(thread) ? opened.filter((id) => id !== thread) : [...opened, thread] })
			},
			ClickedRetry: ({ request }) => {
				const refusedPost = model.pending.find((p) => p.request === request)
				if (refusedPost === undefined) return $.model
				return post(refusedPost.thread === NEW ? null : refusedPost.thread, refusedPost.body, request)
			},
			ClickedEditAgain: ({ request }) => {
				const refused = model.changes.find((c) => c.request === request)
				if (refused === undefined) return $.model
				const found = findComment(props, refused.comment)
				return $.evolve({
					changes: model.changes.filter((c) => c.request !== request),
					editing: refused.body === null || found === undefined ? null : { comment: refused.comment, draft: refused.body },
				})
			},
			ClickedDismissChange: ({ request }) => $.evolve({ changes: model.changes.filter((c) => c.request !== request) }),
			PickedReaction: ({ comment, emoji, on }) =>
				may(props, "react") && findComment(props, comment) !== undefined
					? $.evolve({ picker: null }).emit(CommentsEvents.RequestedReaction({ comment, emoji, on }))
					: $.model,
			ToggledPicker: ({ comment, open }) =>
				$.evolve({ picker: open ? comment : model.picker === comment ? null : model.picker }),
			ClickedShowReplies: ({ thread }) =>
				$.evolve({ unfolded: model.unfolded.includes(thread) ? model.unfolded : [...model.unfolded, thread] }),
			PickedMore: ({ comment, action }) => {
				const thread = props.threads.find((t) => t.comments.some((c) => c.id === comment))
				return thread === undefined ? $.model : $.emit(CommentsEvents.RequestedAction({ action, comment, thread: thread.id }))
			},
			ClickedDismiss: ({ request }) => {
				const refusedPost = model.pending.find((p) => p.request === request)
				return $.evolve({
					dismissed: [...model.dismissed.slice(-49), request],
					pending: pending.filter((p) => p.request !== request),
					// the refused text comes back to its box, so nothing typed is lost
					drafts:
						refusedPost === undefined || (model.drafts[refusedPost.thread] ?? "") !== ""
							? model.drafts
							: { ...model.drafts, [refusedPost.thread]: refusedPost.body },
				})
			},
		})
	},
})
