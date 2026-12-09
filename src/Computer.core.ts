import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { ComputerControl, ComputerSource, ComputerState } from "./domain/Computer.ts"
import { Outcome, pendingOf } from "./domain/Outcome.ts"
import { localeSource } from "./locale/key.ts"
import type { computerLabels } from "./locale/en/computer.ts"
import { themeSource } from "./theme/key.ts"
import type { Tone } from "./variants.ts"

// The computer's core: an agent's machine, who drives it, and the rules for taking and handing
// back control, recording, its own actions and reconnecting. The browser draws it in ./Computer.ts, a
// phone in ./native/Computer.ts. The app owns the machine: every change is an event, and the result
// comes back through props as an `outcome` whose request is the action.

export { ComputerControl, ComputerSource, ComputerState }

/** One of the machine's own actions: "Update", "Restart browser", "Reset computer". */
export const ComputerAction = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** destructive actions ask first: what it removes */
	confirm: Schema.optional(Schema.Struct({ title: Schema.String, description: Schema.String })),
	disabled: Schema.optional(Schema.String),
})
export type ComputerAction = typeof ComputerAction.Type

export const ComputerViewProps = /* @__PURE__ */ Schema.Struct({
	/** identifies the computer in the events the view sends */
	id: Schema.String,
	/** what it is, for the label and the image's alt: "Research bot's screen", "Browser" */
	label: Schema.String,
	/** what to show: a live image or stream, a recording, or an interactive frame; null before there's a screen */
	source: Schema.optional(Schema.NullOr(ComputerSource)),
	/** the machine's lifecycle: unassigned, booting, live, idle, asleep, maintenance, offline or ended */
	state: ComputerState,
	/** the product's words for the state, and why: "Updating", "Asleep: idle for 10 minutes" */
	stateLabel: Schema.optional(Schema.String),
	/** why it's in this state, shown under the screen: "Lost connection 2 minutes ago" */
	reason: Schema.optional(Schema.String),
	/** who is on screen and for whom: "Research bot is working for Ada" */
	activity: Schema.optional(Schema.String),
	/** the page the browser is on, shown in an address bar */
	url: Schema.optional(Schema.String),
	/** who drives: the agent, the person, the agent offering control, or nobody */
	control: ComputerControl,
	/** why the agent asks: "Sign in to your bank; I'll wait." */
	controlNote: Schema.optional(Schema.String),
	/** recording what the person shows: off, recording or processing, and when it stops */
	recording: Schema.optional(
		Schema.Struct({
			state: Schema.Literals(["off", "recording", "processing"]),
			/** ISO 8601: when it stops on its own */
			endsAt: Schema.optional(Schema.String),
			/** "Drafting a skill from what you showed" */
			note: Schema.optional(Schema.String),
		}),
	),
	/** the machine's own actions: Update, Restart browser, Reset computer */
	actions: Schema.optional(Schema.Array(ComputerAction)),
	/** what this person may do: take or return control, record, and reconnect a lost view */
	can: Schema.Array(Schema.Literals(["take", "return", "record", "reconnect"])),
	/** the person's time zone, for times shown */
	timeZone: Schema.String,
	/** formats times shown; the reader's own when left out */
	locale: Schema.optional(Schema.String),
	/** the screen's shape; "16/10" by default */
	aspect: Schema.optional(Schema.Literals(["16/9", "16/10", "4/3"])),
	/** opens the live view on its own (a larger window) */
	href: Schema.optional(Schema.String),
	/** the app's answer to the request in flight; its request is the action's id */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** this view's id for agents; defaults to computer:<id> */
	agentId: Schema.optional(Schema.String),
})
export type ComputerViewProps = typeof ComputerViewProps.Type

export const ComputerViewModel = /* @__PURE__ */ Schema.Struct({
	/** the machine action waiting for confirmation */
	confirming: Schema.NullOr(Schema.String),
	/** a person asked to take control while the agent drives: it stops the agent, so it confirms */
	confirmingTake: Schema.Boolean,
	/** what the confirmation shows ("take" or an action id), kept while it fades out */
	shown: Schema.NullOr(Schema.String),
})
export type ComputerViewModel = typeof ComputerViewModel.Type

export const ComputerViewMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedTakeControl: {},
	ConfirmedTakeControl: {},
	ClickedReturnControl: {},
	ClickedStartRecording: {},
	ClickedStopRecording: {},
	ClickedAction: { action: Schema.String },
	ConfirmedAction: {},
	ClickedCancel: {},
	ClickedReconnect: {},
	/** the person clicked, tapped or typed on the screen */
	UsedScreen: {},
})

export const ComputerViewEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person asked to take control, after confirming when the agent is working */
	RequestedTakeControl: { id: Schema.String },
	/** "Hand back" */
	RequestedReturnControl: { id: Schema.String },
	/** the person started recording what they show the agent */
	RequestedStartRecording: { id: Schema.String },
	/** the person stopped the recording */
	RequestedStopRecording: { id: Schema.String },
	/** the person picked one of `actions`, after confirming a destructive one */
	RequestedAction: { id: Schema.String, action: Schema.String },
	/** the person asked to reach the machine again after the view lost it */
	RequestedReconnect: { id: Schema.String },
	/** the person, holding control, clicked, tapped or typed on the screen: their quiet time starts again */
	UsedScreen: { id: Schema.String },
})

export const idle = (p: ComputerViewProps) => pendingOf(p.outcome) === null
export const running = (p: ComputerViewProps) => p.state === "live" || p.state === "idle"
export const canTake = (p: ComputerViewProps) =>
	p.can.includes("take") && idle(p) && running(p) && (p.control === "offered" || p.control === "agent")
export const canReturn = (p: ComputerViewProps) => p.can.includes("return") && idle(p) && p.control === "person"
export const canRecord = (p: ComputerViewProps, on: boolean) =>
	p.can.includes("record") &&
	idle(p) &&
	p.recording !== undefined &&
	(on ? p.recording.state === "off" && running(p) : p.recording.state === "recording")
export const canReconnect = (p: ComputerViewProps) => p.can.includes("reconnect") && idle(p) && p.state === "offline"
export const actionOf = (p: ComputerViewProps, id: string) => p.actions?.find((a) => a.id === id)
export const canAct = (p: ComputerViewProps, id: string) => {
	const action = actionOf(p, id)
	return action !== undefined && action.disabled === undefined && idle(p) && p.state !== "ended"
}

/** Each state's badge: its tone and the label's key. */
export const stateWords: Record<ComputerState, { readonly tone: Tone; readonly label: keyof typeof computerLabels }> = {
	unassigned: { tone: "neutral", label: "computer.noComputerYet" },
	booting: { tone: "info", label: "computer.stateStarting" },
	live: { tone: "success", label: "computer.live" },
	idle: { tone: "neutral", label: "computer.stateIdle" },
	asleep: { tone: "neutral", label: "computer.stateAsleep" },
	maintenance: { tone: "warning", label: "computer.stateBusy" },
	reconnecting: { tone: "warning", label: "computer.stateReconnecting" },
	offline: { tone: "danger", label: "computer.stateOffline" },
	ended: { tone: "neutral", label: "computer.stateEnded" },
}

const ComputerViewDefinition = /* @__PURE__ */ Component.define({
	name: "ComputerView",
	props: ComputerViewProps,
	model: ComputerViewModel,
	message: ComputerViewMessage,
	events: ComputerViewEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The computer with no view: hosts finish it with `Html.component(ComputerViewLogic)` or `Native.component(ComputerViewLogic)`. */
export const ComputerViewLogic = /* @__PURE__ */ ComputerViewDefinition.logic({
	init: () => ({ confirming: null, confirmingTake: false, shown: null }),
	update: ($, message) =>
		ComputerViewMessage.match(message, {
			ClickedTakeControl: () => {
				if (!canTake($.props)) return $.model
				// taking over when asked goes at once; taking it from a working agent asks first
				return $.props.control === "offered"
					? $.emit(ComputerViewEvents.RequestedTakeControl({ id: $.props.id }))
					: $.evolve({ confirmingTake: true, shown: "take" })
			},
			ConfirmedTakeControl: () =>
				$.model.confirmingTake && canTake($.props)
					? $.evolve({ confirmingTake: false }).emit(ComputerViewEvents.RequestedTakeControl({ id: $.props.id }))
					: $.evolve({ confirmingTake: false }),
			ClickedReturnControl: () =>
				canReturn($.props) ? $.emit(ComputerViewEvents.RequestedReturnControl({ id: $.props.id })) : $.model,
			ClickedStartRecording: () =>
				canRecord($.props, true) ? $.emit(ComputerViewEvents.RequestedStartRecording({ id: $.props.id })) : $.model,
			ClickedStopRecording: () =>
				canRecord($.props, false) ? $.emit(ComputerViewEvents.RequestedStopRecording({ id: $.props.id })) : $.model,
			ClickedAction: ({ action }) => {
				if (!canAct($.props, action)) return $.model
				return actionOf($.props, action)?.confirm === undefined
					? $.emit(ComputerViewEvents.RequestedAction({ id: $.props.id, action }))
					: $.evolve({ confirming: action, shown: action })
			},
			ConfirmedAction: () => {
				const action = $.model.confirming
				return action !== null && canAct($.props, action)
					? $.evolve({ confirming: null }).emit(ComputerViewEvents.RequestedAction({ id: $.props.id, action }))
					: $.evolve({ confirming: null })
			},
			ClickedCancel: () => $.evolve({ confirming: null, confirmingTake: false }),
			UsedScreen: () => ($.props.control === "person" ? $.emit(ComputerViewEvents.UsedScreen({ id: $.props.id })) : $.model),
			ClickedReconnect: () =>
				canReconnect($.props) ? $.emit(ComputerViewEvents.RequestedReconnect({ id: $.props.id })) : $.model,
		}),
})
