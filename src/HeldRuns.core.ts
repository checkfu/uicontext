import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// What runs held back are, on any host: events an automation kept instead of running, while it was
// off or paused, with Run them and Discard. Discarding asks first; it can't be undone. The browser's
// view is HeldRuns.ts, the phone's native/HeldRuns.ts.

export const HeldRunsProps = /* @__PURE__ */ Schema.Struct({
	count: Schema.Number,
	/** why they're held, in the app's words: "They arrived while the workflow was off." */
	reason: Schema.optional(Schema.String),
	/** when the oldest arrived, in words: "2 hours ago" */
	oldest: Schema.optional(Schema.String),
	/** a request is on its way: both actions wait */
	busy: Schema.optional(Schema.Boolean),
})
export type HeldRunsProps = typeof HeldRunsProps.Type

export const HeldRunsModel = /* @__PURE__ */ Schema.Struct({ confirming: Schema.Boolean })

export const HeldRunsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedRun: {},
	ClickedDiscard: {},
	ConfirmedDiscard: {},
	CancelledDiscard: {},
})

export const HeldRunsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** run every held one now, in the order they arrived */
	RequestedRun: {},
	/** drop them all; they won't run */
	RequestedDiscard: {},
})

/** Whether the actions can be taken: something is held and nothing is on its way. */
export const actionable = (props: HeldRunsProps) => props.count > 0 && props.busy !== true

const HeldRunsDefinition = /* @__PURE__ */ Component.define({
	name: "HeldRuns",
	props: HeldRunsProps,
	model: HeldRunsModel,
	message: HeldRunsMessage,
	events: HeldRunsEvents,
	reads: { locale: localeSource, theme: themeSource },
})

export const HeldRunsLogic = /* @__PURE__ */ HeldRunsDefinition.logic({
	init: () => ({ confirming: false }),
	update: ($, message) =>
		HeldRunsMessage.match(message, {
			ClickedRun: () => (actionable($.props) ? $.evolve({ confirming: false }).emit(HeldRunsEvents.RequestedRun()) : $.model),
			ClickedDiscard: () => (actionable($.props) ? $.evolve({ confirming: true }) : $.model),
			ConfirmedDiscard: () => ($.model.confirming && actionable($.props) ? $.evolve({ confirming: false }).emit(HeldRunsEvents.RequestedDiscard()) : $.evolve({ confirming: false })),
			CancelledDiscard: () => $.evolve({ confirming: false }),
		}),
})
