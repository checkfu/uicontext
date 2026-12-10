import { Pressable } from "@effect/ui-native/kit/Pressable"
import { SafeArea } from "@effect/ui-native/kit/SafeArea"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { BAR_FACES, CallEvents, CallProps, callLength, nounOf, speakers, speakingLine } from "../Call.core.ts"
import { localeSource } from "../locale/key.ts"
import { countLabel, labels } from "../locale/labels.ts"
import { callLabels } from "../locale/en/call.ts"
import { Avatar } from "./Avatar.ts"
import { PathIcon } from "./Icon.ts"
import { mix, themed, themeOf, themeSource, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"
import { askCamera, CameraPreview, hasCamera } from "./Camera.ts"

const { t } = labels(callLabels)

// A call on a phone, from the browser's props (src/Call.core.ts). As a `bar` it docks above the tab
// bar: who's in it, who's talking, how long it's run, and the controls. As a `stage` it fills the
// screen with a tile per person. Every button is a request; the app owns the call. With `live` and
// `me`, an app built with the camera module (src/native/Camera.ts) shows the reader's own camera in
// their face and tile while `video` is on, asking the system first; a refusal comes back as
// `MediaStopped`. A phone shares no screen here, so `sharing` stays a label.
//
//   Call(h, { props: { layout: "bar", title: "#design-crit", participants, muted, video, sharing, startedAt, now },
//     onEmit: { RequestedMute: ..., RequestedLeave: ..., RequestedLayout: ... } })

/** The reader's camera plays live: asked for, and the app has the camera view. */
const liveCamera = (props: { readonly live?: boolean | undefined; readonly me?: string | undefined }) => props.live === true && props.me !== undefined && hasCamera()

const CallMessage = UiSchema.TaggedEnum({
	PressedMute: {},
	/** the system answered whether the app may use the camera */
	AnsweredCamera: { allowed: Schema.Boolean },
	/** the camera view couldn't start */
	FailedCamera: {},
	PressedVideo: {},
	PressedShare: {},
	PressedLeave: {},
	PressedLayout: {},
	PressedInvite: {},
	PressedChat: {},
	PressedDismissProblem: {},
})

const AskCamera = /* @__PURE__ */ Command.make("Call.AskCamera", { args: {} }, () =>
	askCamera.pipe(Effect.map((answer) => CallMessage.AnsweredCamera({ allowed: answer === "granted" || answer === "missing" }))))

const icons = {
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

const styles = themed((t) => ({
	bar: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	live: { width: 8, height: 8, borderRadius: t.corner.pill, backgroundColor: t.color.success },
	titleBox: { flex: 1, minWidth: 0 },
	title: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	faces: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	face: { borderRadius: t.corner.pill, borderWidth: 2, borderColor: "transparent" },
	speaking: { borderColor: t.color.success },
	ringing: { opacity: 0.45 },
	more: { ...t.type.meta, color: t.color.muted, alignSelf: "center" },
	controls: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	problem: { flexDirection: "row", alignItems: "flex-start", gap: t.space.sm, paddingVertical: t.space.sm, paddingHorizontal: t.space.md, borderRadius: t.corner.control, backgroundColor: mix(t.color.warning, t.color.panel, 0.14) },
	problemText: { ...t.type.meta, flex: 1, color: t.color.fg },
	control: { width: t.density.control, height: t.density.control, borderRadius: t.corner.pill, alignItems: "center", justifyContent: "center", backgroundColor: t.color.hover },
	off: { backgroundColor: mix(t.color.danger, t.color.panel, 0.14) },
	on: { backgroundColor: t.color.fg },
	leave: { marginStart: "auto", width: 56, backgroundColor: t.color.danger },
	pressed: { opacity: t.state.pressed },
	count: { position: "absolute", top: -2, end: -2, minWidth: 16, height: 16, paddingHorizontal: t.space.xs, borderRadius: t.corner.pill, backgroundColor: t.color.fg, alignItems: "center", justifyContent: "center" },
	countText: { fontSize: t.font.xxs, fontWeight: t.weight.semibold, color: t.color.panel, fontVariant: ["tabular-nums"] },
	stageArea: { flex: 1, backgroundColor: t.color.app },
	stage: { flex: 1, gap: t.space.lg, padding: t.space.lg },
	tilesScroll: { flex: 1, marginHorizontal: -t.space.lg },
	tiles: { flexGrow: 1, flexDirection: "row", flexWrap: "wrap", alignContent: "center", justifyContent: "center", gap: t.space.md, paddingHorizontal: t.space.lg },
	tile: { width: "47%", aspectRatio: 1, alignItems: "center", justifyContent: "center", gap: t.space.sm, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: 3, borderColor: "transparent", backgroundColor: t.color.hover },
	screen: { width: "100%", aspectRatio: 16 / 10 },
	tileName: { ...t.type.meta, color: t.color.fg, fontWeight: t.weight.medium, paddingHorizontal: t.space.sm },
	// the reader's camera fills their tile and face, cropped; the name sits over it
	camera: { position: "absolute", top: 0, start: 0, end: 0, bottom: 0 },
	cameraTile: { overflow: "hidden", justifyContent: "flex-end", paddingBottom: t.space.sm },
	cameraFace: { width: 32, height: 32, borderRadius: t.corner.pill, overflow: "hidden" },
	cameraName: { position: "relative", zIndex: 1, color: t.color.onMedia, backgroundColor: t.color.mediaScrim, borderRadius: t.corner.control, overflow: "hidden", paddingVertical: t.space.xxs },
	stageControls: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: t.space.md },
} as const))

const noted = (name: string, notes: ReadonlyArray<string | false>) => [name, ...notes.filter((n): n is string => n !== false)].join(", ")

export const Call = Native.component({
	name: "Call",
	props: CallProps,
	model: Schema.Null,
	message: CallMessage,
	events: CallEvents,
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: () => null,
	update: {
		PressedMute: ($) => $.emit(CallEvents.RequestedMute({ muted: !$.props.muted })),
		// a live call asks the system for the camera as it turns on
		PressedVideo: ($) => (!$.props.video && liveCamera($.props) ? $.emit(CallEvents.RequestedVideo({ on: true })).run(AskCamera.make({})) : $.emit(CallEvents.RequestedVideo({ on: !$.props.video }))),
		AnsweredCamera: ($, { allowed }) => (allowed ? $.model : $.emit(CallEvents.MediaStopped({ device: "camera", reason: t($, "call.cameraOffInSettings") }))),
		FailedCamera: ($) => $.emit(CallEvents.MediaStopped({ device: "camera", reason: t($, "call.cameraFailed") })),
		PressedShare: ($) => $.emit(CallEvents.RequestedShare({ on: !$.props.sharing })),
		PressedLeave: ($) => $.emit(CallEvents.RequestedLeave()),
		PressedLayout: ($) => $.emit(CallEvents.RequestedLayout({ layout: $.props.layout === "bar" ? "stage" : "bar" })),
		PressedInvite: ($) => $.emit(CallEvents.RequestedInvite()),
		PressedChat: ($) => $.emit(CallEvents.RequestedChat()),
		PressedDismissProblem: ($) => $.emit(CallEvents.RequestedDismissProblem()),
	},
	view: (h) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const people = props.participants
		const invited = props.invited ?? []
		const talking = new Set(speakers(people).map((p) => p.id))
		// the reader's own camera, live, in their face or tile
		const seen = (id: string) => props.video && id === props.me && liveCamera(props)
		const camera = CameraPreview(h, { style: s.camera, onFailed: () => CallMessage.FailedCamera(), testID: "call-camera" })
		const said = speakingLine(people, t(h, "call.speaking"))
		const meta = [`${countLabel(h, people.length, "person")} · ${callLength(props.startedAt, props.now)}`, said].filter((x) => x !== "").join(" · ")
		const noun = nounOf({ noun: props.noun })
		const control = (key: string, label: string, icon: string, message: typeof CallMessage.Type, look?: object, ink?: string, pressed?: boolean) =>
			Pressable(h, { onPress: message, props: { ...pressFeedback(s.pressed) } }).key(key)
				.style(look === undefined ? s.control : { ...s.control, ...look }).prop("role", "button").prop("accessibilityLabel", label).prop("testID", `call-${key}`)
				.prop("accessibilityState", pressed === undefined ? undefined : a11yState({ selected: pressed }))
				.children(PathIcon(h, icon, { size: 20, color: ink ?? theme.color.fg }))
		const controls = [
			control("mute", props.muted ? t(h, "call.unmute") : t(h, "call.mute"), props.muted ? icons.micOff : icons.mic, CallMessage.PressedMute(), props.muted ? s.off : undefined, props.muted ? theme.color.danger : undefined, props.muted),
			control("video", props.video ? t(h, "call.turnOffCamera") : t(h, "call.turnOnCamera"), props.video ? icons.video : icons.videoOff, CallMessage.PressedVideo(), props.video ? s.on : undefined, props.video ? theme.color.panel : undefined, props.video),
			control("share", props.sharing ? t(h, "call.stopSharing") : t(h, "call.shareYourScreen"), icons.share, CallMessage.PressedShare(), props.sharing ? s.on : undefined, props.sharing ? theme.color.panel : undefined, props.sharing),
		]
		// the bar is narrow: Invite and Chat sit in its head, and in the row with the rest on the stage
		const extras = [
			props.invite === true && control("invite", t(h, "call.invitePeople"), icons.invite, CallMessage.PressedInvite()),
			props.chat !== undefined && Pressable(h, { onPress: CallMessage.PressedChat(), props: { ...pressFeedback(s.pressed) } }).key("chat").style(s.control).prop("role", "button")
				.prop("accessibilityLabel", `${t(h, "call.chat")}, ${countLabel(h, props.chat, "message")}`).prop("testID", "call-chat")
				.children(PathIcon(h, icons.chat, { size: 20 }), props.chat > 0 && h.view.style(s.count).children(h.text.style(s.countText).children(String(props.chat)))),
		]
		const rest = [
			control("layout", props.layout === "bar" ? t(h, "call.openTheNounof", { nounOf: noun }) : t(h, "call.dockTheNounof", { nounOf: noun }), props.layout === "bar" ? icons.expand : icons.collapse, CallMessage.PressedLayout()),
			control("leave", t(h, "call.leaveTheNounof", { nounOf: noun }), icons.leave, CallMessage.PressedLeave(), { ...s.leave, ...(props.layout === "stage" ? { marginStart: 0 } : {}) }, theme.color.panel),
		]
		const personLabel = (p: (typeof people)[number]) => noted(p.name, [p.muted === true && t(h, "call.muted"), talking.has(p.id) && t(h, "call.speaking")])
		// a camera or screen that couldn't start: announced at once, above the controls
		const problem = props.problem !== undefined && h.view.key("problem").style(s.problem).prop("accessibilityRole", "alert").prop("accessibilityLiveRegion", "assertive").prop("testID", "call-problem").children(
			h.text.style(s.problemText).children(props.problem),
			Pressable(h, { onPress: CallMessage.PressedDismissProblem(), props: { ...pressFeedback(s.pressed), hitSlop: 12 } })
				.prop("role", "button").prop("accessibilityLabel", t(h, "call.dismiss")).prop("testID", "call-dismiss-problem")
				.children(PathIcon(h, icons.close, { size: 14, color: theme.color.muted })),
		)
		const label = t(h, props.direct === true ? "call.nounofWithTitle" : "call.nounofInTitle", { nounOf: nounOf(props, true), title: props.title })
		if (props.layout === "bar") {
			return h.view.style(s.bar).prop("accessibilityLabel", label).prop("testID", "call-bar").children(
				h.view.style(s.head).children(
					h.view.style(s.live).prop("accessibilityElementsHidden", true),
					h.view.style(s.titleBox).children(
						h.text.style(s.title).prop("numberOfLines", 1).children(props.title),
						h.text.style(s.meta).prop("numberOfLines", 1).prop("accessibilityLiveRegion", "polite").children(meta),
					),
					...extras,
				),
				h.view.style(s.faces).prop("accessibilityLabel", t(h, "call.inTheNounof", { nounOf: noun })).children(
					...people.slice(0, BAR_FACES).map((p) => h.view.key(p.id).style(talking.has(p.id) ? { ...s.face, ...s.speaking } : s.face).prop("accessible", true).prop("accessibilityLabel", personLabel(p))
						.children(seen(p.id) ? h.view.style(s.cameraFace).children(camera) : Avatar(h, { id: p.id, name: p.name, agent: p.agent === true, size: "sm" }))),
					...invited.slice(0, Math.max(0, BAR_FACES - people.length)).map((p) => h.view.key(`invited:${p.id}`).style({ ...s.face, ...s.ringing }).prop("accessible", true).prop("accessibilityLabel", noted(p.name, [t(h, "call.ringing")]))
						.children(Avatar(h, { id: p.id, name: p.name, size: "sm" }))),
					people.length > BAR_FACES && h.text.key("more").style(s.more).children(`+${people.length - BAR_FACES}`),
				),
				problem,
				h.view.style(s.controls).prop("accessibilityLabel", t(h, "call.nounofControls", { nounOf: nounOf(props, true) })).children(...controls, ...rest),
			)
		}
		const sharer = people.find((p) => p.sharing === true)
		// the stage takes the whole screen: kept clear of the status bar and the home indicator, with
		// the tiles scrolling between the title and the controls when more people join than fit
		return SafeArea(h).style(s.stageArea).children(h.view.style(s.stage).prop("accessibilityLabel", label).prop("testID", "call-stage").children(
			h.view.style(s.head).children(
				h.view.style(s.live).prop("accessibilityElementsHidden", true),
				h.view.style(s.titleBox).children(
					h.text.style(s.title).prop("role", "heading").prop("numberOfLines", 1).children(label),
					h.text.style(s.meta).prop("accessibilityLiveRegion", "polite").children(meta),
				),
			),
			h.scroll.style(s.tilesScroll).contentContainerStyle(s.tiles).children(
				sharer !== undefined && h.view.key("screen").style({ ...s.tile, ...s.screen }).children(h.text.style(s.meta).children(t(h, "call.nameIsSharingTheir", { name: sharer.name }))),
				...people.map((p) => h.view.key(p.id).style({ ...s.tile, ...(seen(p.id) ? s.cameraTile : {}), ...(talking.has(p.id) ? { borderColor: theme.color.success } : {}) }).prop("accessible", true).prop("accessibilityLabel", personLabel(p)).children(
					seen(p.id) ? camera : Avatar(h, { id: p.id, name: p.name, agent: p.agent === true, size: "xl" }),
					h.text.style(seen(p.id) ? { ...s.tileName, ...s.cameraName } : s.tileName).prop("numberOfLines", 1).children(p.name),
				)),
				...invited.map((p) => h.view.key(`invited:${p.id}`).style(s.tile).prop("accessible", true).prop("accessibilityLabel", noted(p.name, [t(h, "call.ringing")])).children(
					h.view.style(s.ringing).children(Avatar(h, { id: p.id, name: p.name, size: "xl" })),
					h.text.style({ ...s.tileName, color: theme.color.muted }).prop("numberOfLines", 1).children(noted(p.name, [t(h, "call.ringing")])),
				)),
			),
			problem,
			h.view.style(s.stageControls).children(...controls, ...extras, ...rest),
		))
	},
})
