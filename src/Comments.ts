import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { buttonStyle } from "./Button.ts"
import { Avatar } from "./Glyph.ts"
import { Kbd } from "./Kbd.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "./tokens.stylex.ts"
import { Actor } from "./domain/Actor.ts"
import { Message } from "./domain/Message.ts"
import { isSettledOutcome, Outcome, outcomeFor, refusalOf } from "./domain/Outcome.ts"
import { allows, Can } from "./domain/Permission.ts"
import { timeText } from "./Activity.ts"
import { Prose } from "./Prose.ts"
import { insertMention, mentionMatches, mentionQuery, mentionsIn } from "./Mention.ts"
import { Reaction, Reactions } from "./Reactions.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { countLabel, labels, localeOf, localeSource, timeZoneOf } from "./Locale.ts"
import { commentsLabels } from "./locale/en/comments.ts"

const { t } = labels(commentsLabels)

// Comments: threaded comments on an object. Each thread is a discussion (a page's inline
// discussion has the text it's about); replies follow. Bodies are Markdown through Prose, and
// "@Name" mentions show as chips. Typing "@" in a box offers people and agents; mentioning an agent
// says it will start work when the comment posts. Posting is a request, as an edit is elsewhere in
// the kit: the comment shows at once, dimmed, and a refusal puts the draft back with the reason.
// Threads resolve and reopen; a person edits and deletes their own comments (a delete asks first),
// and edits and deletes are requests too: they show at once and come back with the reason if the
// app refuses. Comments take emoji reactions. A long thread folds its middle replies. An agent's
// reply that is still streaming has a Stop.

/** A comment is a Message (its actor, body, ISO time, and for an agent the person it acted for). */
export const Comment = Schema.Struct({
	...Message.fields,
	/** the reader wrote it: they may edit and delete it */
	mine: Schema.optional(Schema.Boolean),
	/** an agent is still writing it */
	streaming: Schema.optional(Schema.Boolean),
	/** emoji reactions, with counts and whether the reader reacted */
	reactions: Schema.optional(Schema.Array(Reaction)),
})
export type Comment = typeof Comment.Type

/** What the reader may do: post and reply, resolve and reopen threads, react. All three when left out. */
export const CommentsCan = Can(["comment", "resolve", "react"])
export type CommentsCan = typeof CommentsCan.Type

export const CommentThread = Schema.Struct({
	id: Schema.String,
	/** the text the discussion is about, quoted above it */
	quote: Schema.optional(Schema.String),
	resolved: Schema.optional(Schema.Boolean),
	comments: Schema.Array(Comment),
})
export type CommentThread = typeof CommentThread.Type

export const CommentsProps = Schema.Struct({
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
})
export type CommentsProps = typeof CommentsProps.Type

const NEW = ":new"

const Pending = Schema.Struct({ request: Schema.String, thread: Schema.String, body: Schema.String })
/** an edit (with its new body) or a delete (without one) the app hasn't answered for good */
const Change = Schema.Struct({ request: Schema.String, comment: Schema.String, body: Schema.NullOr(Schema.String) })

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
	/** edits and deletes in flight or refused */
	changes: Schema.Array(Change),
	/** the comment whose delete is waiting for a yes */
	deleting: Schema.NullOr(Schema.String),
	/** the comment whose reaction picker is open */
	picker: Schema.NullOr(Schema.String),
	/** threads whose folded replies are showing */
	unfolded: Schema.Array(Schema.String),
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
	ConfirmedDelete: { comment: Schema.String },
	CanceledDelete: {},
	ClickedResolve: { thread: Schema.String, resolved: Schema.Boolean },
	ClickedStop: { comment: Schema.String },
	ToggledResolved: {},
	ClickedDismiss: { request: Schema.String },
	ClickedRetry: { request: Schema.String },
	ClickedEditAgain: { request: Schema.String },
	ClickedDismissChange: { request: Schema.String },
	PickedReaction: { comment: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	ToggledPicker: { comment: Schema.String, open: Schema.Boolean },
	ClickedShowReplies: { thread: Schema.String },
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
})
export type CommentsEvents = typeof CommentsEvents.Type

// --- mentions ------------------------------------------------------------------------------------

export { insertMention, mentionMatches, mentionQuery, mentionsIn }

const findComment = (props: CommentsProps, id: string) =>
	props.threads.flatMap((t) => t.comments).find((c) => c.id === id)

/** what the reader may do; everything when `can` is left out, and no posting with `cannotComment` */
const may = (props: CommentsProps, action: CommentsCan[number]) =>
	(props.can === undefined || allows(props.can, action)) && (action !== "comment" || props.cannotComment === undefined)

const livePending = (model: CommentsModel, outcomes: ReadonlyArray<Outcome> | undefined) =>
	model.pending.filter(
		(p) => !model.dismissed.includes(p.request) && outcomeFor(outcomes, p.request)?._tag !== "Accepted",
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
							actor: Schema.String,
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
					actor: c.actor.name,
					agent: c.actor.kind !== "person",
					body: c.body.slice(0, 400),
					mine: c.mine === true,
				})),
			})),
			mentionable: (props.mentionables ?? []).map((a) => ({ name: a.name, agent: a.kind !== "person" })),
			cannotComment: props.cannotComment ?? null,
			refused: model.pending.flatMap((p) => {
				const refused = refusalOf(outcomeFor(props.outcomes, p.request))
				return refused === null || model.dismissed.includes(p.request) ? [] : [refused]
			}),
		}),
	},
	actions: {
		PostedComment: {
			description:
				'Post a comment: thread id to reply, or null for a new thread. Mention with "@Name" (see mentionable); mentioning an agent starts its work',
			enabled: (_model, props) => may(props, "comment"),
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
						!isSettledOutcome(outcomeFor(props.outcomes, p.request)),
				),
		},
		EditedComment: {
			description: "Change the text of one of the reader's own comments",
			check: (_model, props, message: { readonly comment: string }) =>
				findComment(props, message.comment)?.mine === true ? undefined : "Only your own comments can be edited.",
		},
		ConfirmedDelete: {
			description: "Delete one of the reader's own comments",
			consequential: true,
			check: (_model, props, message: { readonly comment: string }) =>
				findComment(props, message.comment)?.mine === true ? undefined : "Only your own comments can be deleted.",
			targetOf: (_model, _props, message: { readonly comment: string }) => ({ comment: message.comment }),
		},
		ClickedResolve: {
			description: "Resolve a thread (resolved: true) or reopen it (false)",
			enabled: (_model, props) => may(props, "resolve") && props.threads.length > 0,
			check: (_model, props, message: { readonly thread: string }) =>
				props.threads.some((t) => t.id === message.thread) ? undefined : `There's no thread ${message.thread}.`,
		},
		PickedReaction: {
			description: "React to a comment with an emoji (on: true), or take the reader's reaction back (on: false)",
			enabled: (_model, props) => may(props, "react") && props.threads.length > 0,
			check: (_model, props, message: { readonly comment: string }) =>
				findComment(props, message.comment) === undefined ? `There's no comment ${message.comment}.` : undefined,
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
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		overflow: "clip",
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
	// in a narrow column the time and tools wrap under the name rather than squeezing it to nothing
	head: { position: "relative", display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: space.sm, rowGap: 0, minHeight: 22, fontSize: font.sm },
	// the name gives way first; the time stays whole on the same line
	name: { fontWeight: 600, color: color.fg, minWidth: 0, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	agentName: { color: color.agent },
	markSlot: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: 24,
		height: 24,
		borderRadius: corner.pill,
		fontSize: font.xs,
	},
	meta: { flexShrink: 0, color: color.faint, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	// the reaction picker and the tools, shown on hover of the comment (its marker), on keyboard
	// focus, and always on touch screens. With a mouse they float over the end of the head, so a
	// narrow column keeps no empty row for them.
	tools: {
		marginInlineStart: "auto",
		flexShrink: 0,
		display: "flex",
		alignItems: "center",
		gap: space.xxs,
		opacity: { default: 0, ":focus-within": 1, ":has([data-popup-open])": 1, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, "@media (hover: none)": 1 },
		position: { default: null, "@media (hover: hover) and (pointer: fine)": "absolute" },
		insetBlockStart: { default: null, "@media (hover: hover) and (pointer: fine)": -3 },
		insetInlineEnd: { default: null, "@media (hover: hover) and (pointer: fine)": 0 },
		padding: { default: null, "@media (hover: hover) and (pointer: fine)": 1 },
		borderRadius: corner.control,
		backgroundColor: { default: null, "@media (hover: hover) and (pointer: fine)": color.overlay },
		boxShadow: { default: null, "@media (hover: hover) and (pointer: fine)": `0 0 0 ${stroke.hairline} ${color.line}` },
	},
	tool: {
		height: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": density.control },
		// a fingertip gets 40px to press without the head growing to 40px tall
		marginBlock: { default: 0, "@media (pointer: coarse)": -9 },
		minWidth: { default: 0, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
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
		borderRadius: corner.tag,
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
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		backgroundColor: color.panel,
	},
	boxAlone: {
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		boxShadow: elevation.card,
	},
	textarea: {
		boxSizing: "border-box",
		width: "100%",
		minHeight: { default: 36, "@media (pointer: coarse)": density.control },
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus": color.fg },
		borderRadius: corner.control,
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
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
	},
	mentionOption: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		height: density.control,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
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
		animationName: { default: stylex.keyframes({ "50%": { opacity: 0 } }), "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1s",
		animationIterationCount: "infinite",
	},
	toggle: {
		alignSelf: "flex-start",
		// a finger gets the control height; the margin keeps the line where it was
		minHeight: { default: null, "@media (pointer: coarse)": density.control },
		marginBlock: { default: null, "@media (pointer: coarse)": `calc((1lh - ${density.control}) / 2)` },
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		cursor: "pointer",
	},
	note: { margin: 0, color: color.faint, fontSize: font.sm },
	threadResolved: { backgroundColor: color.raised, boxShadow: "none" },
	threadHead: {
		display: "flex",
		alignItems: "flex-start",
		gap: space.sm,
		paddingInlineEnd: space.md,
		paddingTop: space.sm,
		minWidth: 0,
	},
	quoteInHead: { flexGrow: 1, minWidth: 0, marginTop: space.sm, overflowWrap: "anywhere" },
	spacer: { flexGrow: 1 },
	// on touch screens every small control grows to a 40px target
	barTool: { flexShrink: 0, marginInlineStart: "auto" },
	body: { minWidth: 0, overflowWrap: "anywhere" },
	reactions: { paddingTop: space.xxs },
	idleReact: { display: "flex", marginBlock: { default: 0, "@media (pointer: coarse)": -9 } },
	quoteInBox: { marginInline: 0, marginTop: 0 },
	fold: {
		alignSelf: "flex-start",
		marginInline: space.xl,
		marginBlock: space.xs,
		minHeight: { default: 28, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.pill,
		backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	confirm: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.sm,
		padding: space.sm,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		fontSize: font.sm,
	},
	confirmText: { flexGrow: 1, minWidth: 160 },
	refusalCard: {
		flexWrap: "wrap",
		padding: space.sm,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: `color-mix(in srgb, ${color.danger} 7%, ${color.panel})`,
		boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color.danger} 30%, ${color.line})`,
	},
	refusalText: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 160 },
	refusalBody: { color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	refusalActions: { display: "flex", gap: space.xs, marginInlineStart: "auto" },
	empty: {
		display: "flex",
		flexDirection: "column",
		gap: space.xs,
		paddingBlock: space.lg,
		paddingInline: space.xl,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.line,
		textAlign: "center",
	},
	emptyTitle: { margin: 0, fontWeight: 600, color: color.fg },
	live: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
})

const MARKS = { person: "", agent: "✦", routine: "↻", integration: "⇄", system: "⚙" } as const

/** A comment's first words, on one line. */
const excerpt = (text: string, max = 80) => {
	const line = text.replaceAll(/\s+/gu, " ").trim()
	return line.length <= max ? line : `${line.slice(0, max - 1)}…`
}

const Box = Html.ref("Comments.box", "textarea")
const KeepButton = Html.ref("Comments.keep", "button")
const EditBox = Html.ref("Comments.edit", "textarea")
/** Where focus goes back to when an edit or a delete is called off: the button that started it. */
const EditButton = Html.ref("Comments.editButton", "button")
const DeleteButton = Html.ref("Comments.deleteButton", "button")
/** "Show N resolved": where focus goes when the thread it was in is resolved and leaves the list. */
const ResolvedToggle = Html.ref("Comments.resolvedToggle", "button")
const silent = () => Component.noop

export const Comments = Html.component({
	name: "Comments",
	props: CommentsProps,
	model: CommentsModel,
	message: CommentsMessage,
	events: CommentsEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), mention: null, deleting: null, picker: null }),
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
		changes: [],
		deleting: null,
		picker: null,
		unfolded: [],
	}),
	subscriptions: ($) => [CommentsAgent($)],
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
				return found?.mine === true
					? $.evolve({ editing: { comment, draft: found.body }, deleting: null })
							.run(HtmlCommand.focus(EditBox, silent))
							.run(HtmlCommand.select(EditBox, silent, { start: found.body.length }))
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
					? $.evolve({ editing: null }).run(HtmlCommand.focus(EditButton.at(comment), silent))
					: change(comment, body)
			},
			CanceledEdit: () =>
				model.editing === null ? $.model : $.evolve({ editing: null }).run(HtmlCommand.focus(EditButton.at(model.editing.comment), silent)),
			EditedComment: ({ comment, body }) =>
				findComment(props, comment)?.mine === true && body.trim() !== "" ? change(comment, body.trim()) : $.model,
			ClickedDelete: ({ comment }) =>
				findComment(props, comment)?.mine === true
					? $.evolve({ deleting: comment, editing: null }).run(HtmlCommand.focus(KeepButton, silent))
					: $.model,
			ConfirmedDelete: ({ comment }) => (findComment(props, comment)?.mine === true ? change(comment, null) : $.evolve({ deleting: null })),
			CanceledDelete: () =>
				model.deleting === null ? $.model : $.evolve({ deleting: null }).run(HtmlCommand.focus(DeleteButton.at(model.deleting), silent)),
			ClickedResolve: ({ thread, resolved }) =>
				may(props, "resolve") && props.threads.some((t) => t.id === thread && (t.resolved === true) !== resolved)
					// a resolved thread leaves the list: focus moves to the resolved threads' toggle
					? resolved
						? $.emit(CommentsEvents.RequestedResolve({ thread, resolved })).run(HtmlCommand.focus(ResolvedToggle, silent))
						: $.emit(CommentsEvents.RequestedResolve({ thread, resolved }))
					: $.model,
			ClickedStop: ({ comment }) =>
				findComment(props, comment)?.streaming === true ? $.emit(CommentsEvents.RequestedStop({ comment })) : $.model,
			ToggledResolved: () => $.evolve({ showResolved: !model.showResolved }),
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
		const outcomeOf = (request: string) => outcomeFor(props.outcomes, request)
		const shownPending = model.pending.filter(
			(p) => !model.dismissed.includes(p.request) && outcomeOf(p.request)?._tag !== "Accepted",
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
			const agentLike = comment.actor.kind !== "person"
			// settled when the app answers, or when the comment it sends back already has the new text
			const changed = model.changes.findLast(
				(c) => c.comment === comment.id && outcomeOf(c.request)?._tag !== "Accepted" && (c.body === null || c.body !== comment.body),
			)
			const refused = changed === undefined ? null : refusalOf(outcomeOf(changed.request))
			const saving = changed !== undefined && refused === null
			// an edit shows its new text while it saves; a refused one shows the text the app kept
			const body = saving && changed.body !== null ? changed.body : comment.body
			const deleting = model.deleting === comment.id
			const reactions = comment.reactions ?? []
			const pickerId = h.id("react", comment.id)
			const reactionsView = Reactions(h, {
				reactions,
				can: may(props, "react") ? ["react"] : [],
				onToggle: (emoji, on) => CommentsMessage.PickedReaction({ comment: comment.id, emoji, on }),
				picker: {
					id: pickerId,
					open: model.picker === comment.id,
					onOpenChange: (open) => CommentsMessage.ToggledPicker({ comment: comment.id, open }),
				},
			})
			// with no reactions yet, "Add a reaction" sits with the comment's tools instead of holding an
			// empty row under every comment
			const idleReactions = reactions.length === 0 && may(props, "react") && !editing
			const ownTools = comment.mine === true && !editing && !deleting && !saving
			return h.article
				.key(comment.id)
				.attrs({
					"aria-label": t(h, "comments.nameSComment", { name: comment.actor.name }),
					"aria-busy": saving ? "true" : undefined,
					...sx(stylex.defaultMarker(), styles.comment, saving && changed.body === null && styles.commentPending),
				})
				.children(
					h.span
						.attrs({ "aria-hidden": "true", ...sx(styles.markSlot) })
						.children(
							agentLike
								? h.span.attrs(sx(styles.agentName)).children(MARKS[comment.actor.kind])
								: Avatar(h, { id: comment.actor.id, name: comment.actor.name }, 24),
						),
					h.div.attrs(sx(styles.main)).children(
						h.div.attrs(sx(styles.head)).children(
							h.span.attrs({ title: comment.actor.name, ...sx(styles.name, agentLike && styles.agentName) }).children(comment.actor.name),
							comment.onBehalfOf !== undefined &&
								h.span.attrs(sx(styles.meta)).children(t(h, "comments.forName", { name: comment.onBehalfOf.name })),
							h.time
								.attrs({ datetime: comment.at, title: timeText(comment.at, undefined, localeOf(h, props.locale), timeZoneOf(h, props.timeZone)), ...sx(styles.meta) })
								.children(timeText(comment.at, props.now, localeOf(h, props.locale), timeZoneOf(h, props.timeZone))),
							saving
								? h.span.attrs(sx(styles.meta)).children(changed.body === null ? t(h, "comments.deleting") : t(h, "comments.saving"))
								: comment.edited && h.span.attrs(sx(styles.meta)).children(t(h, "comments.edited")),
							// the picker and the tools stay together, as one group
							(idleReactions || ownTools) &&
								h.span.attrs(sx(styles.tools)).children(
									idleReactions && h.span.attrs(sx(styles.idleReact)).children(reactionsView),
									ownTools &&
										h.button
											.ref(EditButton.at(comment.id))
											.attrs({ type: "button", "aria-label": t(h, "comments.editComment"), ...sx(styles.tool) })
											.on("click", CommentsMessage.ClickedEdit({ comment: comment.id }))
											.children(t(h, "comments.edit")),
									ownTools &&
										h.button
											.ref(DeleteButton.at(comment.id))
											.attrs({ type: "button", "aria-label": t(h, "comments.deleteComment"), ...sx(styles.tool) })
											.on("click", CommentsMessage.ClickedDelete({ comment: comment.id }))
											.children(t(h, "comments.delete")),
								),
						),
						editing
							? h.form
									.attrs(sx(styles.main))
									.on("submit", CommentsMessage.SavedEdit())
									.children(
										h.textarea
											.ref(EditBox)
											.attrs({ "aria-label": t(h, "comments.editComment"), rows: "2", dir: "auto", ...sx(styles.textarea) })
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
											h.span.attrs(sx(styles.hint)).children(t(h, "comments.escToCancel")),
											h.button
												.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
												.on("click", CommentsMessage.CanceledEdit())
												.children(t(h, "comments.cancel")),
											h.button
												.attrs({
													type: "submit",
													disabled: model.editing!.draft.trim() === "" ? "" : undefined,
													...sx(...buttonStyle({ size: "sm", tone: "primary" })),
												})
												.children(t(h, "comments.save")),
										),
									)
							: h.div.attrs(sx(styles.body)).children(
									bodyView(body),
									comment.streaming === true && h.span.attrs({ role: "img", "aria-label": t(h, "comments.stillWriting"), ...sx(styles.caret) }),
								),
						deleting &&
							h.div
								.attrs({ role: "group", "aria-label": t(h, "comments.deleteThisComment"), ...sx(styles.confirm) })
								.on("keydown", ({ key }) => (key === "Escape" ? CommentsMessage.CanceledDelete() : undefined))
								.children(
									h.span.attrs(sx(styles.confirmText)).children(t(h, "comments.deleteThisCommentThis")),
									h.button
										.ref(KeepButton)
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
										.on("click", CommentsMessage.CanceledDelete())
										.children(t(h, "comments.keep")),
									h.button
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "danger" })) })
										.on("click", CommentsMessage.ConfirmedDelete({ comment: comment.id }))
										.children(t(h, "comments.delete")),
								),
						changed !== undefined &&
							refused !== null &&
							h.div
								.attrs({ role: "alert", ...sx(styles.refusal) })
								.children(
									h.span.children(`${(changed.body === null ? t(h, "comments.notDeleted") : t(h, "comments.notSaved"))}: ${refused}`),
									changed.body !== null &&
										h.button
											.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
											.on("click", CommentsMessage.ClickedEditAgain({ request: changed.request }))
											.children(t(h, "comments.editAgain")),
									h.button
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
										.on("click", CommentsMessage.ClickedDismissChange({ request: changed.request }))
										.children(t(h, "comments.dismiss")),
								),
						reactions.length > 0 && !editing && h.div.attrs(sx(styles.reactions)).children(reactionsView),
						comment.streaming === true &&
							h.button
								.attrs({ type: "button", ...sx(styles.stop, ...buttonStyle({ size: "sm", emphasis: "outline" })) })
								.on("click", CommentsMessage.ClickedStop({ comment: comment.id }))
								.children(t(h, "comments.stop")),
					),
				)
		}

		const boxView = (box: string, placeholder: string, alone: boolean) => {
			if (!may(props, "comment")) return null
			const draft = model.drafts[box] ?? ""
			const query = mentionQuery(draft, model.carets[box])
			const matches = query === null || model.mention?.box !== box ? [] : mentionMatches(actors, query)
			const agents = mentionsIn(draft, actors).filter((a) => a.kind !== "person")
			const listId = h.id("mentions", box)
			const refused = model.pending
				.filter((p) => p.thread === box && !model.dismissed.includes(p.request))
				.flatMap((p) => {
					const sentence = refusalOf(outcomeOf(p.request))
					return sentence === null ? [] : [{ request: p.request, sentence, body: p.body }]
				})
			return h.form
				.key(`box:${box}`)
				.attrs(sx(styles.box, alone && styles.boxAlone))
				.on("submit", CommentsMessage.PostedComment({ thread: box === NEW ? null : box }))
				.children(
					box === NEW && props.quote !== undefined && h.blockquote.attrs(sx(styles.quote, styles.quoteInBox)).children(props.quote),
					...refused.map((r) =>
						h.div
							.key(r.request)
							.attrs({ role: "alert", ...sx(styles.refusal, styles.refusalCard) })
							.children(
								h.span.attrs(sx(styles.refusalText)).children(
									h.strong.children(t(h, "comments.notPostedSentence", { sentence: r.sentence })),
									h.span.attrs(sx(styles.refusalBody)).children(excerpt(r.body)),
								),
								h.span.attrs(sx(styles.refusalActions)).children(
									h.button
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
										.on("click", CommentsMessage.ClickedDismiss({ request: r.request }))
										.children(t(h, "comments.edit")),
									h.button
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
										.on("click", CommentsMessage.ClickedRetry({ request: r.request }))
										.children(t(h, "comments.retry")),
								),
							),
					),
					h.textarea
						.ref(Box.at(box))
						.attrs({
							dir: "auto",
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
						h.div.attrs({ id: listId, role: "listbox", "aria-label": t(h, "comments.mention"), ...sx(styles.mentions) }).children(
							...matches.map((a, i) =>
								h.button
									.key(a.id)
									.attrs({
										type: "button",
										id: `${listId}-${i}`,
										role: "option",
										tabindex: "-1",
										"aria-selected": `${i === model.mention?.index}`,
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
								agents.length > 0 ? t(h, "comments.joinWillStartWork", { join: agents.map((a) => a.name).join(" and ") }) : ["Markdown · @ to mention · ", Kbd(h, "Meta+Enter", { size: "sm", mac: props.mac ?? true }), " to post"],
							),
						h.button
							.attrs({
								type: "submit",
								disabled: draft.trim() === "" ? "" : undefined,
								...sx(...buttonStyle({ size: "sm", tone: "primary" })),
							})
							.children(box === NEW ? t(h, "comments.comment") : t(h, "comments.reply")),
					),
				)
		}

		const pendingView = (p: { readonly request: string; readonly body: string }) =>
			h.article
				.key(p.request)
				.attrs({ "aria-busy": "true", "aria-label": t(h, "comments.posting"), ...sx(styles.comment, styles.commentPending) })
				.children(
					Avatar(h, { id: props.me.id, name: props.me.name }, 24),
					h.div
						.attrs(sx(styles.main))
						.children(
							h.div
								.attrs(sx(styles.head))
								.children(
									h.span.attrs(sx(styles.name)).children(props.me.name),
									h.span.attrs(sx(styles.meta)).children(t(h, "comments.posting2")),
								),
							bodyView(p.body),
						),
				)

		const open = props.threads.filter((t) => t.resolved !== true && t.comments.length > 0)
		const resolved = props.threads.filter((t) => t.resolved === true && t.comments.length > 0)
		const fold = Math.max(4, props.fold ?? 6)
		/** a long thread shows its first comment and its last three; the rest wait behind a button */
		const commentsView = (thread: CommentThread) => {
			const all = thread.comments
			if (all.length <= fold || model.unfolded.includes(thread.id)) return all.map(commentView)
			const hidden = all.length - 4
			return [
				commentView(all[0]!),
				h.button
					.key(`fold:${thread.id}`)
					.attrs({ type: "button", "aria-expanded": "false", ...sx(styles.fold) })
					.on("click", CommentsMessage.ClickedShowReplies({ thread: thread.id }))
					.children(t(h, "comments.showFormatcount", { formatCount: countLabel(h, hidden, "moreReply", localeOf(h, props.locale)) })),
				...all.slice(-3).map(commentView),
			]
		}
		const count = (n: number) => countLabel(h, n, "comment", localeOf(h, props.locale))
		const threadView = (thread: CommentThread) => {
			const posting = shownPending.filter((p) => p.thread === thread.id && !isSettledOutcome(outcomeOf(p.request)))
			if (thread.resolved === true) {
				return h.section
					.key(thread.id)
					.attrs({ "aria-label": t(h, "comments.resolvedDiscussion"), ...sx(styles.thread, styles.threadResolved) })
					.children(
						h.div.attrs(sx(styles.resolvedBar)).children(
							h.span.children(t(h, "comments.resolvedCount", { count: count(thread.comments.length) })),
							may(props, "resolve") &&
								h.button
									.attrs({ type: "button", ...sx(styles.tool, styles.barTool) })
									.on("click", CommentsMessage.ClickedResolve({ thread: thread.id, resolved: false }))
									.children(t(h, "comments.reopen")),
						),
						thread.quote !== undefined && h.blockquote.attrs(sx(styles.quote)).children(thread.quote),
						...commentsView(thread),
					)
			}
			return h.section
				.key(thread.id)
				.attrs({
					"aria-label": thread.quote === undefined ? t(h, "comments.discussion") : t(h, "comments.discussionAboutQuote", { quote: thread.quote }),
					...sx(styles.thread),
				})
				.children(
					(thread.quote !== undefined || may(props, "resolve")) &&
						h.div.attrs(sx(styles.threadHead)).children(
							thread.quote !== undefined ? h.blockquote.attrs(sx(styles.quote, styles.quoteInHead)).children(thread.quote) : h.span.attrs(sx(styles.spacer)),
							may(props, "resolve") &&
								h.button
									.attrs({ type: "button", "aria-label": t(h, "comments.resolveDiscussion"), title: t(h, "comments.resolve"), ...sx(styles.tool, styles.barTool) })
									.on("click", CommentsMessage.ClickedResolve({ thread: thread.id, resolved: true }))
									.children(t(h, "comments.resolve2")),
						),
					...commentsView(thread),
					...posting.map(pendingView),
					boxView(thread.id, "Reply…", false),
				)
		}

		const newPosting = shownPending.filter((p) => p.thread === NEW && !isSettledOutcome(outcomeOf(p.request)))
		const canPost = may(props, "comment")
		return h.div.attrs({ role: "region", "aria-label": props.label, ...sx(styles.root) }).children(
			h.div
				.attrs({ "aria-live": "polite", ...sx(styles.live) })
				.children(
					model.mention === null ? "" : t(h, "comments.lengthMatches", { length: mentionMatches(actors, mentionQuery(model.drafts[model.mention.box] ?? "", model.carets[model.mention.box]) ?? "").length }),
				),
			open.length === 0 &&
				newPosting.length === 0 &&
				props.empty !== "" &&
				h.div.attrs(sx(styles.empty)).children(
					h.p.attrs(sx(styles.emptyTitle)).children(resolved.length > 0 ? t(h, "comments.everyDiscussionIsResolved") : t(h, "comments.noCommentsYet")),
					h.p.attrs(sx(styles.note)).children(
						props.empty !== undefined ? props.empty : (canPost && props.newThread !== false ? (resolved.length > 0 ? t(h, "comments.reopenOneBelowOr") : t(h, "comments.askAQuestionOr")) : (resolved.length > 0 ? t(h, "comments.showThemBelowTo") : t(h, "comments.discussionsOnThisWill"))),
					),
				),
			...open.map(threadView),
			resolved.length > 0 &&
				h.button
					.ref(ResolvedToggle)
					.attrs({ type: "button", "aria-expanded": `${model.showResolved}`, ...sx(styles.toggle) })
					.on("click", CommentsMessage.ToggledResolved())
					.children(model.showResolved ? t(h, "comments.hideResolved") : t(h, "comments.showLengthResolved", { length: resolved.length })),
			...(model.showResolved ? resolved.map(threadView) : []),
			newPosting.length > 0 && h.section.attrs(sx(styles.thread)).children(...newPosting.map(pendingView)),
			props.newThread !== false &&
				boxView(NEW, open.length === 0 ? "Leave a comment…" : "Start a new discussion…", true),
			!canPost &&
				h.p.attrs({ role: "note", ...sx(styles.note) }).children(props.cannotComment ?? t(h, "comments.youCanReadComments")),
		)
	},
})
