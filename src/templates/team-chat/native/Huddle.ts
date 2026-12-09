import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, UiSchema } from "effect/ui"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { CallLayout } from "../../../Call.core.ts"
import { Call } from "../../../native/Call.ts"
import { Avatar } from "../../../native/Avatar.ts"
import { Button } from "../../../native/Button.ts"
import { Sheet } from "../../../native/Sheet.ts"
import { themed, themeOf, themeSource } from "../../../native/Theme.ts"
import { conversationLabel, Device } from "../domain/Chat.ts"
import { callInviteState, ringing } from "../domain/Presence.ts"
import { InviteToCall, JoinCall, LeaveCall, UseDevice } from "../queries/Calls.ts"
import { hasCamera } from "../../../native/Camera.ts"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { TeamChatRoute } from "../routes.ts"
import { ChatLive } from "../services/Chat.ts"

// The huddle on a phone, over the tab bar: a strip to join the one going on, or, once you're in, the
// call docked as a bar. Open it and it fills the screen; its chat is the start message's thread.
//
//   Huddle(h, { key: "huddle", props: { now } })

const ME = "maya"

const HuddleMessage = UiSchema.TaggedEnum({
	PressedJoin: {},
	RequestedMute: { muted: Schema.Boolean },
	RequestedVideo: { on: Schema.Boolean },
	StoppedCamera: { reason: Schema.optional(Schema.String) },
	RequestedShare: { on: Schema.Boolean },
	RequestedLeave: {},
	RequestedLayout: { layout: CallLayout },
	RequestedInvite: {},
	RequestedChat: {},
	PickedInvite: { person: Schema.String },
	ClosedInvite: {},
	Failed: { reason: Schema.String },
	StartedDevice: { device: Device },
	RefusedDevice: { reason: Schema.String },
	DismissedProblem: {},
})

/** The reader's mic, camera and screen in the call: the app keeps them, so they last from the bar to the full screen. */
export const CallMedia = /* @__PURE__ */ Schema.Struct({ muted: Schema.Boolean, video: Schema.NullOr(Schema.Boolean), sharing: Schema.Boolean })
export type CallMedia = typeof CallMedia.Type
export const noCallMedia: CallMedia = { muted: false, video: null, sharing: false }

export const HuddleEvents = UiSchema.TaggedEnum({ RequestedLayout: { layout: CallLayout }, DismissedProblem: {}, ChangedMedia: { media: CallMedia } })

const styles = themed((t) => ({
	dock: { paddingHorizontal: t.space.sm, paddingVertical: t.space.xs },
	stage: { flex: 1 },
	strip: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, borderTopWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	live: { width: 8, height: 8, borderRadius: t.corner.pill, backgroundColor: t.color.success },
	stripText: { flex: 1, minWidth: 0, ...t.type.meta, color: t.color.fg },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: 44 },
	who: { flex: 1, minWidth: 0 },
	name: { ...t.type.body, color: t.color.fg },
	note: { ...t.type.meta, color: t.color.muted },
	problem: { ...t.type.body, color: t.color.danger },
} as const))

/** Turns on the camera or the screen, back as a message: on, or why not. */
const useDevice = (device: Device) =>
	UseDevice.make({ device }).pipe(Command.match({ onSuccess: () => HuddleMessage.StartedDevice({ device }), onFailure: ({ reason }) => HuddleMessage.RefusedDevice({ reason }) }))

const media = (now: CallMedia, change: Partial<CallMedia>) => HuddleEvents.ChangedMedia({ media: { ...now, ...change } })

const HuddleNoDeps = Native.component({
	name: "Huddle",
	/** `problem`: why the camera didn't start as the call was picked up, from the app */
	props: Schema.Struct({ now: Schema.String, layout: CallLayout, media: CallMedia, problem: Schema.optional(Schema.NullOr(Schema.String)) }),
	model: Schema.Struct({ inviting: Schema.NullOr(Schema.String), problem: Schema.NullOr(Schema.String) }),
	message: HuddleMessage,
	events: HuddleEvents,
	reads: { theme: themeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	// the camera starts as the call began, picked up with video or not, until the reader turns it
	init: () => ({ inviting: null, problem: null }),
	update: {
		PressedJoin: ($) => {
			const call = AsyncResult.getOrElse($.queries.workspace, () => undefined)?.call
			return call === null || call === undefined ? $.model : $.emit(HuddleEvents.ChangedMedia({ media: noCallMedia })).run(JoinCall.make({ conversation: call.conversation, at: $.props.now }))
		},
		RequestedMute: ($, { muted }) => $.emit(media($.props.media, { muted })),
		// turning a device on asks it first; off needs no one's leave
		// built with the camera module, the call asks the phone itself; without it, the sample's gate
		RequestedVideo: ($, { on }) => (!on ? $.emit(media($.props.media, { video: false })) : hasCamera() ? $.evolve({ problem: null }).emit(media($.props.media, { video: true })) : $.run(useDevice("camera"))),
		StoppedCamera: ($, { reason }) => $.evolve({ problem: reason ?? null }).emit(media($.props.media, { video: false })),
		RequestedShare: ($, { on }) => (on ? $.run(useDevice("screen")) : $.emit(media($.props.media, { sharing: false }))),
		StartedDevice: ($, { device }) => $.evolve({ problem: null }).emit(media($.props.media, device === "camera" ? { video: true } : { sharing: true })),
		RefusedDevice: ($, { reason }) => $.evolve({ problem: reason }),
		DismissedProblem: ($) => $.evolve({ problem: null }).emit(HuddleEvents.DismissedProblem()),
		RequestedLeave: ($) => $.emit(HuddleEvents.ChangedMedia({ media: noCallMedia })).emit(HuddleEvents.RequestedLayout({ layout: "bar" })).run(LeaveCall.make({})),
		RequestedLayout: ($, { layout }) => $.emit(HuddleEvents.RequestedLayout({ layout })),
		RequestedInvite: ($) => $.evolve({ inviting: "" }),
		ClosedInvite: ($) => $.evolve({ inviting: null }),
		PickedInvite: ($, { person }) => $.run(InviteToCall.make({ people: [person] }).pipe(Command.match({
			onSuccess: () => HuddleMessage.ClosedInvite(),
			onFailure: ({ reason }) => HuddleMessage.Failed({ reason }),
		}))),
		Failed: ($, { reason }) => $.evolve({ inviting: reason }),
		RequestedChat: ($) => {
			const call = AsyncResult.getOrElse($.queries.workspace, () => undefined)?.call
			if (call === null || call === undefined || call.chat === undefined) return $.model
			return $.emit(HuddleEvents.RequestedLayout({ layout: "bar" })).run(Router.push(TeamChatRoute, TeamChatRoute.Thread({ params: { id: call.conversation, thread: call.chat }, search: {} })).pipe(Command.asNoop))
		},
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const ws = AsyncResult.getOrElse(h.queries.workspace, () => undefined)
		const call = ws?.call ?? null
		if (ws === undefined || call === null) return h.view
		const where = ws.conversations.find((c) => c.id === call.conversation)
		const title = where === undefined ? call.conversation : conversationLabel(where)
		const joined = call.participants.some((p) => p.id === ME)
		if (!joined) {
			return h.view.style(s.strip).prop("testID", "huddle-strip").children(
				h.view.style(s.live).prop("accessibilityElementsHidden", true),
				h.text.style(s.stripText).prop("numberOfLines", 1).children(`Huddle in ${title} · ${call.participants.map((p) => p.name.split(" ")[0]).join(", ")}`),
				Button(h, { label: "Join", size: "sm", tone: "primary", onPress: HuddleMessage.PressedJoin(), testID: "join-huddle" }),
			)
		}
		const mine = h.props.media
		const inviteProblem = model.inviting === null || model.inviting === "" ? null : model.inviting
		const problem = model.problem ?? h.props.problem ?? null
		return h.view.style(h.props.layout === "stage" ? s.stage : s.dock).children(
			Call(h, {
				key: `call:${h.props.layout}`,
				props: {
					layout: h.props.layout, title, ...(where?.kind === "dm" ? { noun: "call", direct: true } : { noun: "huddle" }), now: h.props.now, startedAt: call.startedAt,
					participants: call.participants.map((p) => (p.id === ME ? { ...p, muted: mine.muted, video: mine.video ?? p.video === true, sharing: mine.sharing, speaking: false } : p)),
					invited: ringing(call, ws.people), invite: true, ...(call.chat === undefined ? {} : { chat: call.said ?? 0 }),
					muted: mine.muted, video: mine.video ?? call.participants.some((p) => p.id === ME && p.video === true), sharing: mine.sharing,
					...(problem === null ? {} : { problem }),
					me: ME, live: true,
				},
				onEmit: {
					RequestedMute: ({ muted }) => HuddleMessage.RequestedMute({ muted }),
					RequestedVideo: ({ on }) => HuddleMessage.RequestedVideo({ on }),
					RequestedShare: ({ on }) => HuddleMessage.RequestedShare({ on }),
					RequestedLeave: () => HuddleMessage.RequestedLeave(),
					RequestedLayout: ({ layout }) => HuddleMessage.RequestedLayout({ layout }),
					RequestedInvite: () => HuddleMessage.RequestedInvite(),
					RequestedChat: () => HuddleMessage.RequestedChat(),
					RequestedDismissProblem: () => HuddleMessage.DismissedProblem(),
					// the camera refused or failed: it turns off, saying why (a phone shares no screen here)
					MediaStopped: ({ device, reason }) => (device === "camera" ? HuddleMessage.StoppedCamera(reason === undefined ? {} : { reason }) : undefined),
				},
			}),
			Sheet(h, {
				key: "invite",
				open: model.inviting !== null,
				title: "Invite to the huddle",
				onOpenChange: (open) => (open ? HuddleMessage.RequestedInvite() : HuddleMessage.ClosedInvite()),
				children: [
					inviteProblem !== null && h.text.style(s.problem).prop("role", "alert").children(inviteProblem),
					...ws.people.filter((p) => p.id !== ME && p.kind === "person").map((p) => {
						const state = callInviteState(p.id, call)
						return h.view.key(p.id).style(s.row).children(
							Avatar(h, { id: p.id, name: p.name, presence: p.presence, size: "sm" }),
							h.view.style(s.who).children(
								h.text.style(s.name).prop("numberOfLines", 1).children(p.name),
								state !== "free" && h.text.style(s.note).children(state === "in" ? "In the huddle" : "Ringing"),
							),
							state === "free" && Button(h, { label: "Invite", size: "sm", emphasis: "outline", onPress: HuddleMessage.PickedInvite({ person: p.id }), testID: `invite-${p.id}` }),
						)
					}),
				],
			}),
		)
	},
})

export const Huddle = HuddleNoDeps.pipe(Component.provide(Layer.mergeAll(GetWorkspace.layer, JoinCall.layer, LeaveCall.layer, InviteToCall.layer, UseDevice.layer).pipe(Layer.provide(ChatLive))))
