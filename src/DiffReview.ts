import { UiSchema } from "effect/ui"
import { Html, HtmlKeyboard } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { buttonStyle, ButtonLabel } from "./Button.ts"
import { Kbd, KeyHint } from "./Kbd.ts"
import { Outcome } from "./domain/Outcome.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, space, stroke } from "./tokens.stylex.ts"
import { ChangedFiles, type DiffComment, DiffSide, FileLineRef } from "./Diff.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { diffReviewLabels } from "./locale/en/diffReview.ts"

const { t } = labels(diffReviewLabels)

// Code Review: review an agent's change and send it back with notes on its lines. Every changed
// file as a diff; hover a line (or Tab to it and use the arrows) and press + to write a comment
// there. Comments stay drafts, gathered in the bar at the top, until "Send to agent" sends them all
// at once, as one review. Each thread then shows where it stands: sent, or addressed with the
// agent's reply. The app owns the comments: adding, deleting and sending are requests.
//
//   DiffReview(h, { props: { id: "ws-4", files, comments, can: ["comment", "send"] },
//     onEmit: { RequestedAddComment: ..., RequestedDeleteComment: ..., RequestedSend: ..., RequestedLayout: ... } })

export const ReviewCommentState = Schema.Literals(["draft", "sent", "addressed", "resolved"])
export type ReviewCommentState = typeof ReviewCommentState.Type

export const ReviewComment = Schema.Struct({
	id: Schema.String,
	path: Schema.String,
	side: DiffSide,
	line: Schema.Number,
	body: Schema.String,
	/** who wrote it, by name */
	author: Schema.String,
	state: ReviewCommentState,
	/** the agent's answer once it acted on the comment */
	reply: Schema.optional(Schema.String),
})
export type ReviewComment = typeof ReviewComment.Type

export const ReviewFile = Schema.Struct({
	path: Schema.String,
	before: Schema.String,
	after: Schema.String,
	status: Schema.optional(Schema.Literals(["added", "removed", "modified", "renamed"])),
})
export type ReviewFile = typeof ReviewFile.Type

export const DiffReviewProps = Schema.Struct({
	id: Schema.String,
	files: Schema.Array(ReviewFile),
	comments: Schema.Array(ReviewComment),
	layout: Schema.optional(Schema.Literals(["unified", "split"])),
	/** "comment" lets the person write on lines; "send" sends the drafts */
	can: Schema.Array(Schema.Literals(["comment", "send"])),
	/** "Send to agent" by default */
	sendLabel: Schema.optional(Schema.String),
	/** the app's answer to the last send ("send") */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	label: Schema.optional(Schema.String),
	agentId: Schema.optional(Schema.String),
})
export type DiffReviewProps = typeof DiffReviewProps.Type

const DiffReviewModel = Schema.Struct({
	open: Schema.NullOr(FileLineRef),
	draft: Schema.String,
})
type DiffReviewModel = typeof DiffReviewModel.Type

const DiffReviewMessage = UiSchema.TaggedEnum({
	RequestedLayoutFiles: { layout: Schema.Literals(["unified", "split"]) },
	RequestedCommentFiles: { path: Schema.String, side: DiffSide, line: Schema.Number },
	OpenedCommentFiles: { path: Schema.String, comment: Schema.String },
	UpdatedDraft: { text: Schema.String },
	ClickedAdd: {},
	ClickedClose: {},
	ClickedDelete: { comment: Schema.String },
	ClickedSend: {},
	/** an agent writes a comment on a line in one step */
	RequestedComment: { path: Schema.String, side: DiffSide, line: Schema.Number, body: Schema.String },
})

export const DiffReviewEvents = UiSchema.TaggedEnum({
	RequestedLayout: { id: Schema.String, layout: Schema.Literals(["unified", "split"]) },
	/** keep a draft comment on a line */
	RequestedAddComment: { id: Schema.String, path: Schema.String, side: DiffSide, line: Schema.Number, body: Schema.String },
	RequestedDeleteComment: { id: Schema.String, comment: Schema.String },
	/** send every draft to the agent as one review; answer with outcome "send" */
	RequestedSend: { id: Schema.String, comments: Schema.Array(Schema.String) },
})

const drafts = (props: DiffReviewProps) => props.comments.filter((c) => c.state === "draft")
const sending = (props: DiffReviewProps) => props.outcome?._tag === "Pending"
const lineKey = (c: { readonly side: string; readonly line: number }) => `${c.side}:${c.line}`

/** The markers on one file's lines: one per line with comments, quiet once every comment there is done. */
export const markersOf = (comments: ReadonlyArray<ReviewComment>, path: string): ReadonlyArray<DiffComment> => {
	const threads = new Map<string, { side: DiffSide; line: number; count: number; open: boolean }>()
	for (const c of comments.filter((c) => c.path === path)) {
		const key = lineKey(c)
		const known = threads.get(key)
		const open = c.state === "draft" || c.state === "sent"
		threads.set(key, { side: c.side, line: c.line, count: (known?.count ?? 0) + 1, open: (known?.open ?? false) || open })
	}
	return [...threads.entries()].map(([id, t]) => ({ id, side: t.side, line: t.line, count: t.count, resolved: !t.open }))
}

const DiffReviewAgent = Agent.contract({
	component: "DiffReview",
	message: DiffReviewMessage,
	id: (props: DiffReviewProps) => props.agentId ?? `review:${props.id}`,
	label: (_model: DiffReviewModel, props) => props.label ?? "Review",
	snapshot: {
		schema: Schema.Struct({
			files: Schema.Array(Schema.String),
			comments: Schema.Array(Schema.Struct({ id: Schema.String, path: Schema.String, line: Schema.Number, body: Schema.String, state: Schema.String })),
		}),
		from: (_model, props) => ({
			files: props.files.map((f) => f.path),
			comments: props.comments.map(({ id, path, line, body, state }) => ({ id, path, line, body, state })),
		}),
	},
	actions: {
		RequestedComment: {
			description: "Write a draft comment on a line of a changed file: its path, side (after for added or unchanged lines) and 1-based line",
			consequential: false,
			enabled: (_m, props) => props.can.includes("comment"),
			check: (_m, props, m: { readonly path: string; readonly body: string }) =>
				!props.files.some((f) => f.path === m.path) ? `${m.path} isn't a changed file.` : m.body.trim() === "" ? "Write the comment." : undefined,
		},
		ClickedSend: {
			description: "Send every draft comment to the agent as one review",
			consequential: false,
			enabled: (_m, props) => props.can.includes("send") && drafts(props).length > 0,
		},
	},
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	bar: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		flexWrap: "wrap",
		paddingInline: space.lg,
		paddingBlock: space.md,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: `color-mix(in srgb, ${color.info} 35%, ${color.line})`,
		backgroundColor: `color-mix(in srgb, ${color.info} 6%, ${color.panel})`,
	},
	barText: { flexGrow: 1, minWidth: 0, margin: 0, fontSize: font.sm, color: color.fg },
	barHint: { color: color.muted },
	refusal: { margin: 0, fontSize: font.sm, color: color.danger },
	thread: { display: "flex", flexDirection: "column", gap: space.md, maxInlineSize: 600 },
	comment: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0 },
	head: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.xs, color: color.muted },
	author: { fontWeight: 600, color: color.fg },
	state: { paddingInline: space.sm, borderRadius: corner.pill, fontSize: font.xs, fontWeight: 500, backgroundColor: color.selected, color: color.muted },
	stateDraft: { backgroundColor: `color-mix(in srgb, ${color.warning} 14%, transparent)`, color: color.warning },
	stateSent: { backgroundColor: `color-mix(in srgb, ${color.info} 14%, transparent)`, color: color.info },
	stateDone: { backgroundColor: `color-mix(in srgb, ${color.success} 14%, transparent)`, color: color.success },
	body: { margin: 0, fontSize: font.sm, color: color.fg, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	reply: {
		margin: 0,
		marginInlineStart: space.md,
		paddingInlineStart: space.md,
		borderInlineStartWidth: 2,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.agent,
		fontSize: font.sm,
		color: color.fg,
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
	},
	replyWho: { display: "block", fontSize: font.xs, fontWeight: 600, color: color.agent },
	remove: { marginInlineStart: "auto" },
	box: {
		boxSizing: "border-box",
		inlineSize: "100%",
		minBlockSize: 72,
		padding: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		resize: "vertical",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	row: { display: "flex", alignItems: "center", gap: space.sm, justifyContent: "flex-end" },
	hint: { display: { default: "inline-flex", "@media (pointer: coarse)": "none" }, alignItems: "center", gap: space.xs, marginInlineEnd: "auto", fontSize: font.xs, color: color.faint },
})

const stateWords: Record<ReviewCommentState, string> = { draft: "Draft", sent: "Sent", addressed: "Addressed", resolved: "Resolved" }

export const DiffReview = Html.component({
	name: "DiffReview",
	props: DiffReviewProps,
	model: DiffReviewModel,
	message: DiffReviewMessage,
	events: DiffReviewEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, open: null }),
}).make({
	init: () => ({ open: null, draft: "" }),
	subscriptions: ($) => [DiffReviewAgent($)],
	update: {
		RequestedLayoutFiles: ($, { layout }) => $.emit(DiffReviewEvents.RequestedLayout({ id: $.props.id, layout })),
		RequestedCommentFiles: ($, ref) => ($.props.can.includes("comment") ? $.evolve({ open: ref, draft: "" }) : $.model),
		OpenedCommentFiles: ($, { path, comment }) => {
			const [side, line] = comment.split(":")
			const ref = { path, side: side === "before" ? "before" as const : "after" as const, line: Number(line) }
			const same = $.model.open !== null && $.model.open.path === path && lineKey($.model.open) === comment
			return $.evolve({ open: same ? null : ref, draft: "" })
		},
		UpdatedDraft: ($, { text }) => $.evolve({ draft: text }),
		ClickedAdd: ($) => {
			const open = $.model.open
			const body = $.model.draft.trim()
			if (open === null || body === "" || !$.props.can.includes("comment")) return $.model
			return $.evolve({ draft: "" }).emit(DiffReviewEvents.RequestedAddComment({ id: $.props.id, ...open, body }))
		},
		RequestedComment: ($, { path, side, line, body }) =>
			$.props.can.includes("comment") && body.trim() !== "" && $.props.files.some((f) => f.path === path)
				? $.evolve({ open: { path, side, line } }).emit(DiffReviewEvents.RequestedAddComment({ id: $.props.id, path, side, line, body: body.trim() }))
				: $.model,
		ClickedClose: ($) => $.evolve({ open: null, draft: "" }),
		ClickedDelete: ($, { comment }) =>
			$.props.comments.some((c) => c.id === comment && c.state === "draft") ? $.emit(DiffReviewEvents.RequestedDeleteComment({ id: $.props.id, comment })) : $.model,
		ClickedSend: ($) => {
			const ids = drafts($.props).map((c) => c.id)
			return ids.length === 0 || !$.props.can.includes("send") || sending($.props) ? $.model : $.evolve({ open: null }).emit(DiffReviewEvents.RequestedSend({ id: $.props.id, comments: ids }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const pending = drafts(props)
		const open = model.open
		const here = open === null ? [] : props.comments.filter((c) => c.path === open.path && c.side === open.side && c.line === open.line)
		const refusal = props.outcome?._tag === "Refused" ? props.outcome.reason : null
		const busy = sending(props)
		const commenting = props.can.includes("comment")
		return h.div.attrs(sx(styles.root)).children(
			pending.length > 0 && h.div.attrs({ role: "region", "aria-label": t(h, "diffReview.yourReview"), ...sx(styles.bar) }).children(
				h.p.attrs(sx(styles.barText)).children(
					t(h, "diffReview.formatcountOnFormatcount", { formatCount: countLabel(h, pending.length, "comment"), formatCount2: countLabel(h, new Set(pending.map((c) => c.path)).size, "file") }),
					h.span.attrs(sx(styles.barHint)).children(t(h, "diffReview.notSentYet")),
				),
				props.can.includes("send") && h.button
					.attrs({ type: "button", "aria-disabled": busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
					.on("click", DiffReviewMessage.ClickedSend())
					.children(ButtonLabel(h, busy, (props.sendLabel ?? t(h, "diffReview.sendToAgent")), t(h, "diffReview.sending"))),
			),
			refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
			ChangedFiles(h, {
				props: {
					id: props.id,
					agentId: `${props.agentId ?? `review:${props.id}`}:files`,
					label: props.label ?? t(h, "diffReview.changes"),
					files: props.files.map((f) => ({ ...f, comments: markersOf(props.comments, f.path) })),
					layout: props.layout ?? "unified",
					can: commenting ? ["comment"] : [],
					openComment: open,
				},
				onEmit: {
					RequestedLayout: ({ layout }) => DiffReviewMessage.RequestedLayoutFiles({ layout }),
					RequestedComment: ({ path, side, line }) => DiffReviewMessage.RequestedCommentFiles({ path, side, line }),
					RequestedOpenComment: ({ path, comment }) => DiffReviewMessage.OpenedCommentFiles({ path, comment }),
				},
				slots: {
					thread: h.div.attrs(sx(styles.thread)).children(
						here.map((c) => {
							const tone = c.state === "draft" ? styles.stateDraft : c.state === "sent" ? styles.stateSent : styles.stateDone
							return h.div.key(c.id).attrs(sx(styles.comment)).children(
								h.div.attrs(sx(styles.head)).children(
									h.span.attrs(sx(styles.author)).children(c.author),
									h.span.attrs(sx(styles.state, tone)).children(stateWords[c.state]),
									c.state === "draft" && h.button
										.attrs({ type: "button", "aria-label": t(h, "diffReview.deleteThisDraftComment"), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", style: styles.remove })) })
										.on("click", DiffReviewMessage.ClickedDelete({ comment: c.id }))
										.children(t(h, "diffReview.delete")),
								),
								h.p.attrs(sx(styles.body)).children(c.body),
								c.reply !== undefined && h.p.attrs(sx(styles.reply)).children(h.span.attrs(sx(styles.replyWho)).children(t(h, "diffReview.agent")), c.reply),
							)
						}),
						commenting && h.textarea
							.attrs({ "aria-label": here.length === 0 ? t(h, "diffReview.comment") : t(h, "diffReview.addAComment"), placeholder: here.length === 0 ? t(h, "diffReview.tellTheAgentWhat") : t(h, "diffReview.addAnotherComment"), ...sx(styles.box) })
							.value(model.draft)
							.on("input", ({ value }) => DiffReviewMessage.UpdatedDraft({ text: value }))
							.on("keydown", HtmlKeyboard.shortcuts([
								{ key: "Enter", mod: true, whileTyping: true, message: DiffReviewMessage.ClickedAdd() },
								{ key: "Escape", whileTyping: true, message: DiffReviewMessage.ClickedClose() },
							]), { preventDefault: true }),
						h.div.attrs(sx(styles.row)).children(
							commenting && KeyHint(h).children(h.span.attrs(sx(styles.hint)).children(Kbd(h, "mod+enter", { size: "sm" }), t(h, "diffReview.toAdd"))),
							h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", DiffReviewMessage.ClickedClose()).children(t(h, "diffReview.close")),
							commenting && h.button
								.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
								.disabled(model.draft.trim() === "")
								.on("click", DiffReviewMessage.ClickedAdd())
								.children(t(h, "diffReview.addComment")),
						),
					),
				},
			}),
		)
	},
})
