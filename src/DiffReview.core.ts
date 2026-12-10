import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { DiffSide, ReviewComment, ReviewCommentState, ViewedState } from "./domain/Diff.ts"
import { Outcome } from "./domain/Outcome.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Code review's core: the change, its comments, the line being commented on and the draft there.
// Comments stay drafts until Send sends them all as one review; adding, deleting and sending are
// requests the app answers. The browser draws it in DiffReview.ts, a phone in native/DiffReview.ts.

export { ReviewComment, ReviewCommentState, ViewedState }

export const ReviewFile = /* @__PURE__ */ Schema.Struct({
	path: Schema.String,
	before: Schema.String,
	after: Schema.String,
	status: Schema.optional(Schema.Literals(["added", "removed", "modified", "renamed"])),
})
export type ReviewFile = typeof ReviewFile.Type

/** How a review ends: the change is good, it needs changes, or only notes. */
export const ReviewVerdict = /* @__PURE__ */ Schema.Literals(["approve", "changes", "comment"])
export type ReviewVerdict = typeof ReviewVerdict.Type

export const DiffReviewProps = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	files: Schema.Array(ReviewFile),
	comments: Schema.Array(ReviewComment),
	layout: Schema.optional(Schema.Literals(["unified", "split"])),
	/** "comment" lets the person write on lines; "send" sends the drafts; "verdict" ends the review with Approve, Request changes or Comment and a summary; "view" lets them mark a file viewed; "open" opens a file at its first change; "copy" copies a file's path; "download" saves a file as it reads after */
	can: Schema.Array(Schema.Literals(["comment", "send", "verdict", "view", "open", "copy", "download"])),
	/** the person's last verdict on this change, shown on the review bar ("verdict") */
	verdict: Schema.optional(ReviewVerdict),
	/** the change is the person's own: they can comment but not approve or request changes */
	own: Schema.optional(Schema.Boolean),
	/** the files the person marked, by path: viewed folds away, changed says it reads differently now (see `viewedStates`) */
	viewed: Schema.optional(Schema.Record(Schema.String, ViewedState)),
	/** "Send to agent" by default */
	sendLabel: Schema.optional(Schema.String),
	/** the app's answer to the last send ("send") */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	label: Schema.optional(Schema.String),
	agentId: Schema.optional(Schema.String),
	/** Native: the review is its own scroll and draws only the files near the view, for hundreds of files */
	scroll: Schema.optional(Schema.Boolean),
})
export type DiffReviewProps = typeof DiffReviewProps.Type

/** A line of a changed file: its path, which side and its 1-based number there. */
export const ReviewLineRef = /* @__PURE__ */ Schema.Struct({ path: Schema.String, side: DiffSide, line: Schema.Number })
export type ReviewLineRef = typeof ReviewLineRef.Type

export const DiffReviewModel = /* @__PURE__ */ Schema.Struct({
	/** the line whose thread is open */
	open: Schema.NullOr(ReviewLineRef),
	draft: Schema.String,
	/** the review's summary, sent with the verdict */
	summary: Schema.String,
})
export type DiffReviewModel = typeof DiffReviewModel.Type

export const DiffReviewMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedLayoutFiles: { layout: Schema.Literals(["unified", "split"]) },
	RequestedCommentFiles: { path: Schema.String, side: DiffSide, line: Schema.Number },
	/** a line's thread, by "side:line" */
	OpenedCommentFiles: { path: Schema.String, comment: Schema.String },
	UpdatedDraft: { text: Schema.String },
	ClickedAdd: {},
	ClickedClose: {},
	ClickedDelete: { comment: Schema.String },
	ClickedSend: {},
	UpdatedSummary: { text: Schema.String },
	ClickedVerdict: { verdict: ReviewVerdict },
	/** the person marked a file viewed, or took the mark off */
	ToggledViewed: { path: Schema.String, viewed: Schema.Boolean },
	/** the person pressed a file's path, to open it where its change starts */
	PressedOpenFile: { path: Schema.String, line: Schema.Number },
	/** an agent writes a comment on a line in one step */
	RequestedComment: { path: Schema.String, side: DiffSide, line: Schema.Number, body: Schema.String },
})
export type DiffReviewMessage = typeof DiffReviewMessage.Type

export const DiffReviewEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedLayout: { id: Schema.String, layout: Schema.Literals(["unified", "split"]) },
	/** keep a draft comment on a line */
	RequestedAddComment: { id: Schema.String, path: Schema.String, side: DiffSide, line: Schema.Number, body: Schema.String },
	RequestedDeleteComment: { id: Schema.String, comment: Schema.String },
	/** send every draft to the agent as one review; answer with outcome "send" */
	RequestedSend: { id: Schema.String, comments: Schema.Array(Schema.String) },
	/** end the review: the verdict, its summary and every draft comment; answer with outcome */
	RequestedVerdict: { id: Schema.String, verdict: ReviewVerdict, summary: Schema.String, comments: Schema.Array(Schema.String) },
	/** mark a file viewed as it reads now, or take the mark off */
	RequestedViewed: { id: Schema.String, path: Schema.String, viewed: Schema.Boolean },
	/** open a file at `line` (1-based, in the after text), where its change starts */
	RequestedOpen: { id: Schema.String, path: Schema.String, line: Schema.Number },
})

/** The comments not sent yet. */
export const drafts = (props: DiffReviewProps) => props.comments.filter((c) => c.state === "draft")
/** The review is on its way to the agent. */
export const sending = (props: DiffReviewProps) => props.outcome?._tag === "Pending"
/** Why the app refused the last send, if it did. */
export const refusalOf = (props: DiffReviewProps) => (props.outcome?._tag === "Refused" ? props.outcome.reason : null)
/**
 * Why a verdict can't go now, or null: your own change can't be approved or sent back, and a
 * request for changes or a plain comment needs a summary or a comment to say what.
 */
export const verdictProblem = (props: Pick<DiffReviewProps, "own" | "comments">, verdict: ReviewVerdict, summary: string): "own" | "empty" | null =>
	verdict !== "comment" && props.own === true ? "own"
		: verdict !== "approve" && summary.trim() === "" && !props.comments.some((c) => c.state === "draft") ? "empty"
			: null

/** A line's key among a file's threads: "after:12". */
export const lineKey = (c: { readonly side: string; readonly line: number }) => `${c.side}:${c.line}`
/** The comments on the open line. */
export const threadAt = (props: DiffReviewProps, open: ReviewLineRef | null) =>
	open === null ? [] : props.comments.filter((c) => c.path === open.path && c.side === open.side && c.line === open.line)

const DiffReviewDefinition = /* @__PURE__ */ Component.define({
	name: "DiffReview",
	props: DiffReviewProps,
	model: DiffReviewModel,
	message: DiffReviewMessage,
	events: DiffReviewEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => ({ ...model, open: null }),
})

/** The review with no view: hosts finish it with `Html.component(DiffReviewLogic)` or `Native.component(DiffReviewLogic)`. */
export const DiffReviewLogic = /* @__PURE__ */ DiffReviewDefinition.logic({
	init: () => ({ open: null, draft: "", summary: "" }),
	update: ($, message) =>
		DiffReviewMessage.match(message, {
			RequestedLayoutFiles: ({ layout }) => $.emit(DiffReviewEvents.RequestedLayout({ id: $.props.id, layout })),
			RequestedCommentFiles: (ref) => ($.props.can.includes("comment") ? $.evolve({ open: ref, draft: "" }) : $.model),
			OpenedCommentFiles: ({ path, comment }) => {
				const [side, line] = comment.split(":")
				const ref = { path, side: side === "before" ? "before" as const : "after" as const, line: Number(line) }
				const same = $.model.open !== null && $.model.open.path === path && lineKey($.model.open) === comment
				return $.evolve({ open: same ? null : ref, draft: "" })
			},
			UpdatedDraft: ({ text }) => $.evolve({ draft: text }),
			ClickedAdd: () => {
				const open = $.model.open
				const body = $.model.draft.trim()
				if (open === null || body === "" || !$.props.can.includes("comment")) return $.model
				return $.evolve({ draft: "" }).emit(DiffReviewEvents.RequestedAddComment({ id: $.props.id, ...open, body }))
			},
			RequestedComment: ({ path, side, line, body }) =>
				$.props.can.includes("comment") && body.trim() !== "" && $.props.files.some((f) => f.path === path)
					? $.evolve({ open: { path, side, line } }).emit(DiffReviewEvents.RequestedAddComment({ id: $.props.id, path, side, line, body: body.trim() }))
					: $.model,
			ClickedClose: () => $.evolve({ open: null, draft: "" }),
			ToggledViewed: ({ path, viewed }) =>
				$.props.can.includes("view") && $.props.files.some((f) => f.path === path) ? $.emit(DiffReviewEvents.RequestedViewed({ id: $.props.id, path, viewed })) : $.model,
			PressedOpenFile: ({ path, line }) =>
				$.props.can.includes("open") && $.props.files.some((f) => f.path === path) ? $.emit(DiffReviewEvents.RequestedOpen({ id: $.props.id, path, line })) : $.model,
			ClickedDelete: ({ comment }) =>
				$.props.comments.some((c) => c.id === comment && c.state === "draft") ? $.emit(DiffReviewEvents.RequestedDeleteComment({ id: $.props.id, comment })) : $.model,
			UpdatedSummary: ({ text }) => $.evolve({ summary: text }),
			ClickedVerdict: ({ verdict }) =>
				!$.props.can.includes("verdict") || sending($.props) || verdictProblem($.props, verdict, $.model.summary) !== null ? $.model
					: $.evolve({ open: null, summary: "" }).emit(DiffReviewEvents.RequestedVerdict({ id: $.props.id, verdict, summary: $.model.summary.trim(), comments: drafts($.props).map((c) => c.id) })),
			ClickedSend: () => {
				const ids = drafts($.props).map((c) => c.id)
				return ids.length === 0 || !$.props.can.includes("send") || sending($.props) ? $.model : $.evolve({ open: null }).emit(DiffReviewEvents.RequestedSend({ id: $.props.id, comments: ids }))
			},
		}),
})
