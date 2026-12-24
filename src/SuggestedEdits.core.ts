import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { type Block, plainText } from "./Blocks.ts"
import { Actor } from "./domain/Actor.ts"
import { BlockChange } from "./domain/BlockChanges.ts"
import { localeSource } from "./locale/key.ts"
import { labels, type LabelOwner } from "./locale/labels.ts"
import { suggestedEditsLabels } from "./locale/en/suggestedEdits.ts"
import { themeSource } from "./theme/key.ts"

const { t } = labels(suggestedEditsLabels)

// Suggested edits to a page, on any host: an agent's or a model's proposed body, listed change by
// change (../domain/BlockChanges.ts) for a person to accept or reject one at a time, or all at once.
// Nothing changes the page until a person accepts; a change the page moved under since says so and
// offers Accept anyway. The browser draws it in ./SuggestedEdits.ts, a phone in ./native/SuggestedEdits.ts.

export const ChangeDecision = /* @__PURE__ */ Schema.Literals(["pending", "accepted", "rejected"])
export type ChangeDecision = typeof ChangeDecision.Type

export const ReviewedChange = /* @__PURE__ */ Schema.Struct({
	change: BlockChange,
	decision: ChangeDecision,
	/** the page moved under it since: its block was edited, or is gone */
	conflict: Schema.optional(Schema.NullOr(Schema.Literals(["edited", "gone"]))),
})
export type ReviewedChange = typeof ReviewedChange.Type

export const SuggestedEditsProps = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** who suggested it: an agent, a routine, a person */
	by: Actor,
	/** what it says it changes: "Tightened the wording and added a checklist" */
	summary: Schema.String,
	changes: Schema.Array(ReviewedChange),
	/** "review" when the reader may accept and reject; read-only without it */
	can: Schema.optional(Schema.Array(Schema.Literal("review"))),
	/** what went wrong with the last answer, as a sentence */
	notice: Schema.optional(Schema.String),
})
export type SuggestedEditsProps = typeof SuggestedEditsProps.Type

/** The answers on their way, so a second press sends nothing until the change's decision moves. */
export const SuggestedEditsModel = /* @__PURE__ */ Schema.Struct({ sent: Schema.Array(Schema.Number) })
export type SuggestedEditsModel = typeof SuggestedEditsModel.Type

export const SuggestedEditsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedAccept: { index: Schema.Number },
	ClickedAcceptAnyway: { index: Schema.Number },
	ClickedReject: { index: Schema.Number },
	ClickedAcceptAll: {},
	ClickedRejectAll: {},
})
export type SuggestedEditsMessage = typeof SuggestedEditsMessage.Type

export const SuggestedEditsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** take one change into the page; `force` over a conflict */
	RequestedAccept: { id: Schema.String, index: Schema.Number, force: Schema.Boolean },
	RequestedReject: { id: Schema.String, index: Schema.Number },
	/** every change still pending, one way */
	RequestedSettle: { id: Schema.String, how: Schema.Literals(["accept", "reject"]) },
})

export const canReview = (props: SuggestedEditsProps) => props.can === undefined || props.can.includes("review")

/** The changes still to decide, and not on their way. */
export const pendingOf = (model: SuggestedEditsModel, props: SuggestedEditsProps) =>
	props.changes.filter((c) => c.decision === "pending" && !model.sent.includes(c.change.index))

/** What a block says, for one line of a change: its words, or what it is. */
export const blockLine = (block: Block | null): string => {
	if (block === null) return ""
	const text = plainText(block.content).trim()
	if (text !== "") return text
	switch (block.type) {
		case "divider":
			return "Divider"
		case "table":
			return `Table, ${block.table?.rows.length ?? 0} rows`
		case "image":
			return "Picture"
		default:
			return block.embed?.title ?? "Empty line"
	}
}

const SuggestedEditsDefinition = /* @__PURE__ */ Component.define({
	name: "SuggestedEdits",
	props: SuggestedEditsProps,
	model: SuggestedEditsModel,
	message: SuggestedEditsMessage,
	events: SuggestedEditsEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: false,
})

/** Suggested edits with no view: hosts finish it with `Html.component(SuggestedEditsLogic)` or `Native.component(SuggestedEditsLogic)`. */
export const SuggestedEditsLogic = /* @__PURE__ */ SuggestedEditsDefinition.logic({
	init: () => ({ sent: [] }),
	update: ($, message) => {
		// a decision that moved frees its change; a conflict the app reports frees it too
		const settled = $.model.sent.filter((i) => $.props.changes.some((c) => c.change.index === i && c.decision === "pending" && (c.conflict ?? null) === null))
		const pending = (index: number) => canReview($.props) && $.props.changes.some((c) => c.change.index === index && c.decision === "pending") && !settled.includes(index)
		const send = (indexes: ReadonlyArray<number>) => $.evolve({ sent: [...settled, ...indexes] })
		return SuggestedEditsMessage.match(message, {
			ClickedAccept: ({ index }) => (pending(index) ? send([index]).emit(SuggestedEditsEvents.RequestedAccept({ id: $.props.id, index, force: false })) : $.model),
			ClickedAcceptAnyway: ({ index }) => (pending(index) ? send([index]).emit(SuggestedEditsEvents.RequestedAccept({ id: $.props.id, index, force: true })) : $.model),
			ClickedReject: ({ index }) => (pending(index) ? send([index]).emit(SuggestedEditsEvents.RequestedReject({ id: $.props.id, index })) : $.model),
			ClickedAcceptAll: () => {
				const left = $.props.changes.filter((c) => pending(c.change.index)).map((c) => c.change.index)
				return left.length === 0 ? $.model : send(left).emit(SuggestedEditsEvents.RequestedSettle({ id: $.props.id, how: "accept" }))
			},
			ClickedRejectAll: () => {
				const left = $.props.changes.filter((c) => pending(c.change.index)).map((c) => c.change.index)
				return left.length === 0 ? $.model : send(left).emit(SuggestedEditsEvents.RequestedSettle({ id: $.props.id, how: "reject" }))
			},
		})
	},
})

/** Whether a change was sent and its answer hasn't come. */
export const waiting = (model: SuggestedEditsModel, change: ReviewedChange) =>
	change.decision === "pending" && (change.conflict ?? null) === null && model.sent.includes(change.change.index)

/** What a change does, in a word: "Added", "Removed", "Changed". */
export const changeKindText = (from: LabelOwner, kind: "added" | "removed" | "changed") =>
	t(from, kind === "added" ? "suggestedEdits.added" : kind === "removed" ? "suggestedEdits.removed" : "suggestedEdits.changed")

/** How far the review is: "3 changes", "2 of 3 left", "All reviewed". */
export const reviewText = (from: LabelOwner, props: SuggestedEditsProps) => {
	const total = props.changes.length
	const left = props.changes.filter((c) => c.decision === "pending").length
	return left === total
		? total === 1 ? t(from, "suggestedEdits.oneChange") : t(from, "suggestedEdits.changes", { count: String(total) })
		: left === 0 ? t(from, "suggestedEdits.allReviewed") : t(from, "suggestedEdits.left", { left: String(left), total: String(total) })
}
