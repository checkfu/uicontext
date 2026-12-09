import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { localeSource } from "./locale/key.ts"
import { callRingLabels } from "./locale/en/callRing.ts"
import { themeSource } from "./theme/key.ts"

// A one-to-one call before it starts, with no view: the reader calling someone, or someone calling
// the reader, and how it ended when it didn't connect (declined, no answer, busy, failed). Which
// buttons it offers follow from that; the browser draws it in ./CallRing.ts, a phone in
// ./native/CallRing.ts.
//
//   CallRing(h, { key: "ring", props: { direction: "outgoing", person, video: false, status: "ringing" },
//     onEmit: { RequestedAccept, RequestedDecline, RequestedCancel, RequestedCallAgain, RequestedMessage, RequestedDismiss } })

export const RingDirection = /* @__PURE__ */ Schema.Literals(["outgoing", "incoming"])
export type RingDirection = typeof RingDirection.Type

/** ringing: waiting to be picked up; the rest say why it didn't connect */
export const RingStatus = /* @__PURE__ */ Schema.Literals(["ringing", "declined", "missed", "busy", "failed"])
export type RingStatus = typeof RingStatus.Type

export const CallRingProps = /* @__PURE__ */ Schema.Struct({
	direction: RingDirection,
	/** who's called, or calling */
	person: Schema.Struct({ id: Schema.String, name: Schema.String, image: Schema.optional(Schema.String) }),
	/** a video call: accepting starts the camera */
	video: Schema.Boolean,
	status: RingStatus,
	/** why a call failed, from the app: "Your camera is blocked." A failed video call offers to call without it. */
	reason: Schema.optional(Schema.String),
})
export type CallRingProps = typeof CallRingProps.Type

/** What a press asks for: the buttons are the hosts', the meaning is shared. */
export const RingAction = /* @__PURE__ */ Schema.Literals(["accept", "accept-video", "decline", "cancel", "call-again", "call-audio", "message", "dismiss"])
export type RingAction = typeof RingAction.Type

export const CallRingMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ Pressed: { action: RingAction } })

export const CallRingEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** pick up, with the camera on or off */
	RequestedAccept: { video: Schema.Boolean },
	RequestedDecline: {},
	/** stop calling before they pick up */
	RequestedCancel: {},
	/** call them again, on video or not */
	RequestedCallAgain: { video: Schema.Boolean },
	/** write to them instead */
	RequestedMessage: {},
	/** put away a call that didn't connect */
	RequestedDismiss: {},
})

type RingKey = keyof typeof callRingLabels

/** The label for where the call stands, under the person's name; a failure's own reason wins. */
export const ringLineKey = (props: Pick<CallRingProps, "direction" | "video" | "status">): RingKey => {
	const outgoing = props.direction === "outgoing"
	switch (props.status) {
		case "ringing":
			return outgoing ? (props.video ? "callRing.videoCalling" : "callRing.calling") : props.video ? "callRing.incomingVideoCall" : "callRing.incomingCall"
		case "declined":
			return outgoing ? "callRing.declined" : "callRing.declinedCall"
		case "missed":
			return outgoing ? "callRing.noAnswer" : props.video ? "callRing.missedVideoCall" : "callRing.missedCall"
		case "busy":
			return "callRing.inAnotherCall"
		case "failed":
			return "callRing.couldntConnect"
	}
}

/** The words for where the call stands, in English or through a view's `t`. */
export const ringLine = (props: Pick<CallRingProps, "direction" | "video" | "status" | "reason">, say: (key: RingKey) => string = (key) => callRingLabels[key]): string =>
	props.status === "failed" && props.reason !== undefined ? props.reason : say(ringLineKey(props))

/** The buttons it offers now, in order, the main one last. */
export const ringActions = (props: Pick<CallRingProps, "direction" | "video" | "status">): ReadonlyArray<RingAction> => {
	if (props.status === "ringing") return props.direction === "outgoing" ? ["cancel"] : props.video ? ["decline", "accept", "accept-video"] : ["decline", "accept"]
	// a video call that couldn't start (a blocked camera) can still go ahead as a voice call
	if (props.status === "failed" && props.video) return ["dismiss", "call-again", "call-audio"]
	return props.direction === "outgoing" ? ["dismiss", "message", "call-again"] : ["dismiss", "call-again"]
}

/** How a button looks among the ones offered: red to end, green to pick up, and green for the one
 * call-back that comes last; the rest stay quiet, so a failed video call has a single green button. */
export const ringTone = (action: RingAction, actions: ReadonlyArray<RingAction>): "danger" | "success" | "plain" =>
	action === "decline" || action === "cancel" ? "danger"
	: action === "accept" || action === "accept-video" ? "success"
	: (action === "call-again" || action === "call-audio") && actions[actions.length - 1] === action ? "success"
	: "plain"

/** A button's label. */
export const ringActionKey = (action: RingAction): RingKey =>
	({
		accept: "callRing.accept", "accept-video": "callRing.acceptWithVideo", decline: "callRing.decline", cancel: "callRing.cancel",
		"call-again": "callRing.callAgain", "call-audio": "callRing.callWithoutVideo", message: "callRing.message", dismiss: "callRing.close",
	} as const)[action]

/** A button's words, in English or through a view's `t`. */
export const ringActionLabel = (action: RingAction, say: (key: RingKey) => string = (key) => callRingLabels[key]): string => say(ringActionKey(action))

/** A ring that waits on someone: a screen reader hears it at once, and it pulses while it waits. */
export const isWaiting = (props: Pick<CallRingProps, "status">) => props.status === "ringing"

const CallRingDefinition = /* @__PURE__ */ Component.define({
	name: "CallRing",
	props: CallRingProps,
	model: Schema.Null,
	message: CallRingMessage,
	events: CallRingEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The ring with no view: `Html.component(CallRingLogic)` or `Native.component(CallRingLogic)` draws it. */
export const CallRingLogic = /* @__PURE__ */ CallRingDefinition.logic({
	init: () => null,
	update: ($, { action }) => {
		// a button that isn't offered now (a late press on a ring that changed) does nothing
		if (!ringActions($.props).includes(action)) return $.model
		switch (action) {
			case "accept":
				return $.emit(CallRingEvents.RequestedAccept({ video: false }))
			case "accept-video":
				return $.emit(CallRingEvents.RequestedAccept({ video: true }))
			case "decline":
				return $.emit(CallRingEvents.RequestedDecline())
			case "cancel":
				return $.emit(CallRingEvents.RequestedCancel())
			case "call-again":
				return $.emit(CallRingEvents.RequestedCallAgain({ video: $.props.video }))
			case "call-audio":
				return $.emit(CallRingEvents.RequestedCallAgain({ video: false }))
			case "message":
				return $.emit(CallRingEvents.RequestedMessage())
			case "dismiss":
				return $.emit(CallRingEvents.RequestedDismiss())
		}
	},
})
