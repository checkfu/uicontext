import { Component, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { Avatar } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { timeText } from "./Activity.ts"
import { Actor } from "./Attribution.ts"
import { Prose } from "./Prose.ts"
import { makeRequestNonce } from "./RequestNonce.ts"

// K-COMMENTS: threaded comments on an object. Each thread is a discussion (a page's inline
// discussion has the text it's about); replies follow. Bodies are Markdown through Prose, and
// "@Name" mentions show as chips. Typing "@" in a box offers people and agents; mentioning an agent
// says it will start work when the comment posts. Posting is a request, as an edit is elsewhere in
// the kit: the comment shows at once, dimmed, and a refusal puts the draft back with the reason.
// Threads resolve and reopen; a person edits and deletes their own comments, and deleting is
// consequential. An agent's reply that is still streaming has a Stop.

export const Comment = Schema.Struct({
	id: Schema.String,
	by: Actor,
	/** Markdown */
	body: Schema.String,
	at: Schema.String,
	edited: Schema.optional(Schema.Boolean),
	/** the reader wrote it: they may edit and delete it */
	mine: Schema.optional(Schema.Boolean),
	/** an agent is still writing it */
	streaming: Schema.optional(Schema.Boolean),
	/** for an agent's comment: the person who asked ("for Ada") */
	onBehalfOf: Schema.optional(Actor),
})
export type Comment = typeof Comment.Type

export const CommentThread = Schema.Struct({
	id: Schema.String,
	/** the text the discussion is about, quoted above it */
	quote: Schema.optional(Schema.String),
	resolved: Schema.optional(Schema.Boolean),
	comments: Schema.Array(Comment),
})
export type CommentThread = typeof CommentThread.Type

export const PostOutcome = Schema.Struct({ request: Schema.String, refused: Schema.NullOr(Schema.String) })
export type PostOutcome = typeof PostOutcome.Type

export const CommentsProps = Schema.Struct({
	label: Schema.String,
	agentId: Schema.optional(Schema.String),
	threads: Schema.Array(CommentThread),
	/** who can be mentioned: people and agents */
	mentionables: Schema.optional(Schema.Array(Actor)),
	/** the reader, for the optimistic comment */
	me: Actor,
	/** why the reader can't comment ("You can view this page, not comment"); hides the boxes */
	cannotComment: Schema.optional(Schema.String),
	/** a box for a new thread at the end; true by default (one running thread, as an issue has) */
	newThread: Schema.optional(Schema.Boolean),
	outcomes: Schema.optional(Schema.Array(PostOutcome)),
	now: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type CommentsProps = typeof CommentsProps.Type

const NEW = ":new"

const Pending = Schema.Struct({ request: Schema.String, thread: Schema.String, body: Schema.String })

export const CommentsModel = Schema.Struct({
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
})
export type CommentsModel = typeof CommentsModel.Type

export const CommentsMessage = UiSchema.TaggedEnum({
	UpdatedDraft: { box: Schema.String, text: Schema.String, caret: Schema.optional(Schema.NullOr(Schema.Number)) },
	MovedCaret: { box: Schema.String, caret: Schema.NullOr(Schema.Number) },
	PressedBoxKey: { box: Schema.String, key: Schema.String, mod: Schema.Boolean },
	PickedMention: { box: Schema.String, actor: Schema.String },
	PostedComment: { thread: Schema.NullOr(Schema.String), body: Schema.optional(Schema.String) },
	ClickedEdit: { comment: Schema.String },
	UpdatedEditDraft: { text: Schema.String },
	SavedEdit: {},
	CanceledEdit: {},
	EditedComment: { comment: Schema.String, body: Schema.String },
	ClickedDelete: { comment: Schema.String },
	ClickedResolve: { thread: Schema.String, resolved: Schema.Boolean },
	ClickedStop: { comment: Schema.String },
	ToggledResolved: {},
	ClickedDismiss: { request: Schema.String },
})
export type CommentsMessage = typeof CommentsMessage.Type

export const CommentsEvents = UiSchema.TaggedEnum({
	/** a new comment (thread null: a new thread); answer through `outcomes` with the same request */
	RequestedPost: {
		request: Schema.String,
		thread: Schema.NullOr(Schema.String),
		body: Schema.String,
		mentions: Schema.Array(Schema.String),
	},
	RequestedEdit: { comment: Schema.String, body: Schema.String },
	RequestedDelete: { comment: Schema.String },
	RequestedResolve: { thread: Schema.String, resolved: Schema.Boolean },
	/** stop an agent's reply that is still streaming */
	RequestedStop: { comment: Schema.String },
})
export type CommentsEvents = typeof CommentsEvents.Type

// --- mentions ------------------------------------------------------------------------------------

const MENTION_BEFORE_CARET = /(?:^|\s)@([\p{L}\p{N}_.-]*)$/u

/** The "@query" just before the caret (the end of the draft when there's no caret), or null. */
export const mentionQuery = (draft: string, caret?: number | null): string | null =>
	MENTION_BEFORE_CARET.exec(draft.slice(0, caret ?? draft.length))?.[1] ?? null

export const mentionMatches = (actors: ReadonlyArray<Actor>, query: string) => {
	const q = query.toLowerCase()
	return actors
		.filter(
			(a) =>
				a.name
					.toLowerCase()
					.split(/\s+/u)
					.some((part) => part.startsWith(q)) || a.name.toLowerCase().startsWith(q),
		)
		.slice(0, 6)
}

/** The actors a body mentions by "@Name". */
export const mentionsIn = (body: string, actors: ReadonlyArray<Actor>) =>
	actors.filter((a) => body.includes(`@${a.name}`))

/** The draft with the "@query" before the caret replaced by the actor's name, and the caret after it. */
export const insertMention = (draft: string, caret: number | null | undefined, actor: Actor) => {
	const at = Math.min(caret ?? draft.length, draft.length)
	const before = draft.slice(0, at).replace(/@([\p{L}\p{N}_.-]*)$/u, `@${actor.name} `)
	const after = draft.slice(at)
	return { text: before + (after.startsWith(" ") ? after.slice(1) : after), caret: before.length }
}

const findComment = (props: CommentsProps, id: string) =>
	props.threads.flatMap((t) => t.comments).find((c) => c.id === id)

const livePending = (model: CommentsModel, outcomes: ReadonlyArray<PostOutcome> | undefined) =>
	model.pending.filter(
		(p) => !model.dismissed.includes(p.request) && outcomes?.find((o) => o.request === p.request)?.refused !== null,
	)

// --- the agent contract ----------------------------------------------------------------------------

const CommentsAgent = Agent.contract({
	component: "Comments",
	message: CommentsMessage,
	id: (props: CommentsProps) => props.agentId ?? `comments:${props.label}`,
	label: (_model: CommentsModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			threads: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					resolved: Schema.Boolean,
					quote: Schema.NullOr(Schema.String),
					comments: Schema.Array(
						Schema.Struct({
							id: Schema.String,
							by: Schema.String,
							agent: Schema.Boolean,
							body: Schema.String,
							mine: Schema.Boolean,
						}),
					),
				}),
			),
			mentionable: Schema.Array(Schema.Struct({ name: Schema.String, agent: Schema.Boolean })),
			cannotComment: Schema.NullOr(Schema.String),
			refused: Schema.Array(Schema.String),
		}),
		from: (model, props) => ({
			threads: props.threads.map((t) => ({
				id: t.id,
				resolved: t.resolved === true,
				quote: t.quote ?? null,
				comments: t.comments.slice(-8).map((c) => ({
					id: c.id,
					by: c.by.name,
					agent: c.by.kind !== "person",
					body: c.body.slice(0, 400),
					mine: c.mine === true,
				})),
			})),
			mentionable: (props.mentionables ?? []).map((a) => ({ name: a.name, agent: a.kind !== "person" })),
			cannotComment: props.cannotComment ?? null,
			refused: model.pending.flatMap((p) => {
				const refused = props.outcomes?.find((o) => o.request === p.request)?.refused
				return refused === null || refused === undefined || model.dismissed.includes(p.request) ? [] : [refused]
			}),
		}),
	},
	actions: {
		PostedComment: {
			description:
				'Post a comment: thread id to reply, or null for a new thread. Mention with "@Name" (see mentionable); mentioning an agent starts its work',
			enabled: (_model, props) => props.cannotComment === undefined,
			check: (_model, props, message: { readonly thread: string | null; readonly body?: string }) =>
				(message.body ?? "").trim() === ""
					? "Write something to post."
					: message.thread !== null && !props.threads.some((t) => t.id === message.thread)
						? `There's no thread ${message.thread}.`
						: undefined,
			settled: (model, props, message: { readonly body?: string }) =>
				!livePending(model, props.outcomes).some(
					(p) =>
						p.body === (message.body ?? "").trim() &&
						props.outcomes?.find((o) => o.request === p.request) === undefined,
				),
		},
		EditedComment: {
			description: "Change the text of one of the reader's own comments",
			check: (_model, props, message: { readonly comment: string }) =>
				findComment(props, message.comment)?.mine === true ? undefined : "Only your own comments can be edited.",
		},
		ClickedDelete: {
			description: "Delete one of the reader's own comments",
			consequential: true,
			check: (_model, props, message: { readonly comment: string }) =>
				findComment(props, message.comment)?.mine === true ? undefined : "Only your own comments can be deleted.",
			targetOf: (_model, _props, message: { readonly comment: string }) => ({ comment: message.comment }),
		},
		ClickedResolve: {
			description: "Resolve a thread (resolved: true) or reopen it (false)",
			enabled: (_model, props) => props.cannotComment === undefined && props.threads.length > 0,
			check: (_model, props, message: { readonly thread: string }) =>
				props.threads.some((t) => t.id === message.thread) ? undefined : `There's no thread ${message.thread}.`,
		},
		ClickedStop: {
			description: "Stop an agent's reply that is still being written",
			enabled: (_model, props) => props.threads.some((t) => t.comments.some((c) => c.streaming === true)),
		},
	},
})

// --- styles ----------------------------------------------------------------------------------------------

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.lg, color: color.fg, fontSize: font.base },
	thread: {
		display: "flex",
		flexDirection: "column",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		overflow: "hidden",
	},
	resolvedBar: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		paddingInline: space.xl,
		paddingBlock: space.sm,
		color: color.faint,
		fontSize: font.sm,
	},
	quote: {
		margin: 0,
		marginInline: space.xl,
		marginTop: space.lg,
		paddingInlineStart: space.md,
		borderInlineStartWidth: 2,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.lineStrong,
		color: color.muted,
		fontSize: font.sm,
		fontStyle: "italic",
	},
	comment: { display: "flex", gap: space.md, paddingInline: space.xl, paddingBlock: space.md },
	commentPending: { opacity: 0.55 },
	main: { display: "flex", flexDirection: "column", gap: space.xs, minWidth: 0, flexGrow: 1 },
	head: { display: "flex", alignItems: "center", gap: space.sm, minHeight: 22, fontSize: font.sm },
	name: { fontWeight: 600, color: color.fg },
	agentName: { color: color.agent },
	markSlot: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: 24,
		height: 24,
		borderRadius: radius.full,
		fontSize: font.xs,
	},
	meta: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	tools: {
		marginInlineStart: "auto",
		display: "flex",
		gap: space.xxs,
		// on hover of the comment (its marker), on keyboard focus, and always on touch screens
		opacity: { default: 0, ":focus-within": 1, [stylex.when.ancestor(":hover")]: 1, "@media (hover: none)": 1 },
	},
	tool: {
		height: 24,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: { default: color.muted, ":hover": color.fg },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 500,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	mention: {
		display: "inline-flex",
		alignItems: "center",
		paddingInline: space.xs,
		borderRadius: radius.sm,
		backgroundColor: color.selected,
		color: color.fg,
		fontWeight: 500,
	},
	mentionAgent: { backgroundColor: `color-mix(in srgb, ${color.agent} 14%, transparent)`, color: color.agent },
	box: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		paddingInline: space.xl,
		paddingBlock: space.lg,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		backgroundColor: color.panel,
	},
	boxAlone: {
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		boxShadow: shadow.sm,
	},
	textarea: {
		boxSizing: "border-box",
		width: "100%",
		minHeight: 36,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus": color.fg },
		borderRadius: radius.md,
		backgroundColor: color.panel,
		color: color.fg,
		font: "inherit",
		lineHeight: 1.5,
		resize: "none",
		fieldSizing: "content",
		maxHeight: 240,
		outline: { default: "none", ":focus": "2px solid transparent" },
		boxShadow: { default: "none", ":focus": `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)` },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		"::placeholder": { color: color.faint },
	},
	boxRow: { display: "flex", alignItems: "center", gap: space.sm, justifyContent: "flex-end" },
	hint: { marginInlineEnd: "auto", color: color.faint, fontSize: font.xs },
	agentHint: { color: color.agent },
	refusal: { display: "flex", alignItems: "center", gap: space.sm, color: color.danger, fontSize: font.sm },
	mentions: {
		display: "flex",
		flexDirection: "column",
		padding: space.xs,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: shadow.lg,
	},
	mentionOption: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		height: 32,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	mentionActive: { backgroundColor: color.selected },
	stop: { alignSelf: "flex-start" },
	caret: {
		display: "inline-block",
		width: 7,
		height: 14,
		marginInlineStart: space.xxs,
		verticalAlign: "text-bottom",
		backgroundColor: color.agent,
		animationName: stylex.keyframes({ "50%": { opacity: 0 } }),
		animationDuration: "1s",
		animationIterationCount: "infinite",
		"@media (prefers-reduced-motion: reduce)": { animationName: "none" },
	},
	toggle: {
		alignSelf: "flex-start",
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		cursor: "pointer",
	},
	note: { color: color.faint, fontSize: font.sm },
	live: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
})

const MARKS = { person: "", agent: "✦", routine: "↻", integration: "⇄", system: "⚙" } as const

const Box = Html.ref("Comments.box", "textarea")
const silent = () => Component.noop

export const Comments = Html.component({
	name: "Comments",
	props: CommentsProps,
	model: CommentsModel,
	message: CommentsMessage,
	events: CommentsEvents,
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), mention: null }),
}).make({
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
	}),
	subscriptions: ($) => [CommentsAgent($)],
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const actors = props.mentionables ?? []
		// posts the app answered with a comment are done; refusals stay until dismissed
		const pending = model.pending
			.filter((p) => props.outcomes?.find((o) => o.request === p.request)?.refused !== null)
			.slice(-20)

		const post = (thread: string | null, text: string) => {
			const body = text.trim()
			if (body === "" || props.cannotComment !== undefined) return $.model
			if (thread !== null && !props.threads.some((t) => t.id === thread)) return $.model
			const request = `${model.nonce}.${model.seq}`
			const box = thread ?? NEW
			return $.evolve({
				seq: model.seq + 1,
				drafts: { ...model.drafts, [box]: "" },
				mention: null,
				pending: [...pending, { request, thread: box, body }],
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
						}).run(HtmlCommand.select(Box.at(box), silent, { start: next.caret }))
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
					.run(HtmlCommand.focus(Box.at(box), silent))
					.run(HtmlCommand.select(Box.at(box), silent, { start: next.caret }))
			},
			PostedComment: ({ thread, body }) => post(thread, body ?? model.drafts[thread ?? NEW] ?? ""),
			ClickedEdit: ({ comment }) => {
				const found = findComment(props, comment)
				return found?.mine === true ? $.evolve({ editing: { comment, draft: found.body } }) : $.model
			},
			UpdatedEditDraft: ({ text }) =>
				model.editing === null ? $.model : $.evolve({ editing: { ...model.editing, draft: text } }),
			SavedEdit: () => {
				if (model.editing === null) return $.model
				const { comment, draft } = model.editing
				const body = draft.trim()
				const found = findComment(props, comment)
				return body === "" || found === undefined || body === found.body
					? $.evolve({ editing: null })
					: $.evolve({ editing: null }).emit(CommentsEvents.RequestedEdit({ comment, body }))
			},
			CanceledEdit: () => $.evolve({ editing: null }),
			EditedComment: ({ comment, body }) =>
				findComment(props, comment)?.mine === true && body.trim() !== ""
					? $.emit(CommentsEvents.RequestedEdit({ comment, body: body.trim() }))
					: $.model,
			ClickedDelete: ({ comment }) =>
				findComment(props, comment)?.mine === true ? $.emit(CommentsEvents.RequestedDelete({ comment })) : $.model,
			ClickedResolve: ({ thread, resolved }) =>
				props.threads.some((t) => t.id === thread && (t.resolved === true) !== resolved)
					? $.emit(CommentsEvents.RequestedResolve({ thread, resolved }))
					: $.model,
			ClickedStop: ({ comment }) =>
				findComment(props, comment)?.streaming === true ? $.emit(CommentsEvents.RequestedStop({ comment })) : $.model,
			ToggledResolved: () => $.evolve({ showResolved: !model.showResolved }),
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
	view: (h, model) => {
		const props = h.props
		const actors = props.mentionables ?? []
		const outcomeOf = (request: string) => props.outcomes?.find((o) => o.request === request)
		const shownPending = model.pending.filter(
			(p) => !model.dismissed.includes(p.request) && outcomeOf(p.request)?.refused !== null,
		)

		const bodyView = (text: string) =>
			Prose(h, text, {
				views: {
					Text: (hh, node) => {
						const value = node.value
						const named = actors.filter((a) => value.includes(`@${a.name}`))
						if (named.length === 0) return value
						const pattern = new RegExp(
							`(${named.map((a) => `@${a.name}`.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`)).join("|")})`,
							"u",
						)
						return hh.span.children(
							...value.split(pattern).map((part, i) => {
								const actor = named.find((a) => `@${a.name}` === part)
								return actor === undefined
									? part
									: hh.span
											.key(String(i))
											.attrs(sx(styles.mention, actor.kind !== "person" && styles.mentionAgent))
											.children(part)
							}),
						)
					},
				},
			})

		const commentView = (comment: Comment) => {
			const editing = model.editing?.comment === comment.id
			const agentLike = comment.by.kind !== "person"
			return h.article
				.key(comment.id)
				.attrs({ "aria-label": `${comment.by.name}'s comment`, ...sx(stylex.defaultMarker(), styles.comment) })
				.children(
					h.span
						.attrs({ "aria-hidden": "true", ...sx(styles.markSlot) })
						.children(
							agentLike
								? h.span.attrs(sx(styles.agentName)).children(MARKS[comment.by.kind])
								: Avatar(h, { id: comment.by.id, name: comment.by.name }, 24),
						),
					h.div.attrs(sx(styles.main)).children(
						h.div.attrs(sx(styles.head)).children(
							h.span.attrs(sx(styles.name, agentLike && styles.agentName)).children(comment.by.name),
							comment.onBehalfOf !== undefined &&
								h.span.attrs(sx(styles.meta)).children(`for ${comment.onBehalfOf.name}`),
							h.time
								.attrs({ datetime: comment.at, ...sx(styles.meta) })
								.children(timeText(comment.at, props.now, props.locale)),
							comment.edited === true && h.span.attrs(sx(styles.meta)).children("(edited)"),
							comment.mine === true &&
								!editing &&
								h.span.attrs(sx(styles.tools)).children(
									h.button
										.attrs({ type: "button", "aria-label": "Edit comment", ...sx(styles.tool) })
										.on("click", CommentsMessage.ClickedEdit({ comment: comment.id }))
										.children("Edit"),
									h.button
										.attrs({ type: "button", "aria-label": "Delete comment", ...sx(styles.tool) })
										.on("click", CommentsMessage.ClickedDelete({ comment: comment.id }))
										.children("Delete"),
								),
						),
						editing
							? h.form
									.attrs(sx(styles.main))
									.on("submit", CommentsMessage.SavedEdit())
									.children(
										h.textarea
											.attrs({ "aria-label": "Edit comment", rows: "2", ...sx(styles.textarea) })
											.value(model.editing!.draft)
											.on("input", ({ value }) => CommentsMessage.UpdatedEditDraft({ text: value }))
											.on(
												"keydown",
												({ key, ctrl, meta, composing }) =>
													!composing && key === "Escape"
														? CommentsMessage.CanceledEdit()
														: !composing && key === "Enter" && (ctrl || meta)
															? CommentsMessage.SavedEdit()
															: undefined,
												{ preventDefault: true },
											),
										h.div.attrs(sx(styles.boxRow)).children(
											h.button
												.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
												.on("click", CommentsMessage.CanceledEdit())
												.children("Cancel"),
											h.button
												.attrs({ type: "submit", ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
												.children("Save"),
										),
									)
							: h.div.children(
									bodyView(comment.body),
									comment.streaming === true && h.span.attrs({ "aria-label": "still writing", ...sx(styles.caret) }),
								),
						comment.streaming === true &&
							h.button
								.attrs({ type: "button", ...sx(styles.stop, ...buttonStyle({ size: "sm", emphasis: "outline" })) })
								.on("click", CommentsMessage.ClickedStop({ comment: comment.id }))
								.children("Stop"),
					),
				)
		}

		const boxView = (box: string, placeholder: string, alone: boolean) => {
			if (props.cannotComment !== undefined) return null
			const draft = model.drafts[box] ?? ""
			const query = mentionQuery(draft, model.carets[box])
			const matches = query === null || model.mention?.box !== box ? [] : mentionMatches(actors, query)
			const agents = mentionsIn(draft, actors).filter((a) => a.kind !== "person")
			const listId = h.id("mentions", box)
			const refused = model.pending
				.filter((p) => p.thread === box && !model.dismissed.includes(p.request))
				.flatMap((p) => {
					const sentence = outcomeOf(p.request)?.refused
					return sentence === null || sentence === undefined ? [] : [{ request: p.request, sentence }]
				})
			return h.form
				.key(`box:${box}`)
				.attrs(sx(styles.box, alone && styles.boxAlone))
				.on("submit", CommentsMessage.PostedComment({ thread: box === NEW ? null : box }))
				.children(
					...refused.map((r) =>
						h.div
							.key(r.request)
							.attrs({ role: "alert", ...sx(styles.refusal) })
							.children(
								h.span.children(`Not posted: ${r.sentence}`),
								h.button
									.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
									.on("click", CommentsMessage.ClickedDismiss({ request: r.request }))
									.children("Edit and retry"),
							),
					),
					h.textarea
						.ref(Box.at(box))
						.attrs({
							"aria-label": placeholder,
							placeholder,
							rows: "1",
							"aria-controls": matches.length > 0 ? listId : undefined,
							"aria-expanded": matches.length > 0 ? "true" : undefined,
							"aria-activedescendant":
								matches.length > 0 ? `${listId}-${Math.min(model.mention?.index ?? 0, matches.length - 1)}` : undefined,
							...sx(styles.textarea),
						})
						.value(draft)
						.on("input", ({ value, selectionStart }) =>
							CommentsMessage.UpdatedDraft({ box, text: value, caret: selectionStart }),
						)
						.on("selectionchange", ({ selectionStart }) => CommentsMessage.MovedCaret({ box, caret: selectionStart }))
						.on(
							"keydown",
							({ key, ctrl, meta, composing }) =>
								!composing && (
									(matches.length > 0 && ["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(key)) ||
									(key === "Enter" && (ctrl || meta))
								)
									? CommentsMessage.PressedBoxKey({ box, key, mod: ctrl || meta })
									: undefined,
							{ preventDefault: true },
						),
					matches.length > 0 &&
						h.div.attrs({ id: listId, role: "listbox", "aria-label": "Mention", ...sx(styles.mentions) }).children(
							...matches.map((a, i) =>
								h.button
									.key(a.id)
									.attrs({
										type: "button",
										id: `${listId}-${i}`,
										role: "option",
										tabindex: "-1",
										"aria-selected": String(i === model.mention?.index),
										...sx(styles.mentionOption, i === model.mention?.index && styles.mentionActive),
									})
									.on("click", CommentsMessage.PickedMention({ box, actor: a.id }))
									.children(
										a.kind === "person"
											? Avatar(h, { id: a.id, name: a.name }, 18)
											: h.span.attrs(sx(styles.agentName)).children(MARKS[a.kind]),
										a.name,
									),
							),
						),
					h.div.attrs(sx(styles.boxRow)).children(
						h.span
							.attrs(sx(styles.hint, agents.length > 0 && styles.agentHint))
							.children(
								agents.length > 0
									? `${agents.map((a) => a.name).join(" and ")} will start work when you post.`
									: "Markdown · @ to mention · Mod+Enter to post",
							),
						h.button
							.attrs({
								type: "submit",
								disabled: draft.trim() === "" ? "" : undefined,
								...sx(...buttonStyle({ size: "sm", tone: "primary" })),
							})
							.children(box === NEW ? "Comment" : "Reply"),
					),
				)
		}

		const pendingView = (p: { readonly request: string; readonly body: string }) =>
			h.article
				.key(p.request)
				.attrs({ "aria-busy": "true", "aria-label": "Posting", ...sx(styles.comment, styles.commentPending) })
				.children(
					Avatar(h, { id: props.me.id, name: props.me.name }, 24),
					h.div
						.attrs(sx(styles.main))
						.children(
							h.div
								.attrs(sx(styles.head))
								.children(
									h.span.attrs(sx(styles.name)).children(props.me.name),
									h.span.attrs(sx(styles.meta)).children("Posting…"),
								),
							bodyView(p.body),
						),
				)

		const open = props.threads.filter((t) => t.resolved !== true)
		const resolved = props.threads.filter((t) => t.resolved === true)
		const threadView = (thread: CommentThread) => {
			const posting = shownPending.filter((p) => p.thread === thread.id && outcomeOf(p.request) === undefined)
			if (thread.resolved === true) {
				return h.section
					.key(thread.id)
					.attrs({ "aria-label": "Resolved discussion", ...sx(styles.thread) })
					.children(
						h.div.attrs(sx(styles.resolvedBar)).children(
							h.span.children(
								`Resolved · ${thread.comments.length} ${thread.comments.length === 1 ? "comment" : "comments"}`,
							),
							props.cannotComment === undefined &&
								h.button
									.attrs({ type: "button", ...sx(styles.tool) })
									.on("click", CommentsMessage.ClickedResolve({ thread: thread.id, resolved: false }))
									.children("Reopen"),
						),
						thread.quote !== undefined && h.blockquote.attrs(sx(styles.quote)).children(thread.quote),
						...thread.comments.map(commentView),
					)
			}
			return h.section
				.key(thread.id)
				.attrs({
					"aria-label": thread.quote === undefined ? "Discussion" : `Discussion about “${thread.quote}”`,
					...sx(styles.thread),
				})
				.children(
					thread.quote !== undefined && h.blockquote.attrs(sx(styles.quote)).children(thread.quote),
					...thread.comments.map(commentView),
					...posting.map(pendingView),
					props.cannotComment === undefined &&
						h.div.attrs(sx(styles.resolvedBar)).children(
							h.button
								.attrs({ type: "button", ...sx(styles.tool) })
								.on("click", CommentsMessage.ClickedResolve({ thread: thread.id, resolved: true }))
								.children("Resolve"),
						),
					boxView(thread.id, "Reply…", false),
				)
		}

		const newPosting = shownPending.filter((p) => p.thread === NEW && outcomeOf(p.request) === undefined)
		return h.div.attrs({ role: "region", "aria-label": props.label, ...sx(styles.root) }).children(
			h.div
				.attrs({ "aria-live": "polite", ...sx(styles.live) })
				.children(
					model.mention === null
						? ""
						: `${mentionMatches(actors, mentionQuery(model.drafts[model.mention.box] ?? "", model.carets[model.mention.box]) ?? "").length} matches`,
				),
			...open.map(threadView),
			resolved.length > 0 &&
				h.button
					.attrs({ type: "button", "aria-expanded": String(model.showResolved), ...sx(styles.toggle) })
					.on("click", CommentsMessage.ToggledResolved())
					.children(model.showResolved ? "Hide resolved" : `Show ${resolved.length} resolved`),
			...(model.showResolved ? resolved.map(threadView) : []),
			newPosting.length > 0 && h.section.attrs(sx(styles.thread)).children(...newPosting.map(pendingView)),
			props.newThread !== false &&
				boxView(NEW, open.length === 0 ? "Leave a comment…" : "Start a new discussion…", true),
			props.cannotComment !== undefined && h.p.attrs(sx(styles.note)).children(props.cannotComment),
		)
	},
})
