import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { MAX_RETRIES, PAUSE_AFTER, policyProblem, RunPolicy } from "./domain/RunPolicy.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// What a run policy editor is, on any host: retries, turning off after failures in a row, a budget
// per run, and an assistant proposing fixes when the policy has `watch`. The app keeps the policy; each change asks for the whole new one, and a change the
// rules refuse asks for nothing. The browser's view is RunPolicy.ts, the phone's native/RunPolicy.ts.

export { RunPolicy } from "./domain/RunPolicy.ts"

export const RunPolicyProps = /* @__PURE__ */ Schema.Struct({
	/** what it governs, for screen readers: "Lead intake's runs" */
	label: Schema.String,
	policy: RunPolicy,
	/** false shows the policy without changing it */
	editable: Schema.optional(Schema.Boolean),
	/** the automation was turned off by the policy: "Turned off after 5 failed runs in a row." */
	paused: Schema.optional(Schema.NullOr(Schema.String)),
	/** the choices for turning off; 3, 5, 10 and 25 by default */
	pauseChoices: Schema.optional(Schema.Array(Schema.Number)),
	/** who proposes fixes when the policy has `watch`: "Relay" */
	assistant: Schema.optional(Schema.String),
})
export type RunPolicyProps = typeof RunPolicyProps.Type

/** `budget` is the field as typed, so a half-typed number isn't lost. */
export const RunPolicyModel = /* @__PURE__ */ Schema.Struct({ budget: Schema.String })
export type RunPolicyModel = typeof RunPolicyModel.Type

export const RunPolicyMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedRetries: { retries: Schema.Number },
	/** 0 for never */
	PickedPauseAfter: { after: Schema.Number },
	TypedBudget: { text: Schema.String },
	/** leaving the budget field keeps what's typed, or restores the policy's */
	CommittedBudget: {},
	ToggledBudget: { on: Schema.Boolean },
	ToggledWatch: { on: Schema.Boolean },
	ClickedTurnOn: {},
})

export const RunPolicyEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** keep this policy */
	RequestedPolicy: { policy: RunPolicy },
	/** the policy turned it off: turn it back on */
	RequestedTurnOn: {},
})

/** The turning-off choices in force. */
export const pauseChoicesOf = (props: RunPolicyProps): ReadonlyArray<number> => props.pauseChoices ?? PAUSE_AFTER
export const retryChoices: ReadonlyArray<number> = Array.from({ length: MAX_RETRIES + 1 }, (_, i) => i)

const budgetText = (policy: RunPolicy) => (policy.budget === null ? "" : String(policy.budget))

const RunPolicyDefinition = /* @__PURE__ */ Component.define({
	name: "RunPolicy",
	props: RunPolicyProps,
	model: RunPolicyModel,
	message: RunPolicyMessage,
	events: RunPolicyEvents,
	reads: { locale: localeSource, theme: themeSource },
})

export const RunPolicyLogic = /* @__PURE__ */ RunPolicyDefinition.logic({
	init: ($) => ({ budget: budgetText($.props.policy) }),
	update: ($, message) => {
		const policy = $.props.policy
		const change = (next: RunPolicy) =>
			$.props.editable === false || policyProblem(next) !== undefined || JSON.stringify(next) === JSON.stringify(policy)
				? $.model
				: $.emit(RunPolicyEvents.RequestedPolicy({ policy: next }))
		return RunPolicyMessage.match(message, {
			PickedRetries: ({ retries }) => change({ ...policy, retries }),
			PickedPauseAfter: ({ after }) => change({ ...policy, pauseAfter: after === 0 ? null : after }),
			TypedBudget: ({ text }) => ($.props.editable === false ? $.model : $.evolve({ budget: text })),
			CommittedBudget: () => {
				const value = Number($.model.budget.trim())
				const next = { ...policy, budget: $.model.budget.trim() === "" ? null : value }
				return policyProblem(next) === undefined ? change(next) : $.evolve({ budget: budgetText(policy) })
			},
			ToggledBudget: ({ on }) => {
				const next = { ...policy, budget: on ? (policy.budget ?? 100) : null }
				return $.props.editable === false || (policy.budget !== null) === on
					? $.model
					: $.evolve({ budget: budgetText(next) }).emit(RunPolicyEvents.RequestedPolicy({ policy: next }))
			},
			ToggledWatch: ({ on }) => (policy.watch === undefined ? $.model : change({ ...policy, watch: on })),
			ClickedTurnOn: () => ($.props.paused == null || $.props.editable === false ? $.model : $.emit(RunPolicyEvents.RequestedTurnOn())),
		})
	},
})
