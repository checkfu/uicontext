import { Component } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { buttonStyle } from "./Button.ts"
import { Avatar } from "./Glyph.ts"
import { formatKeys } from "./Kbd.ts"
import { blinking } from "./Loop.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
import type { Actor } from "./domain/Actor.ts"
import type { Comment, CommentThread } from "./domain/Comment.ts"
import { isSettledOutcome, outcomeFor, refusalOf } from "./domain/Outcome.ts"
import {
	CommentsLogic,
	CommentsMessage,
	type CommentsModel,
	type CommentsProps,
	findComment,
	isFolded,
	livePending,
	may,
	NEW,
	participants,
} from "./Comments.core.ts"
import { iconPaths } from "./icons/paths.ts"
import { timeText } from "./Activity.ts"
import { Prose } from "./Prose.ts"
import { mentionMatches, mentionQuery, mentionsIn } from "./Mention.ts"
import { Reactions } from "./Reactions.ts"
import { countLabel, labels, localeOf, timeZoneOf } from "./Locale.ts"
import { commentsLabels } from "./locale/en/comments.ts"
import { Menu as MenuButton } from "./Menu.ts"
import type { MenuEntry } from "./Menu.core.ts"
import { only } from "./Emit.ts"

const { t } = labels(commentsLabels)

// Comments: threaded comments on an object. Each thread is a discussion (a page's inline
// discussion has the text it's about); replies follow. Bodies are Markdown through Prose, and
// "@Name" mentions show as chips. The boxes are the kit's editor (./CommentEditor.ts: lists, quotes,
// code and bold as typed), loaded with the first box; a plain Markdown box stands in until it
// arrives, and `rich: false` keeps it. Typing "@" in a box offers people and agents; mentioning an
// agent says it will start work when the comment posts. Posting is a request, as an edit is elsewhere in
// the kit: the comment shows at once, dimmed, and a refusal puts the draft back with the reason.
// Threads resolve and reopen; a person edits and deletes their own comments (a delete asks first),
// and edits and deletes are requests too: they show at once and come back with the reason if the
// app refuses. Comments take emoji reactions. A long thread folds its middle replies. An agent's
// reply that is still streaming has a Stop.

export { Comment } from "./domain/Comment.ts"
export {
	CommentsCan,
	CommentsEvents,
	CommentsMessage,
	CommentsModel,
	CommentsProps,
	CommentThread,
	insertMention,
	mentionMatches,
	mentionQuery,
	mentionsIn,
} from "./Comments.core.ts"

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
	foldBar: { paddingInline: 0, paddingInlineEnd: space.md, paddingBlock: 0 },
	// the folded thread's one line: the whole width opens it
	foldRow: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		flexGrow: 1,
		minWidth: 0,
		minHeight: { default: density.row, "@media (pointer: coarse)": 44 },
		paddingInline: space.xl,
		borderWidth: 0,
		borderRadius: corner.card,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "color",
		transitionDuration: { default: motion.base, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "0s" } },
	},
	foldCheck: { display: "flex", flexShrink: 0, color: color.success },
	foldCount: { flexShrink: 0, fontWeight: weight.medium, whiteSpace: "nowrap" },
	foldWho: { minWidth: 0, color: color.faint, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	foldChevron: {
		display: "flex",
		flexShrink: 0,
		marginInlineStart: "auto",
		color: color.faint,
		transitionProperty: "transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	foldChevronOpen: { transform: "rotate(180deg)" },
	summary: { margin: 0, paddingInline: space.xl, paddingBottom: space.md, color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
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
	name: { fontWeight: weight.semibold, color: color.fg, minWidth: 0, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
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
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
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
		fontWeight: weight.medium,
	},
	mentionAgent: { backgroundColor: tint.agentSoft, color: color.agent },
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
		borderColor: { default: color.controlLine, ":focus-visible": color.focusRing },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		font: "inherit",
		lineHeight: leading.body,
		resize: "none",
		fieldSizing: "content",
		maxHeight: 240,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: 0,
		transitionProperty: "border-color",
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
		fontWeight: weight.medium,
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
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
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
		boxShadow: `inset 0 0 0 1px ${tint.dangerEdge}`,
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
	emptyTitle: { margin: 0, fontWeight: weight.semibold, color: color.fg },
})

const MARKS = { person: "", agent: "✦", routine: "↻", integration: "⇄", system: "⚙" } as const

/** A comment's first words, on one line. */
const excerpt = (text: string, max = 80) => {
	const line = text.replaceAll(/\s+/gu, " ").trim()
	return line.length <= max ? line : `${line.slice(0, max - 1)}…`
}

const Box = /* @__PURE__ */ Html.ref("Comments.box", "textarea")
/** The rich box, loaded with the first box shown, so a page with comments doesn't wait for the editor. */
const CommentEditor = /* @__PURE__ */ Component.lazy("CommentEditor", () => import("./CommentEditor.ts").then((module) => module.CommentEditor))
const KeepButton = /* @__PURE__ */ Html.ref("Comments.keep", "button")
const EditBox = /* @__PURE__ */ Html.ref("Comments.edit", "textarea")
/** Where focus goes back to when an edit or a delete is called off: the button that started it. */
const EditButton = /* @__PURE__ */ Html.ref("Comments.editButton", "button")
const DeleteButton = /* @__PURE__ */ Html.ref("Comments.deleteButton", "button")
/** "Show N resolved": where focus goes when the thread it was in is resolved and leaves the list. */
const ResolvedToggle = /* @__PURE__ */ Html.ref("Comments.resolvedToggle", "button")
/** A folded resolved thread's line: where focus goes when its thread is resolved. */
const FoldRow = /* @__PURE__ */ Html.ref("Comments.foldRow", "button")
const silent = () => Component.noop

type CommentsH = Html.H<typeof CommentsMessage.Type>

const lineIcon = (h: CommentsH, name: "check" | "chevronDown") =>
	h.svg
		.attrs({ width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })
		.children(h.path.attr("d", iconPaths[name]))

/** No "…" menu: one array, so a resting comment's `h.lazy` call matches render to render. */
const NO_MORE: ReadonlyArray<MenuEntry> = []
/** No one to mention: one array, so a resting comment's `h.lazy` call matches render to render. */
const noActors: ReadonlyArray<Actor> = []

/** What's going on with a comment that isn't at rest. */
interface CommentState {
	/** the edit's text so far, while it's being edited */
	readonly draft: string | null
	/** an edit or delete on its way, or refused */
	readonly changed: { readonly request: string; readonly body: string | null } | undefined
	readonly refused: string | null
	readonly deleting: boolean
	readonly picker: boolean
}

const commentBody = (h: CommentsH, text: string, actors: ReadonlyArray<Actor>) =>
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

/**
 * One comment. `state` is what's going on with it (an edit, a change on its way, a delete to confirm,
 * its picker open); null when it's at rest, as most are, and then `restingComment` builds it.
 */
const commentArticle = (h: CommentsH, comment: Comment, state: CommentState | null, now: string | undefined, locale: string | undefined, timeZone: string | undefined, canReact: boolean, actors: ReadonlyArray<Actor>, more: ReadonlyArray<MenuEntry>) => {
	const editing = state !== null && state.draft !== null
	const agentLike = comment.actor.kind !== "person"
	const changed = state?.changed
	const refused = state?.refused ?? null
	const saving = changed !== undefined && refused === null
	// an edit shows its new text while it saves; a refused one shows the text the app kept
	const body = saving && changed.body !== null ? changed.body : comment.body
	const deleting = state?.deleting === true
	const reactions = comment.reactions ?? []
	const pickerId = h.id("react", comment.id)
	const reactionsView = Reactions(h, {
		reactions,
		can: canReact ? ["react"] : [],
		onToggle: (emoji, on) => CommentsMessage.PickedReaction({ comment: comment.id, emoji, on }),
		picker: {
			id: pickerId,
			open: state?.picker === true,
			onOpenChange: (open) => CommentsMessage.ToggledPicker({ comment: comment.id, open }),
		},
	})
	// with no reactions yet, "Add a reaction" sits with the comment's tools instead of holding an
	// empty row under every comment
	const idleReactions = reactions.length === 0 && canReact && !editing
	const ownTools = comment.mine === true && !editing && !deleting && !saving
	// the app's actions on any comment, behind "…"
	const moreTools = more.length > 0 && !editing && !saving
	return h.article
		.key(comment.id)
		.attrs({
			// a link to the comment ends in #comment-<id>
			id: `comment-${comment.id}`,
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
						.attrs({ datetime: comment.at, title: timeText(comment.at, undefined, locale, timeZone), ...sx(styles.meta) })
						.children(timeText(comment.at, now, locale, timeZone)),
					saving
						? h.span.attrs(sx(styles.meta)).children(changed.body === null ? t(h, "comments.deleting") : t(h, "comments.saving"))
						: comment.edited && h.span.attrs(sx(styles.meta)).children(t(h, "comments.edited")),
					// the picker and the tools stay together, as one group
					(idleReactions || ownTools || moreTools) &&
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
							moreTools &&
								MenuButton(h, {
									key: `more:${comment.id}`,
									props: { label: t(h, "comments.actionsFor", { name: comment.actor.name }), iconOnly: true, emphasis: "ghost", size: "sm", align: "end", entries: more },
									onEmit: only({ RequestedPick: ({ value }) => CommentsMessage.PickedMore({ comment: comment.id, action: value }) }),
								}),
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
									.value(state!.draft!)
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
											disabled: state!.draft!.trim() === "" ? "" : undefined,
											...sx(...buttonStyle({ size: "sm", tone: "primary" })),
										})
										.children(t(h, "comments.save")),
								),
							)
					: h.div.attrs(sx(styles.body)).children(
							commentBody(h, body, actors),
							comment.streaming === true && h.span.attrs({ role: "img", "aria-label": t(h, "comments.stillWriting"), ...sx(styles.caret, blinking) }),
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

/** What's going on in a box that isn't at rest: its text, whom its @ matches, posts it got refused. */
interface BoxState {
	readonly draft: string
	readonly matches: ReadonlyArray<Actor>
	/** the match the arrow keys are on */
	readonly mention: number
	/** the agents the text mentions, which start work when it's posted */
	readonly agents: ReadonlyArray<Actor>
	readonly refused: ReadonlyArray<{ readonly request: string; readonly sentence: string; readonly body: string }>
	readonly listId: string
	/** its plain field had focus last */
	readonly focused: boolean
}

const quietBox: BoxState = { draft: "", matches: noActors, mention: 0, agents: noActors, refused: [], listId: "", focused: false }

/** The plain text box: Markdown as typed, with "@" matched against the mentionables. */
const plainBox = (h: CommentsH, box: string, placeholder: string, state: BoxState) =>
	h.textarea
		.ref(Box.at(box))
		.attrs({
			dir: "auto",
			"aria-label": placeholder,
			placeholder,
			rows: "1",
			"aria-controls": state.matches.length > 0 ? state.listId : undefined,
			"aria-expanded": state.matches.length > 0 ? "true" : undefined,
			"aria-activedescendant":
				state.matches.length > 0 ? `${state.listId}-${Math.min(state.mention, state.matches.length - 1)}` : undefined,
			...sx(styles.textarea),
		})
		.value(state.draft)
		.on("input", ({ value, selectionStart }) =>
			CommentsMessage.UpdatedDraft({ box, text: value, caret: selectionStart }),
		)
		.on("selectionchange", ({ selectionStart }) => CommentsMessage.MovedCaret({ box, caret: selectionStart }))
		.on("focus", CommentsMessage.FocusedPlainBox({ box }))
		.on(
			"keydown",
			({ key, ctrl, meta, composing }) =>
				!composing && (
					(state.matches.length > 0 && ["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(key)) ||
					(key === "Enter" && (ctrl || meta))
				)
					? CommentsMessage.PressedBoxKey({ box, key, mod: ctrl || meta })
					: undefined,
			{ preventDefault: true },
		)

/** A box to write a comment in: a reply under a thread, or a new discussion's (`NEW`) with the quote it's about. */
const commentBox = (
	h: CommentsH,
	box: string,
	placeholder: string,
	alone: boolean,
	state: BoxState,
	quote: string | undefined,
	mac: boolean,
	rich: boolean,
	actors: ReadonlyArray<Actor>,
) =>
	h.form
		.key(`box:${box}`)
		.attrs(sx(styles.box, alone && styles.boxAlone))
		.on("submit", CommentsMessage.PostedComment({ thread: box === NEW ? null : box }))
		.children(
			quote !== undefined && h.blockquote.attrs(sx(styles.quote, styles.quoteInBox)).children(quote),
			...state.refused.map((r) =>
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
			rich
				? CommentEditor(h, {
						key: `editor:${box}`,
						props: { id: h.id("comment-box", box), label: placeholder, text: state.draft, placeholder, mentionables: actors, focus: state.focused },
						onEmit: {
							ChangedText: ({ text }) => CommentsMessage.WroteDraft({ box, text }),
							RequestedPost: () => CommentsMessage.PostedComment({ thread: box === NEW ? null : box }),
						},
						// the plain box, while the editor loads (or if it can't)
						fallback: () => plainBox(h, box, placeholder, state),
					})
				: plainBox(h, box, placeholder, state),
			state.matches.length > 0 &&
				h.div.attrs({ id: state.listId, role: "listbox", "aria-label": t(h, "comments.mention"), ...sx(styles.mentions) }).children(
					...state.matches.map((a, i) =>
						h.button
							.key(a.id)
							.attrs({
								type: "button",
								id: `${state.listId}-${i}`,
								role: "option",
								tabindex: "-1",
								"aria-selected": `${i === state.mention}`,
								...sx(styles.mentionOption, i === state.mention && styles.mentionActive),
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
					.attrs(sx(styles.hint, state.agents.length > 0 && styles.agentHint))
					.children(
						// the keys live in the button's tooltip; only who an agent mention sets to work shows here
						state.agents.length > 0 ? t(h, "comments.joinWillStartWork", { join: state.agents.map((a) => a.name).join(" and ") }) : null,
					),
				h.button
					.attrs({
						type: "submit",
						disabled: state.draft.trim() === "" ? "" : undefined,
						title: t(h, "comments.postHint", { action: box === NEW ? t(h, "comments.comment") : t(h, "comments.reply"), keys: formatKeys("Meta+Enter", { mac }), markdown: rich ? "" : "Markdown · ", mention: t(h, "comments.toMention") }),
						"aria-keyshortcuts": "Meta+Enter Control+Enter",
						...sx(...buttonStyle({ size: "sm", tone: "primary" })),
					})
					.children(box === NEW ? t(h, "comments.comment") : t(h, "comments.reply")),
			),
		)

/**
 * An empty box with nothing refused, as every thread's reply box is while someone types elsewhere:
 * `h.lazy` builds it again only when its words or its locale change.
 */
const restingBox = (
	h: CommentsH,
	box: string,
	placeholder: string,
	alone: boolean,
	quote: string | undefined,
	mac: boolean,
	rich: boolean,
	actors: ReadonlyArray<Actor>,
	_locale: string | undefined,
) => commentBox(h, box, placeholder, alone, quietBox, quote, mac, rich, actors)

/** A comment at rest: `h.lazy` builds it again only when it, or the time, locale or people it shows, changes. */
const restingComment = (h: CommentsH, comment: Comment, now: string | undefined, locale: string | undefined, timeZone: string | undefined, canReact: boolean, actors: ReadonlyArray<Actor>, more: ReadonlyArray<MenuEntry>) =>
	commentArticle(h, comment, null, now, locale, timeZone, canReact, actors, more)

export const Comments = /* @__PURE__ */ Html.component(CommentsLogic).make({
	subscriptions: ($) => [CommentsAgent($)],
	// the browser moves focus and the caret; the rules ran in the core first
	update: {
		PressedBoxKey: ($, { box, key, mod }) =>
			(key === "Enter" || key === "Tab") && !mod && $.model.mention === null
				? $.run(HtmlCommand.select(Box.at(box), silent, { start: $.model.carets[box] ?? 0 }))
				: $.model,
		PickedMention: ($, { box }) =>
			$.run(HtmlCommand.focus(Box.at(box), silent)).run(HtmlCommand.select(Box.at(box), silent, { start: $.model.carets[box] ?? 0 })),
		ClickedEdit: ($, { comment }) =>
			$.model.editing?.comment === comment
				? $.run(HtmlCommand.focus(EditBox, silent)).run(HtmlCommand.select(EditBox, silent, { start: $.model.editing.draft.length }))
				: $.model,
		SavedEdit: ($) =>
			$.model.editing === null && $.model.returnFocus != null ? $.run(HtmlCommand.focus(EditButton.at($.model.returnFocus), silent)) : $.model,
		CanceledEdit: ($) => ($.model.returnFocus == null ? $.model : $.run(HtmlCommand.focus(EditButton.at($.model.returnFocus), silent))),
		ClickedDelete: ($, { comment }) => ($.model.deleting === comment ? $.run(HtmlCommand.focus(KeepButton, silent)) : $.model),
		CanceledDelete: ($) => ($.model.returnFocus == null ? $.model : $.run(HtmlCommand.focus(DeleteButton.at($.model.returnFocus), silent))),
		// a resolved thread folds to its line, or leaves the list for the resolved threads' toggle
		ClickedResolve: ($, { thread, resolved }) =>
			resolved && may($.props, "resolve") && $.props.threads.some((t) => t.id === thread && t.resolved !== true)
				? $.run(HtmlCommand.focus($.props.resolved === "hide" ? ResolvedToggle : FoldRow.at(thread), silent))
				: $.model,
	},
	view: (h, model) => {
		const props = h.props
		const actors = props.mentionables ?? noActors
		const outcomeOf = (request: string) => outcomeFor(props.outcomes, request)
		const shownPending = model.pending.filter(
			(p) => !model.dismissed.includes(p.request) && outcomeOf(p.request)?._tag !== "Accepted",
		)

		const bodyView = (text: string) => commentBody(h, text, actors)
		const locale = localeOf(h, props.locale)
		const timeZone = timeZoneOf(h, props.timeZone)
		const canReact = may(props, "react")
		const more = props.more ?? NO_MORE
		const commentView = (comment: Comment) => {
			// settled when the app answers, or when the comment it sends back already has the new text
			const changed = model.changes.findLast(
				(c) => c.comment === comment.id && outcomeOf(c.request)?._tag !== "Accepted" && (c.body === null || c.body !== comment.body),
			)
			const editing = model.editing?.comment === comment.id
			const deleting = model.deleting === comment.id
			const picker = model.picker === comment.id
			if (!editing && changed === undefined && !deleting && !picker && comment.streaming !== true) {
				return h.lazy(restingComment, comment, props.now, locale, timeZone, canReact, actors, more)
			}
			const state: CommentState = {
				draft: editing ? model.editing!.draft : null,
				changed,
				refused: changed === undefined ? null : refusalOf(outcomeOf(changed.request)),
				deleting,
				picker,
			}
			return commentArticle(h, comment, state, props.now, locale, timeZone, canReact, actors, more)
		}

		const boxView = (box: string, placeholder: string, alone: boolean) => {
			if (!may(props, "comment")) return null
			const draft = model.drafts[box] ?? ""
			const query = mentionQuery(draft, model.carets[box])
			const matches = query === null || model.mention?.box !== box ? [] : mentionMatches(actors, query)
			const refused = model.pending
				.filter((p) => p.thread === box && !model.dismissed.includes(p.request))
				.flatMap((p) => {
					const sentence = refusalOf(outcomeOf(p.request))
					return sentence === null ? [] : [{ request: p.request, sentence, body: p.body }]
				})
			const quote = box === NEW ? props.quote : undefined
			const mac = props.mac ?? true
			const rich = props.rich !== false
			const focused = model.focusedBox === box
			if (draft === "" && matches.length === 0 && refused.length === 0 && !focused) return h.lazy(restingBox, box, placeholder, alone, quote, mac, rich, actors, locale)
			const agents = mentionsIn(draft, actors).filter((a) => a.kind !== "person")
			return commentBox(h, box, placeholder, alone, { draft, matches, mention: model.mention?.index ?? 0, agents, refused, listId: h.id("mentions", box), focused }, quote, mac, rich, actors)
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
		/** "fold" keeps resolved threads in their places; "hide" moves them behind a toggle at the end */
		const hide = props.resolved === "hide"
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
				const reopen =
					may(props, "resolve") &&
					h.button
						.attrs({ type: "button", ...sx(styles.tool, styles.barTool) })
						.on("click", CommentsMessage.ClickedResolve({ thread: thread.id, resolved: false }))
						.children(t(h, "comments.reopen"))
				const resolvedLine = t(h, "comments.resolvedCount", { count: count(thread.comments.length) })
				const quote = thread.quote !== undefined && h.blockquote.attrs(sx(styles.quote)).children(thread.quote)
				if (hide) {
					return h.section
						.key(thread.id)
						.attrs({ "aria-label": t(h, "comments.resolvedDiscussion"), ...sx(styles.thread, styles.threadResolved) })
						.children(h.div.attrs(sx(styles.resolvedBar)).children(h.span.children(resolvedLine), reopen), quote, ...commentsView(thread))
				}
				const folded = isFolded(props, model, thread)
				const names = participants(thread)
				const who = new Intl.ListFormat(locale ?? "en", { type: "conjunction" }).format(
					names.length > 3 ? [...names.slice(0, 2), t(h, "comments.moreNames", { count: names.length - 2 })] : names,
				)
				return h.section
					.key(thread.id)
					.attrs({ "aria-label": t(h, "comments.resolvedDiscussion"), ...sx(styles.thread, styles.threadResolved) })
					.children(
						h.div.attrs(sx(styles.resolvedBar, styles.foldBar)).children(
							h.button
								.ref(FoldRow.at(thread.id))
								.attrs({ type: "button", "aria-expanded": `${!folded}`, ...sx(styles.foldRow) })
								.on("click", CommentsMessage.ToggledThread({ thread: thread.id }))
								.children(
									h.span.attrs(sx(styles.foldCheck)).children(lineIcon(h, "check")),
									h.span.attrs(sx(styles.foldCount)).children(resolvedLine),
									h.span.attrs(sx(styles.foldWho)).children(who),
									h.span.attrs(sx(styles.foldChevron, !folded && styles.foldChevronOpen)).children(lineIcon(h, "chevronDown")),
								),
							!folded && reopen,
						),
						thread.summary !== undefined && thread.summary.trim() !== "" && h.p.attrs(sx(styles.summary)).children(thread.summary),
						...(folded ? [] : [quote, ...commentsView(thread)]),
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
				.attrs({ "aria-live": "polite", ...sx(visuallyHidden) })
				.children(
					model.mention === null ? "" : t(h, "comments.lengthMatches", { length: mentionMatches(actors, mentionQuery(model.drafts[model.mention.box] ?? "", model.carets[model.mention.box]) ?? "").length }),
				),
			open.length === 0 &&
				newPosting.length === 0 &&
				props.empty !== "" &&
				h.div.attrs(sx(styles.empty)).children(
					h.p.attrs(sx(styles.emptyTitle)).children(resolved.length > 0 ? t(h, "comments.everyDiscussionIsResolved") : t(h, "comments.noCommentsYet")),
					h.p.attrs(sx(styles.note)).children(
						props.empty !== undefined ? props.empty : (canPost && props.newThread !== false ? (resolved.length > 0 ? t(h, "comments.reopenOneBelowOr") : t(h, "comments.askAQuestionOr")) : (resolved.length > 0 ? (hide ? t(h, "comments.showThemBelowTo") : t(h, "comments.openOneBelow")) : t(h, "comments.discussionsOnThisWill"))),
					),
				),
			...(hide ? open : props.threads.filter((t) => t.comments.length > 0)).map(threadView),
			hide &&
				resolved.length > 0 &&
				h.button
					.ref(ResolvedToggle)
					.attrs({ type: "button", "aria-expanded": `${model.showResolved}`, ...sx(styles.toggle) })
					.on("click", CommentsMessage.ToggledResolved())
					.children(model.showResolved ? t(h, "comments.hideResolved") : t(h, "comments.showLengthResolved", { length: resolved.length })),
			...(hide && model.showResolved ? resolved.map(threadView) : []),

			newPosting.length > 0 && h.section.attrs(sx(styles.thread)).children(...newPosting.map(pendingView)),
			props.newThread !== false &&
				boxView(NEW, open.length === 0 ? "Leave a comment…" : "Start a new discussion…", true),
			!canPost &&
				h.p.attrs({ role: "note", ...sx(styles.note) }).children(props.cannotComment ?? t(h, "comments.youCanReadComments")),
		)
	},
})
