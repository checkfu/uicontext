import { Html, HtmlKeyboard } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { buttonStyle, ButtonLabel } from "./Button.ts"
import { Kbd, KeyHint } from "./Kbd.ts"
import { sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, space, state, stroke, weight } from "./tokens.stylex.ts"
import { ChangedFiles, type DiffComment, type DiffSide } from "./Diff.ts"
import type { ReviewComment, ReviewCommentState } from "./domain/Diff.ts"
import { type DiffReviewModel, DiffReviewLogic, DiffReviewMessage, type DiffReviewProps, drafts, lineKey, refusalOf, type ReviewVerdict, sending, threadAt, verdictProblem } from "./DiffReview.core.ts"
import type { DiffReviewMessage as DiffReviewMessageType } from "./DiffReview.core.ts"
import { countLabel, labels } from "./Locale.ts"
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

export { DiffReviewEvents, DiffReviewLogic, DiffReviewMessage, DiffReviewProps, ReviewComment, ReviewCommentState, ReviewFile, ReviewVerdict, verdictProblem } from "./DiffReview.core.ts"
export type { DiffReviewModel } from "./DiffReview.core.ts"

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
		ClickedVerdict: {
			description: "End the review: approve the change, request changes, or only comment; sends the summary and every draft",
			consequential: true,
			enabled: (_m, props) => props.can.includes("verdict"),
			check: (model: DiffReviewModel, props, m: { readonly verdict: ReviewVerdict }) => {
				const problem = verdictProblem(props, m.verdict, model.summary)
				return problem === "own" ? "This is your own change." : problem === "empty" ? "Write a summary or a comment first." : undefined
			},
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
		borderColor: tint.infoEdge,
		backgroundColor: `color-mix(in srgb, ${color.info} 6%, ${color.panel})`,
	},
	barText: { flexGrow: 1, minWidth: 0, margin: 0, fontSize: font.sm, color: color.fg },
	barHint: { color: color.muted },
	verdictBar: { display: "flex", flexDirection: "column", gap: space.sm, padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.raised },
	verdictHead: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", margin: 0, fontSize: font.sm, color: color.fg },
	verdictTitle: { fontWeight: weight.medium },
	verdictLast: { marginInlineStart: "auto", fontSize: font.xs, color: color.muted },
	summary: {
		boxSizing: "border-box", inlineSize: "100%", minBlockSize: density.field, padding: space.md,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: { default: color.controlLine, ":focus-visible": color.focusRing }, borderRadius: corner.control,
		backgroundColor: color.panel, color: color.fg, fontFamily: "inherit", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" }, resize: "vertical",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	verdictRow: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", justifyContent: "flex-end" },
	blocked: { opacity: state.disabled, cursor: "not-allowed" },
	verdictNote: { marginInlineEnd: "auto", fontSize: font.xs, color: color.muted },
	refusal: { margin: 0, fontSize: font.sm, color: color.danger },
	thread: { display: "flex", flexDirection: "column", gap: space.md, maxInlineSize: 600 },
	comment: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0 },
	head: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.xs, color: color.muted },
	author: { fontWeight: weight.semibold, color: color.fg },
	state: { paddingInline: space.sm, borderRadius: corner.pill, fontSize: font.xs, fontWeight: weight.medium, backgroundColor: color.selected, color: color.muted },
	stateDraft: { backgroundColor: tint.warningSoft, color: color.warning },
	stateSent: { backgroundColor: tint.infoSoft, color: color.info },
	stateDone: { backgroundColor: tint.successSoft, color: color.success },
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
	replyWho: { display: "block", fontSize: font.xs, fontWeight: weight.semibold, color: color.agent },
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	row: { display: "flex", alignItems: "center", gap: space.sm, justifyContent: "flex-end" },
	hint: { display: { default: "inline-flex", "@media (pointer: coarse)": "none" }, alignItems: "center", gap: space.xs, marginInlineEnd: "auto", fontSize: font.xs, color: color.faint },
})

const lastKey = { approve: "diffReview.youApproved", changes: "diffReview.youAskedForChanges", comment: "diffReview.youCommented" } as const

/** The bar that ends a review: what's drafted, a summary, and Comment, Request changes or Approve. */
const VerdictBar = (h: Html.H<DiffReviewMessageType>, props: DiffReviewProps, model: DiffReviewModel) => {
	const pending = drafts(props)
	const busy = sending(props)
	const problem = (v: ReviewVerdict) => verdictProblem(props, v, model.summary)
	const button = (v: ReviewVerdict, label: string, look: Parameters<typeof buttonStyle>[0]) =>
		h.button.attrs({ type: "button", "aria-disabled": busy || problem(v) !== null ? "true" : undefined, ...sx(...buttonStyle(look), problem(v) !== null && styles.blocked) })
			.on("click", DiffReviewMessage.ClickedVerdict({ verdict: v }))
			.children(label)
	return h.div.attrs({ role: "region", "aria-label": t(h, "diffReview.yourReview"), ...sx(styles.verdictBar) }).children(
		h.p.attrs(sx(styles.verdictHead)).children(
			h.span.attrs(sx(styles.verdictTitle)).children(t(h, "diffReview.yourReview")),
			h.span.attrs(sx(styles.barHint)).children(pending.length === 0 ? t(h, "diffReview.noCommentsYet") : t(h, "diffReview.formatcountOnFormatcount", { formatCount: countLabel(h, pending.length, "comment"), formatCount2: countLabel(h, new Set(pending.map((c) => c.path)).size, "file") })),
			props.verdict !== undefined && h.span.attrs(sx(styles.verdictLast)).children(t(h, lastKey[props.verdict])),
		),
		h.textarea.attrs({ "aria-label": t(h, "diffReview.summary"), placeholder: t(h, "diffReview.summaryHint"), rows: "2", ...sx(styles.summary) })
			.value(model.summary)
			.on("input", ({ value }) => DiffReviewMessage.UpdatedSummary({ text: value })),
		h.div.attrs(sx(styles.verdictRow)).children(
			props.own === true && h.span.attrs(sx(styles.verdictNote)).children(t(h, "diffReview.ownChange")),
			button("comment", t(h, "diffReview.comment"), { size: "sm", emphasis: "ghost" }),
			button("changes", t(h, "diffReview.requestChanges"), { size: "sm", emphasis: "outline" }),
			button("approve", busy ? t(h, "diffReview.sending") : t(h, "diffReview.approve"), { size: "sm", tone: "primary" }),
		),
	)
}

const stateWords: Record<ReviewCommentState, string> = { draft: "Draft", sent: "Sent", addressed: "Addressed", resolved: "Resolved" }

export const DiffReview = /* @__PURE__ */ Html.component(DiffReviewLogic).make({
	subscriptions: ($) => [DiffReviewAgent($)],
	view: (h, model) => {
		const props = h.props
		const pending = drafts(props)
		const open = model.open
		const here = threadAt(props, open)
		const refusal = refusalOf(props)
		const busy = sending(props)
		const commenting = props.can.includes("comment")
		const verdict = props.can.includes("verdict")
		return h.div.attrs(sx(styles.root)).children(
			verdict && VerdictBar(h, props, model),
			!verdict && pending.length > 0 && h.div.attrs({ role: "region", "aria-label": t(h, "diffReview.yourReview"), ...sx(styles.bar) }).children(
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
					files: props.files.map((f) => ({ ...f, comments: markersOf(props.comments, f.path), ...(props.viewed?.[f.path] === undefined ? {} : { viewed: props.viewed[f.path] }) })),
					layout: props.layout ?? "unified",
					can: props.can.filter((c) => c !== "send" && c !== "verdict"),
					openComment: open,
				},
				onEmit: {
					RequestedLayout: ({ layout }) => DiffReviewMessage.RequestedLayoutFiles({ layout }),
					RequestedComment: ({ path, side, line }) => DiffReviewMessage.RequestedCommentFiles({ path, side, line }),
					RequestedOpenComment: ({ path, comment }) => DiffReviewMessage.OpenedCommentFiles({ path, comment }),
					RequestedViewed: ({ path, viewed }) => DiffReviewMessage.ToggledViewed({ path, viewed }),
					RequestedOpen: ({ path, line }) => DiffReviewMessage.PressedOpenFile({ path, line }),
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
