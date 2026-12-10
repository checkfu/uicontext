import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Avatar } from "./Glyph.ts"
import { type Style, sx } from "./Sx.ts"
import { scheme } from "./themes.stylex.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { countLabel, labels, localeSource, withNotes } from "./Locale.ts"
import { callLabels } from "./locale/en/call.ts"
import { BAR_FACES, CallEvents, CallLayout, CallProps, callLength, CallParticipant, nounOf, speakingLine } from "./Call.core.ts"

export { CallEvents, CallLayout, CallParticipant, CallProps, callLength }

const { t } = labels(callLabels)

// Call: a quick call in a channel or a DM. As a `bar` it docks under the sidebar while you work:
// who's in it (a ring around whoever's speaking), how long it's run, and mute, video, share and leave.
// As a `stage` it fills the page: a tile per person, the shared screen first and wide, the same
// controls below. The app owns the call: every button is a request, and the props say what's on.
//
//   Call(h, { props: { layout: "bar", title: "#design-crit", participants, muted, video, sharing, startedAt, now },
//     onEmit: { RequestedMute: ..., RequestedVideo: ..., RequestedShare: ..., RequestedLeave: ..., RequestedLayout: ... } })
//
// `invited` adds ringing faces for people asked in, `invite` an Invite button, and `chat` a button to
// the call's own chat with its message count.
//
// `live` with `me` plays the reader's real camera in their own face and their real screen in the
// screen tile: the browser asks when the control turns on, and the stream stops when it turns off. A
// refusal, or a share stopped from the browser's own bar, comes back as `MediaStopped`.

const CallMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedMute: {},
	ClickedVideo: {},
	ClickedShare: {},
	ClickedLeave: {},
	ClickedLayout: {},
	ClickedInvite: {},
	ClickedChat: {},
	ClickedDismissProblem: {},
	/** a live stream stopped on its own: the browser's error name, or null when the reader ended it */
	MediaStopped: { device: Schema.Literals(["camera", "screen"]), error: Schema.NullOr(Schema.String) },
})

type Device = "camera" | "screen"

// One stream per device however many tiles play it. A tile that moves (the bar opening into the
// stage) takes the same stream back before it stops, so the browser doesn't ask twice.
type Held = { readonly ask: Promise<MediaStream>; users: number; stop: ReturnType<typeof setTimeout> | undefined }
const held = new Map<Device, Held>()

const request = (device: Device): Promise<MediaStream> => {
	const devices = typeof navigator === "undefined" ? undefined : navigator.mediaDevices
	if (devices === undefined) return Promise.reject(new DOMException("No camera or screen here", "NotSupportedError"))
	return device === "camera" ? devices.getUserMedia({ video: true, audio: false }) : devices.getDisplayMedia({ video: true, audio: false })
}

const stopAll = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop())

const forget = (device: Device, ask: Promise<MediaStream>) => {
	if (held.get(device)?.ask === ask) held.delete(device)
}

const take = (device: Device): Promise<MediaStream> => {
	const found = held.get(device)
	if (found !== undefined) {
		clearTimeout(found.stop)
		found.stop = undefined
		found.users += 1
		return found.ask
	}
	const ask = request(device)
	held.set(device, { ask, users: 1, stop: undefined })
	ask.catch(() => forget(device, ask))
	return ask
}

const give = (device: Device) => {
	const found = held.get(device)
	if (found === undefined) return
	found.users -= 1
	if (found.users > 0) return
	found.stop = setTimeout(() => {
		forget(device, found.ask)
		found.ask.then(stopAll, () => undefined)
	}, 400)
}

/** Plays the reader's camera or screen in a video, and says when it stops on its own. */
const LiveMedia = /* @__PURE__ */ Mount.makeStream(
	"Call.LiveMedia",
	{ args: { device: Schema.Literals(["camera", "screen"]) } },
	(node: HTMLElement, args) =>
		Stream.callback<string | null>((queue) =>
			Effect.acquireRelease(
				Effect.sync(() => {
					const video = node as HTMLVideoElement
					video.muted = true
					let gone = false
					let track: MediaStreamTrack | undefined
					const ask = take(args.device)
					const ended = () => {
						forget(args.device, ask)
						Queue.offerUnsafe(queue, null)
					}
					ask.then((stream) => {
						if (gone) return
						video.srcObject = stream
						void video.play().catch(() => undefined)
						track = stream.getVideoTracks()[0]
						track?.addEventListener("ended", ended)
					}, (error: unknown) => {
						if (!gone) Queue.offerUnsafe(queue, error instanceof DOMException ? error.name : "Error")
					})
					return () => {
						gone = true
						track?.removeEventListener("ended", ended)
						video.srcObject = null
						give(args.device)
					}
				}),
				(cleanup) => Effect.sync(cleanup),
			),
		).pipe(Stream.map((error) => CallMessage.MediaStopped({ device: args.device, error }))),
)

/** Why a live camera or screen stopped, in the reader's words; nothing when they stopped it or closed the picker. */
const stoppedReason = (from: object, device: Device, error: string | null): string | undefined => {
	if (error === null) return undefined
	if (error === "NotSupportedError" || error === "TypeError") return t(from, "call.noLiveMedia")
	if (device === "screen") return error === "NotAllowedError" ? undefined : t(from, "call.screenFailed")
	if (error === "NotAllowedError" || error === "SecurityError") return t(from, "call.cameraBlocked")
	if (error === "NotFoundError" || error === "OverconstrainedError") return t(from, "call.noCamera")
	if (error === "NotReadableError" || error === "AbortError") return t(from, "call.cameraBusy")
	return t(from, "call.cameraFailed")
}

const CallAgent = Agent.contract({
	component: "Call",
	message: CallMessage,
	id: (props: CallProps) => props.agentId ?? "call",
	label: (_model: null, props) => `${nounOf(props, true)} in ${props.title}`,
	snapshot: {
		schema: Schema.Struct({ people: Schema.Array(Schema.String), muted: Schema.Boolean, video: Schema.Boolean, sharing: Schema.Boolean }),
		from: (_model, props) => ({ people: props.participants.map((p) => p.name), muted: props.muted, video: props.video, sharing: props.sharing }),
	},
	actions: {
		ClickedMute: { description: "Mute or unmute the reader", consequential: false },
		ClickedLeave: { description: "Leave the call" },
	},
})

// a soft outer ring that fades in and out; opacity only, so it never repaints
const pulse = stylex.keyframes({ "0%, 100%": { opacity: 0 }, "50%": { opacity: 1 } })

const pseudo = stylex.create({
	// the soft outer ring around a speaker's face
	ring: {
		"::after": {
			content: "''",
			position: "absolute",
			inset: 0,
			borderRadius: "inherit",
			boxShadow: `0 0 0 4px ${tint.successEdge}`,
			pointerEvents: "none",
			opacity: 0,
			animationName: { default: pulse, "@media (prefers-reduced-motion: reduce)": "none" },
			animationDuration: motion.pulse,
			animationIterationCount: "infinite",
			animationTimingFunction: motion.ease,
		},
	},
})
// StyleX types a style with a condition inside a pseudo-element as no style at all, though stylex.attrs applies it
const ring = pseudo.ring as unknown as Style

const styles = stylex.create({
	bar: {
		boxSizing: "border-box",
		display: "grid",
		gap: space.md,
		padding: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		boxShadow: elevation.raised,
		minWidth: 0,
	},
	head: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	live: { inlineSize: 8, blockSize: 8, flexShrink: 0, borderRadius: corner.pill, backgroundColor: color.success },
	title: {
		display: "grid",
		minWidth: 0,
		flexGrow: 1,
		minBlockSize: { default: null, "@media (pointer: coarse)": density.control },
		alignContent: "center",
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		borderRadius: corner.tag,
	},
	titleName: { fontSize: font.sm, fontWeight: weight.semibold, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	titleMeta: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	faces: { display: "flex", flexWrap: "wrap", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	face: { position: "relative", display: "grid", borderRadius: corner.pill, transitionProperty: "box-shadow", transitionDuration: motion.base },
	speaking: {
		boxShadow: `0 0 0 2px ${color.success}`,
	},
	mutedMark: {
		position: "absolute",
		insetInlineEnd: -3,
		insetBlockEnd: -3,
		display: "grid",
		placeItems: "center",
		inlineSize: 14,
		blockSize: 14,
		borderRadius: corner.pill,
		backgroundColor: color.danger,
		color: color.panel,
		boxShadow: `0 0 0 2px ${color.panel}`,
	},
	more: { alignSelf: "center", fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	controls: { display: "flex", alignItems: "center", gap: space.xs },
	problem: {
		display: "flex",
		alignItems: "start",
		gap: space.xs,
		paddingBlock: space.xs,
		paddingInline: space.sm,
		borderRadius: corner.control,
		backgroundColor: `color-mix(in srgb, ${color.caution} 14%, ${color.panel})`,
		color: color.fg,
		fontSize: font.sm,
		justifySelf: "center",
		maxInlineSize: "36rem",
	},
	problemText: { flex: 1, minInlineSize: 0, overflowWrap: "anywhere" },
	problemClose: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: 20,
		blockSize: 20,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: "transparent",
		color: color.muted,
		cursor: "pointer",
	},
	control: {
		display: "grid",
		placeItems: "center",
		inlineSize: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 },
		blockSize: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 },
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, color, transform",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	controlOff: { backgroundColor: { default: `color-mix(in srgb, ${color.danger} 14%, ${color.panel})`, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, ${color.danger} 20%, ${color.panel})` } }, color: color.danger },
	controlOn: { backgroundColor: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, color: color.panel },
	leave: { marginInlineStart: "auto", backgroundColor: { default: color.danger, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.danger } }, color: color.panel, inlineSize: { default: 52, "@media (pointer: coarse)": 56 } },
	// the stage: tiles on a dark ground, the controls below
	stage: {
		containerType: "inline-size",
		display: "grid",
		gridTemplateRows: "auto minmax(0, 1fr) auto",
		gap: space.lg,
		blockSize: "100%",
		minBlockSize: 0,
		padding: space.lg,
		backgroundColor: color.app,
		color: color.fg,
	},
	// on a narrow stage the count and who's speaking drop below the name rather than squeeze it to "#desig…"
	stageHead: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: space.md, rowGap: space.xs, minWidth: 0 },
	stageTitle: { margin: 0, minWidth: 0, maxWidth: "100%", fontSize: font.base, fontWeight: weight.semibold, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	stageMeta: { fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	tiles: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(auto-fit, minmax(180px, 1fr))", "@container (max-width: 420px)": "repeat(2, minmax(0, 1fr))" },
		alignContent: "center",
		gap: space.md,
		minBlockSize: 0,
		overflowY: "auto",
		overscrollBehavior: "contain",
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	tile: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		minWidth: 0,
		borderRadius: corner.card,
		backgroundColor: color.raised,
		transitionProperty: "box-shadow",
		transitionDuration: motion.base,
	},
	tileStage: { aspectRatio: "16 / 10" },
	// a live camera or screen fills its tile; the reader sees their own camera as in a mirror
	feed: { position: "absolute", inset: 0, inlineSize: "100%", blockSize: "100%", objectFit: "cover", borderRadius: "inherit", backgroundColor: color.raised },
	mirror: { transform: "scaleX(-1)" },
	feedRound: { borderRadius: corner.pill },
	faceFeed: { position: "relative", display: "block", inlineSize: 28, blockSize: 28, borderRadius: corner.pill, overflow: "hidden" },
	screenFeed: { objectFit: "contain" },
	// a live screen holds a screen's shape, short enough that the faces stay in view
	screenLive: { blockSize: "min(55svh, 52cqi)" },
	barScreen: { position: "relative", aspectRatio: "16 / 9", borderRadius: corner.control, overflow: "hidden", backgroundColor: color.raised },
	// an outline, drawn over a live camera as over a face
	tileSpeaking: { outline: `3px solid ${color.success}`, outlineOffset: `calc(-1 * ${stroke.focusGap})` },
	screen: { gridColumnStart: "1", gridColumnEnd: "-1", gridRowEnd: "span 2", backgroundColor: color.selected },
	screenText: { fontSize: font.sm, color: color.muted },
	tileName: {
		position: "absolute",
		insetInlineStart: space.sm,
		insetBlockEnd: space.sm,
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		maxInlineSize: "calc(100% - 16px)",
		paddingInline: space.sm,
		paddingBlock: space.xxs,
		borderRadius: corner.tag,
		backgroundColor: `color-mix(in srgb, ${color.app} 72%, transparent)`,
		fontSize: font.xs,
		fontWeight: weight.medium,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	stageControls: { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: space.md },
	stageLeave: { marginInlineStart: 0 },
	icon: { display: "block" },
	// someone asked in who hasn't picked up: faded, breathing
	// the pulse's low point; it breathes up to full
	ringing: { display: "grid", opacity: 0.5, animationName: { default: pulse, "@media (prefers-reduced-motion: reduce)": "none" }, animationDuration: motion.pulse, animationIterationCount: "infinite", animationTimingFunction: motion.ease },
	chat: { position: "relative" },
	chatCount: {
		position: "absolute",
		insetBlockStart: -2,
		insetInlineEnd: -2,
		minInlineSize: 16,
		blockSize: 16,
		paddingInline: space.xs,
		boxSizing: "border-box",
		borderRadius: corner.pill,
		backgroundColor: color.fg,
		color: color.panel,
		fontSize: font.xxs,
		fontWeight: weight.semibold,
		// eslint-disable-next-line no-restricted-syntax -- the line is the badge's height, so the text sits centered
		lineHeight: "16px",
		textAlign: "center",
		fontVariantNumeric: "tabular-nums",
	},
})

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

const Icon = <M>(h: Html.H<M>, d: string, size = 18) =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8",
		"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(styles.icon) }).children(h.path.attrs({ d }))

export const Call = /* @__PURE__ */ Html.component({
	name: "Call",
	props: CallProps,
	model: Schema.Null,
	message: CallMessage,
	events: CallEvents,
	reads: { locale: localeSource },
}).make({
	init: () => null,
	subscriptions: ($) => [CallAgent($)],
	update: {
		ClickedMute: ($) => $.emit(CallEvents.RequestedMute({ muted: !$.props.muted })),
		ClickedVideo: ($) => $.emit(CallEvents.RequestedVideo({ on: !$.props.video })),
		ClickedShare: ($) => $.emit(CallEvents.RequestedShare({ on: !$.props.sharing })),
		ClickedLeave: ($) => $.emit(CallEvents.RequestedLeave()),
		ClickedLayout: ($) => $.emit(CallEvents.RequestedLayout({ layout: $.props.layout === "bar" ? "stage" : "bar" })),
		ClickedInvite: ($) => $.emit(CallEvents.RequestedInvite()),
		ClickedChat: ($) => $.emit(CallEvents.RequestedChat()),
		ClickedDismissProblem: ($) => $.emit(CallEvents.RequestedDismissProblem()),
		MediaStopped: ($, { device, error }) => {
			const reason = stoppedReason($, device, error)
			return $.emit(CallEvents.MediaStopped({ device, ...(reason === undefined ? {} : { reason }) }))
		},
	},
	view: (h) => {
		const props = h.props
		const people = props.participants
		const length = callLength(props.startedAt, props.now)
		const invited = props.invited ?? []
		const controls = [
			h.button.key("mute").attrs({ type: "button", "aria-label": props.muted ? t(h, "call.unmute") : t(h, "call.mute"), "aria-pressed": `${props.muted}`, title: props.muted ? t(h, "call.unmute") : t(h, "call.mute"),
				...sx(styles.control, props.muted && styles.controlOff) }).on("click", CallMessage.ClickedMute()).children(Icon(h, props.muted ? icons.micOff : icons.mic)),
			h.button.key("video").attrs({ type: "button", "aria-label": props.video ? t(h, "call.turnOffCamera") : t(h, "call.turnOnCamera"), "aria-pressed": `${props.video}`, title: t(h, "call.camera"),
				...sx(styles.control, props.video && styles.controlOn) }).on("click", CallMessage.ClickedVideo()).children(Icon(h, props.video ? icons.video : icons.videoOff)),
			h.button.key("share").attrs({ type: "button", "aria-label": props.sharing ? t(h, "call.stopSharing") : t(h, "call.shareYourScreen"), "aria-pressed": `${props.sharing}`, title: t(h, "call.shareScreen"),
				...sx(styles.control, props.sharing && styles.controlOn) }).on("click", CallMessage.ClickedShare()).children(Icon(h, icons.share)),
		]
		// the bar is narrow: Invite and Chat sit in its head, and in the row with the rest on the stage
		const extras = [
			props.invite === true && h.button.key("invite").attrs({ type: "button", "aria-label": t(h, "call.invitePeople"), title: t(h, "call.invitePeople"), ...sx(styles.control) })
				.on("click", CallMessage.ClickedInvite()).children(Icon(h, icons.invite)),
			props.chat !== undefined && h.button.key("chat").attrs({ type: "button", "aria-label": withNotes(h, t(h, "call.chat"), [countLabel(h, props.chat, "message")]), title: t(h, "call.chat"), ...sx(styles.control, styles.chat) })
				.on("click", CallMessage.ClickedChat()).children(Icon(h, icons.chat), props.chat > 0 && h.span.attrs({ "aria-hidden": "true", ...sx(styles.chatCount) }).children(String(props.chat))),
		]
		const rest = [
			h.button.key("layout").attrs({ type: "button", "aria-label": props.layout === "bar" ? t(h, "call.openTheNounof", { nounOf: nounOf(props) }) : t(h, "call.dockTheNounof", { nounOf: nounOf(props) }), title: props.layout === "bar" ? t(h, "call.open") : t(h, "call.dock"),
				...sx(styles.control) }).on("click", CallMessage.ClickedLayout()).children(Icon(h, props.layout === "bar" ? icons.expand : icons.collapse)),
			h.button.key("leave").attrs({ type: "button", "aria-label": t(h, "call.leaveTheNounof", { nounOf: nounOf(props) }), title: t(h, "call.leave"), ...sx(styles.control, styles.leave, props.layout === "stage" && styles.stageLeave) })
				.on("click", CallMessage.ClickedLeave()).children(Icon(h, icons.leave)),
		]
		const announcement = speakingLine(people, t(h, "call.speaking"))
		// the reader's own camera and screen, played from this browser
		const live = props.live === true && props.me !== undefined
		const myCamera = live && props.video
		const myScreen = live && props.sharing
		const camera = (round: boolean) => h.video.key("camera").attrs({ autoplay: "", muted: "", playsinline: "", "aria-hidden": "true", ...sx(styles.feed, styles.mirror, round && styles.feedRound) })
			.onMount(LiveMedia({ device: "camera" }))
		const screen = h.video.key("screen").attrs({ autoplay: "", muted: "", playsinline: "", "aria-hidden": "true", ...sx(styles.feed, styles.screenFeed) })
			.onMount(LiveMedia({ device: "screen" }))
		// a camera or screen that couldn't start: said at once, above the controls
		const problem = props.problem !== undefined && h.div.key("problem").attrs({ role: "alert", ...sx(styles.problem) }).children(
			h.span.attrs(sx(styles.problemText)).children(props.problem),
			h.button.attrs({ type: "button", "aria-label": t(h, "call.dismiss"), ...sx(styles.problemClose) }).on("click", CallMessage.ClickedDismissProblem()).children(Icon(h, icons.close, 12)),
		)
		if (props.layout === "bar") {
			return h.section.attrs({ "aria-label": t(h, props.direct === true ? "call.nounofWithTitle" : "call.nounofInTitle", { nounOf: nounOf(props, true), title: props.title }), ...sx(styles.bar) }).children(
				h.div.attrs(sx(styles.head)).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.live) }),
					h.button.attrs({ type: "button", ...sx(styles.title) }).on("click", CallMessage.ClickedLayout()).children(
						h.span.attrs(sx(styles.titleName)).children(props.title),
						h.span.attrs(sx(styles.titleMeta)).children([`${countLabel(h, people.length, "person")} · ${length}`, announcement].filter((x) => x !== "").join(" · ")),
					),
					...extras,
				),
				h.ul.attrs({ "aria-label": t(h, "call.inTheNounof", { nounOf: nounOf(props) }), ...sx(styles.faces) }).children(
					...people.slice(0, BAR_FACES).map((p) => h.li.key(p.id).attrs({
						"aria-label": withNotes(h, p.name, [p.muted === true && t(h, "call.muted"), p.speaking === true && p.muted !== true && t(h, "call.speaking")]),
						...sx(styles.face, p.speaking === true && p.muted !== true && [styles.speaking, ring]),
					}).children(
						myCamera && p.id === props.me ? h.span.attrs(sx(styles.faceFeed)).children(camera(true)) : Avatar(h, { id: p.id, name: p.name, agent: p.agent === true }, 28),
						p.muted === true && h.span.attrs({ "aria-hidden": "true", ...sx(styles.mutedMark) }).children(Icon(h, icons.micOff, 9)),
					)),
					...invited.slice(0, Math.max(0, BAR_FACES - people.length)).map((p) => h.li.key(`invited:${p.id}`).attrs({
						"aria-label": withNotes(h, p.name, [t(h, "call.ringing")]),
						...sx(styles.face, styles.ringing),
					}).children(Avatar(h, { id: p.id, name: p.name }, 28))),
					people.length > BAR_FACES && h.li.key("more").attrs(sx(styles.more)).children(`+${people.length - BAR_FACES}`),
				),
				myScreen && h.div.key("screen").attrs({ role: "img", "aria-label": t(h, "call.yourScreen"), ...sx(styles.barScreen) }).children(screen),
				problem,
				h.div.attrs({ role: "group", "aria-label": t(h, "call.nounofControls", { nounOf: nounOf(props, true) }), ...sx(styles.controls) }).children(...controls, ...rest),
			)
		}
		const sharer = myScreen ? people.find((p) => p.id === props.me) : people.find((p) => p.sharing === true)
		// the stage is always dark, as a room with the lights down
		return h.section.attrs({ "aria-label": t(h, props.direct === true ? "call.nounofWithTitle" : "call.nounofInTitle", { nounOf: nounOf(props, true), title: props.title }), ...sx(scheme.dark, styles.stage) }).children(
			h.div.attrs(sx(styles.stageHead)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.live) }),
				h.h2.attrs(sx(styles.stageTitle)).children(props.noun === undefined && props.direct !== true ? props.title : t(h, props.direct === true ? "call.nounofWithTitle" : "call.nounofInTitle", { nounOf: nounOf(props, true), title: props.title })),
				h.span.attrs(sx(styles.stageMeta)).children(`${countLabel(h, people.length, "person")} · ${length}`),
				h.span.attrs({ role: "status", "aria-live": "polite", ...sx(styles.stageMeta) }).children(announcement),
			),
			h.ul.attrs({ "aria-label": t(h, "call.inTheNounof", { nounOf: nounOf(props) }), ...sx(styles.tiles) }).children(
				sharer !== undefined && h.li.key("screen").attrs({ "aria-label": t(h, "call.nameSScreen", { name: sharer.name }), ...sx(styles.tile, styles.screen, myScreen && sharer.id === props.me && styles.screenLive) }).children(
					myScreen && sharer.id === props.me ? screen : h.span.attrs(sx(styles.screenText)).children(t(h, "call.nameIsSharingTheir", { name: sharer.name })),
				),
				...people.map((p) => h.li.key(p.id).attrs({
					"aria-label": withNotes(h, p.name, [p.muted === true && t(h, "call.muted"), p.speaking === true && p.muted !== true && t(h, "call.speaking")]),
					...sx(styles.tile, styles.tileStage, p.speaking === true && p.muted !== true && styles.tileSpeaking),
				}).children(
					myCamera && p.id === props.me ? camera(false) : Avatar(h, { id: p.id, name: p.name, agent: p.agent === true }, 64),
					h.span.attrs(sx(styles.tileName)).children(p.muted === true && Icon(h, icons.micOff, 12), p.name),
				)),
				...invited.map((p) => h.li.key(`invited:${p.id}`).attrs({ "aria-label": withNotes(h, p.name, [t(h, "call.ringing")]), ...sx(styles.tile, styles.tileStage) }).children(
					h.span.attrs(sx(styles.ringing)).children(Avatar(h, { id: p.id, name: p.name }, 64)),
					h.span.attrs(sx(styles.tileName)).children(withNotes(h, p.name, [t(h, "call.ringing")])),
				)),
			),
			problem,
			h.div.attrs({ role: "group", "aria-label": t(h, "call.nounofControls", { nounOf: nounOf(props, true) }), ...sx(styles.stageControls) }).children(...controls, ...extras, ...rest),
		)
	},
})
