import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Outcome } from "./domain/Outcome.ts"
import { PlanState } from "./domain/Plan.ts"
import { Can } from "./domain/Permission.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Plan Review: an agent proposes a plan before it acts, and waits. The person approves it, and the
// agent starts, or asks for changes in a note, and the agent writes a new plan. Both are requests
// the app answers with `outcome`. Once answered, the plan says how. The browser draws it in
// PlanReview.ts, a phone in native/PlanReview.ts.

export { PlanState }

export const PlanReviewProps = /* @__PURE__ */ Schema.Struct({
	/** names the plan in events */
	id: Schema.String,
	/** what the agent will do, step by step, in order */
	steps: Schema.Array(Schema.String),
	/** a sentence before the steps: what the plan is for */
	summary: Schema.optional(Schema.String),
	/** "proposed" waits for an answer; "approved" and "revised" say how it was answered */
	state: PlanState,
	/** "answer" lets this person approve or ask for changes */
	can: Can(["answer"]),
	/** the app's answer to the last request: "approve" or "revise" */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** "Plan" by default */
	label: Schema.optional(Schema.String),
	agentId: Schema.optional(Schema.String),
})
export type PlanReviewProps = typeof PlanReviewProps.Type

export const PlanReviewModel = /* @__PURE__ */ Schema.Struct({
	/** the note field for changes is open */
	revising: Schema.Boolean,
	note: Schema.String,
})
export type PlanReviewModel = typeof PlanReviewModel.Type

export const PlanReviewMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedApprove: {},
	ClickedRevise: {},
	UpdatedNote: { text: Schema.String },
	ClickedSendNote: {},
	ClickedCancelNote: {},
})
export type PlanReviewMessage = typeof PlanReviewMessage.Type

export const PlanReviewEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** go ahead with the plan; answer with outcome "approve" */
	RequestedApprove: { id: Schema.String },
	/** write a new plan with this note; answer with outcome "revise" */
	RequestedRevise: { id: Schema.String, note: Schema.String },
})

/** The request on its way, if one is. */
export const pendingRequest = (props: PlanReviewProps) => (props.outcome?._tag === "Pending" ? props.outcome.request : null)
/** Why the app refused the last answer, if it did. */
export const refusalOf = (props: PlanReviewProps) => (props.outcome?._tag === "Refused" ? props.outcome.reason : null)
/** The person may answer now: the plan waits, they may, and nothing is on its way. */
export const answerable = (props: PlanReviewProps) => props.state === "proposed" && props.can.includes("answer") && pendingRequest(props) === null

const PlanReviewDefinition = /* @__PURE__ */ Component.define({
	name: "PlanReview",
	props: PlanReviewProps,
	model: PlanReviewModel,
	message: PlanReviewMessage,
	events: PlanReviewEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => model,
})

/** The plan with no view: hosts finish it with `Html.component(PlanReviewLogic)` or `Native.component(PlanReviewLogic)`. */
export const PlanReviewLogic = /* @__PURE__ */ PlanReviewDefinition.logic({
	init: () => ({ revising: false, note: "" }),
	update: ($, message) =>
		PlanReviewMessage.match(message, {
			ClickedApprove: () => (answerable($.props) ? $.evolve({ revising: false }).emit(PlanReviewEvents.RequestedApprove({ id: $.props.id })) : $.model),
			ClickedRevise: () => (answerable($.props) ? $.evolve({ revising: true }) : $.model),
			UpdatedNote: ({ text }) => $.evolve({ note: text }),
			ClickedSendNote: () => {
				const note = $.model.note.trim()
				return note === "" || !answerable($.props) ? $.model : $.evolve({ revising: false, note: "" }).emit(PlanReviewEvents.RequestedRevise({ id: $.props.id, note }))
			},
			ClickedCancelNote: () => $.evolve({ revising: false }),
		}),
})
