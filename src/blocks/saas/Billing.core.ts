import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Outcome, pendingOf } from "../../domain/Outcome.ts"
import { BillingPlan, BillingUsage, Invoice } from "../../domain/Saas.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"

// The billing page on either host: its props, its state, what it asks the app for, why someone may
// cancel, and the rules. Each host draws it its own way.

export const BillingProps = /* @__PURE__ */ Schema.Struct({
	/** 2 when the block is part of a page with its own `h1`, such as one Settings page holding several */
	headingLevel: Schema.optional(Schema.Literals([1, 2])),
	currency: Schema.String,
	plan: BillingPlan,
	usage: Schema.Array(BillingUsage),
	/** the card on file, or null */
	card: Schema.NullOr(Schema.Struct({ brand: Schema.String, last4: Schema.String, expires: Schema.String })),
	billingEmail: Schema.String,
	invoices: Schema.Array(Invoice),
	/** when the first invoice comes, said while there are none: "December 14" */
	firstInvoice: Schema.optional(Schema.String),
	/** the app's answer: request `cancel`, `resume`, or `plan` for a change made in the app's plan dialog */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	locale: Schema.optional(Schema.String),
	/** what the app does from here; all three when left out. An app that changes plans, cards or the email elsewhere leaves them out. */
	can: Schema.optional(Schema.Array(Schema.Literals(["changePlan", "updateCard", "editEmail"]))),
})
export type BillingProps = typeof BillingProps.Type

export const cancelReasons = [
	{ value: "price", label: "It costs too much" },
	{ value: "features", label: "It’s missing something we need" },
	{ value: "switching", label: "We’re moving to another tool" },
	{ value: "pause", label: "We’re pausing the project" },
	{ value: "other", label: "Something else" },
] as const

export const BillingModel = /* @__PURE__ */ Schema.Struct({
	cancelling: Schema.Boolean,
	reason: Schema.NullOr(Schema.String),
	note: Schema.String,
})
export type BillingModel = typeof BillingModel.Type

const BillingMessageFields = {
	ClickedChangePlan: {},
	ClickedCancel: {},
	ClosedCancel: {},
	PickedReason: { reason: Schema.String },
	UpdatedNote: { note: Schema.String },
	ConfirmedCancel: {},
	ClickedResume: {},
	ClickedUpdateCard: {},
	ClickedEditEmail: {},
}

export const BillingMessage = /* @__PURE__ */ UiSchema.TaggedEnum(BillingMessageFields)

export const BillingEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedChangePlan: {},
	/** end the plan at the period's end; the reason and note are optional feedback */
	RequestedCancel: { reason: Schema.NullOr(Schema.String), note: Schema.String },
	RequestedResume: {},
	RequestedUpdateCard: {},
	RequestedEditEmail: {},
})

/** Whether the app answers `action` from this page. */
export const billingCan = (props: BillingProps, action: "changePlan" | "updateCard" | "editEmail") => props.can === undefined || props.can.includes(action)

const BillingDefinition = /* @__PURE__ */ Component.define({
	name: "Billing",
	props: BillingProps,
	model: BillingModel,
	message: BillingMessage,
	events: BillingEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => ({ ...model, cancelling: false }),
})

/** The billing page with no view: `Html.component(BillingLogic)` and `Native.component(BillingLogic)` draw it. One request runs at a time. */
export const BillingLogic = BillingDefinition.logic({
	init: () => ({ cancelling: false, reason: null, note: "" }),
	update: {
		ClickedChangePlan: ($) => (pendingOf($.props.outcome) === null ? $.emit(BillingEvents.RequestedChangePlan()) : $.model),
		ClickedCancel: ($) => $.evolve({ cancelling: true }),
		ClosedCancel: ($) => $.evolve({ cancelling: false }),
		PickedReason: ($, { reason }) => $.evolve({ reason }),
		UpdatedNote: ($, { note }) => $.evolve({ note }),
		ConfirmedCancel: ($) =>
			pendingOf($.props.outcome) === null ? $.evolve({ cancelling: false }).emit(BillingEvents.RequestedCancel({ reason: $.model.reason, note: $.model.note.trim() })) : $.model,
		ClickedResume: ($) => (pendingOf($.props.outcome) === null ? $.emit(BillingEvents.RequestedResume()) : $.model),
		ClickedUpdateCard: ($) => $.emit(BillingEvents.RequestedUpdateCard()),
		ClickedEditEmail: ($) => $.emit(BillingEvents.RequestedEditEmail()),
	},
})
