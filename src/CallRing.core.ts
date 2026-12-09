import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { localeSource } from "./locale/key.ts"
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
	/** why a call failed: "Your microphone is blocked." */
	reason: Schema.optional(Schema.String),
})
export type CallRingProps = typeof CallRingProps.Type

/** What a press asks for: the buttons are the hosts', the meaning is shared. */
export const RingAction = /* @__PURE__ */ Schema.Literals(["accept", "accept-video", "decline", "cancel", "call-again", "message", "dismiss"])
export type RingAction = typeof RingAction.Type

export const CallRingMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ Pressed: { action: RingAction } })

export const CallRingEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** pick up, with the camera on or off */
	RequestedAccept: { video: Schema.Boolean },
	RequestedDecline: {},
	/** stop calling before they pick up */
	RequestedCancel: {},
	RequestedCallAgain: {},
	/** write to them instead */
	RequestedMessage: {},
	/** put away a call that didn't connect */
	RequestedDismiss: {},
})

/** The words for where the call stands, under the person's name. */
export const ringLine = (props: Pick<CallRingProps, "direction" | "video" | "status" | "reason">): string => {
	const kind = props.video ? "video call" : "call"
	switch (props.status) {
		case "ringing":
			return props.direction === "outgoing" ? (props.video ? "Video calling…" : "Calling…") : `Incoming ${kind}`
		case "declined":
			return props.direction === "outgoing" ? "Declined" : `Declined ${kind}`
		case "missed":
			return props.direction === "outgoing" ? "No answer" : `Missed ${kind}`
		case "busy":
			return "In another call"
		case "failed":
			return props.reason ?? "Couldn't connect"
	}
}

/** The buttons it offers now, in order, the main one last. */
export const ringActions = (props: Pick<CallRingProps, "direction" | "video" | "status">): ReadonlyArray<RingAction> => {
	if (props.status === "ringing") return props.direction === "outgoing" ? ["cancel"] : props.video ? ["decline", "accept", "accept-video"] : ["decline", "accept"]
	return props.direction === "outgoing" ? ["dismiss", "message", "call-again"] : ["dismiss", "call-again"]
}

/** A button's words. */
export const ringActionLabel = (action: RingAction): string =>
	({ accept: "Accept", "accept-video": "Accept with video", decline: "Decline", cancel: "Cancel", "call-again": "Call again", message: "Message", dismiss: "Close" })[action]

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
				return $.emit(CallRingEvents.RequestedCallAgain())
			case "message":
				return $.emit(CallRingEvents.RequestedMessage())
			case "dismiss":
				return $.emit(CallRingEvents.RequestedDismiss())
		}
	},
})
