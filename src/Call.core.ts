import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { CallParticipant } from "./Channel.core.ts"

// A call's props, requests and rules, with no view: the browser draws it in src/Call.ts and a phone
// in src/native/Call.ts.

export { CallParticipant }

export const CallLayout = /* @__PURE__ */ Schema.Literals(["bar", "stage"])
export type CallLayout = typeof CallLayout.Type

/** Someone asked to join who hasn't picked up yet. */
export const CallInvitee = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String })
export type CallInvitee = typeof CallInvitee.Type

export const CallProps = /* @__PURE__ */ Schema.Struct({
	layout: CallLayout,
	/** where the call is: "#design-crit", "Mira Patel" */
	title: Schema.String,
	/** what the app calls a call, lowercase: "huddle"; "call" by default */
	noun: Schema.optional(Schema.String),
	/** a call with one person, named "Call with Mira Patel" rather than "in" */
	direct: Schema.optional(Schema.Boolean),
	/** everyone in the call, the reader included */
	participants: Schema.Array(CallParticipant),
	/** people asked to join who haven't yet: faces marked ringing */
	invited: Schema.optional(Schema.Array(CallInvitee)),
	/** the reader's own controls */
	muted: Schema.Boolean,
	video: Schema.Boolean,
	sharing: Schema.Boolean,
	/** when the call started and the time now, both ISO: how long it's run */
	startedAt: Schema.String,
	now: Schema.String,
	/** an Invite button that asks the app to pick people */
	invite: Schema.optional(Schema.Boolean),
	/** the call's own chat: a button with how many messages it holds */
	chat: Schema.optional(Schema.Number),
	/** why the camera or the screen couldn't start, from the app: shown over the controls until put away */
	problem: Schema.optional(Schema.String),
	/** the reader's id: their own tile, and the screen they share */
	me: Schema.optional(Schema.String),
	/**
	 * play the reader's real camera and screen: the browser asks for them when `video` or `sharing`
	 * turns on, and stops them when it turns off. A phone shows its camera with the camera module
	 * (src/native/Camera.ts), and shares no screen.
	 */
	live: Schema.optional(Schema.Boolean),
	agentId: Schema.optional(Schema.String),
})
export type CallProps = typeof CallProps.Type

export const CallEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedMute: { muted: Schema.Boolean },
	RequestedVideo: { on: Schema.Boolean },
	RequestedShare: { on: Schema.Boolean },
	RequestedLeave: {},
	/** open the call full size, or dock it back into a bar */
	RequestedLayout: { layout: CallLayout },
	/** pick people to ask into the call */
	RequestedInvite: {},
	/** open the call's chat */
	RequestedChat: {},
	/** put away the problem line */
	RequestedDismissProblem: {},
	/**
	 * a `live` camera or screen stopped on its own: the browser refused it (with why), or the reader
	 * stopped it from the browser's own bar (no reason). Turn that control off.
	 */
	MediaStopped: { device: Schema.Literals(["camera", "screen"]), reason: Schema.optional(Schema.String) },
})
export type CallEvents = typeof CallEvents.Type

/** The app's word for a call, lowercase or capitalized. */
export const nounOf = (props: { readonly noun?: string | undefined }, capital = false) => {
	const noun = props.noun ?? "call"
	return capital ? noun.charAt(0).toUpperCase() + noun.slice(1) : noun
}

/** "12 min", "1 hr 4 min": how long a call has run. */
export const callLength = (startedAt: string, now: string) => {
	const minutes = Math.max(0, Math.floor((Date.parse(now) - Date.parse(startedAt)) / 60_000))
	if (minutes < 1) return "Just started"
	const hours = Math.floor(minutes / 60)
	return hours === 0 ? `${minutes} min` : `${hours} hr ${minutes % 60} min`
}

/** Who's talking now: unmuted people marked speaking. */
export const speakers = (people: ReadonlyArray<CallParticipant>) => people.filter((p) => p.speaking === true && p.muted !== true)

/** "Mira Patel speaking", "Mira Patel and Dana Kim speaking", or "" when it's quiet. */
export const speakingLine = (people: ReadonlyArray<CallParticipant>, speakingWord = "speaking") => {
	const names = speakers(people).map((p) => p.name)
	return names.length === 0 ? "" : `${names.join(" and ")} ${speakingWord}`
}

/** How many faces the bar shows before "+N". */
export const BAR_FACES = 6

/** The controls' marks, drawn in a 24 box with a line. */
export const callIcons = {
	mic: "M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm6-3a6 6 0 0 1-12 0m6 6v3",
	micOff: "M4 4l16 16M9 9v3a3 3 0 0 0 5.1 2.1M15 10V6a3 3 0 0 0-5.7-1.3M18 12a6 6 0 0 1-.7 2.8M6 12a6 6 0 0 0 9.5 4.9M12 18v3",
	video: "M15 10l5-3v10l-5-3M4 7h11v10H4z",
	videoOff: "M4 4l16 16M15 10l5-3v10l-3-1.8M9 7h6v6M4 7v10h11",
	share: "M4 5h16v11H4zm4 15h8m-4-4v4m0-12v6m-3-3 3-3 3 3",
	leave: "M4 15.5c4.5-4 11.5-4 16 0l-2.5 2-3-1v-2.5a9 9 0 0 0-5 0V16l-3 1z",
	expand: "M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7",
	collapse: "M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7",
	invite: "M15 19a6 6 0 0 0-12 0M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm10-3v6m3-3h-6",
	chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z",
	close: "M6 6l12 12M18 6 6 18",
}
