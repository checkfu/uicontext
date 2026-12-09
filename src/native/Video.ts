import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { PathIcon } from "./Icon.ts"
import { alpha, pressFeedback, themed, themeOf, themeSource } from "./Theme.ts"

// A video on a phone, played where it sits: its poster with a play mark until pressed, then the
// platform's player with its own controls (play and pause, the scrubber, full screen). The player is
// react-native-video's view (`npx expo install react-native-video`). An app built without it hears
// `RequestedOpen` instead, to open the video in the phone's viewer. It fills the frame it's given:
//
//   h.view.style({ width: 280, aspectRatio: 16 / 9 }).children(
//     Video(h, { key: f.id, props: { uri: f.href, poster: f.preview, label: `Play ${f.name}` }, onEmit: { RequestedOpen: ... } }))

const VideoProps = /* @__PURE__ */ Schema.Struct({
	/** the video's address */
	uri: Schema.String,
	/** a picture to show until it plays */
	poster: Schema.optional(Schema.String),
	/** the play button's name for screen readers: "Play clip.mp4" */
	label: Schema.String,
	testID: Schema.optional(Schema.String),
})
export type VideoProps = typeof VideoProps.Type

const VideoModel = /* @__PURE__ */ Schema.Struct({ playing: Schema.Boolean })

const VideoMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ PressedPlay: {} })

export const VideoEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the app has no video view: open `uri` in the phone's viewer */
	RequestedOpen: { uri: Schema.String },
})

/** The view react-native-video registers. */
export const videoViewName = "RCTVideo"

/** Whether the app was built with a video view to play in place. */
export const canPlayInline = (): boolean =>
	(globalThis as { __nativeComponentRegistry__hasComponent?: (name: string) => boolean }).__nativeComponentRegistry__hasComponent?.(videoViewName) === true

// react-native-video's source, as its own JavaScript hands it over
const sourceOf = (uri: string) => ({
	uri,
	isNetwork: /^(https?|rtsp?):/u.test(uri),
	isAsset: /^(file|content|asset|assets-library|ipod-library):/u.test(uri),
	shouldCache: false,
	type: "",
	mainVer: 0,
	patchVer: 0,
	requestHeaders: [],
	startPosition: -1,
})

const player = /* @__PURE__ */ Native.defineView(() => new Native.Element<any, never, {}, "videoPlayer">("videoPlayer"), {
	viewName: videoViewName,
	defaults: { repeat: false, muted: false },
})

const poster = /* @__PURE__ */ Native.defineView(() => new Native.Element<any, never, {}, "videoPoster">("videoPoster"), {
	viewName: "RCTImageView",
	defaults: { resizeMode: "cover", overflow: "hidden" },
})

const styles = themed(() => ({
	frame: { width: "100%", height: "100%", overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#000000" },
	fill: { position: "absolute", top: 0, start: 0, end: 0, bottom: 0 },
	pressed: { opacity: 0.85 },
	play: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: alpha("#000000", 0.55) },
} as const))

const PLAY = "M8 5v14l11-7z"

/** A video that plays in place: poster and play mark, then the platform's player. */
export const Video = /* @__PURE__ */ Native.component({
	name: "Video",
	props: VideoProps,
	model: VideoModel,
	message: VideoMessage,
	events: VideoEvents,
	reads: { theme: themeSource },
}).make({
	init: () => ({ playing: false }),
	update: {
		PressedPlay: ($) => (canPlayInline() ? $.evolve({ playing: true }) : $.emit(VideoEvents.RequestedOpen({ uri: $.props.uri }))),
	},
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		if (model.playing) {
			return h.view.style(s.frame).prop("testID", props.testID).children(
				(player as Native.Element<typeof VideoMessage.Type, never, {}, "videoPlayer">).style(s.fill)
					// the platform's own controls: play and pause, the scrubber, full screen
					.props({ src: sourceOf(props.uri), controls: true, paused: false, resizeMode: "contain" }),
			)
		}
		return Pressable(h, { onPress: VideoMessage.PressedPlay(), props: { ...pressFeedback(s.pressed) } })
			.style(s.frame)
			.prop("role", "button")
			.prop("accessibilityLabel", props.label)
			.prop("testID", props.testID)
			.children(
				props.poster !== undefined && (poster as Native.Element<typeof VideoMessage.Type, never, {}, "videoPoster">).style(s.fill).prop("source", [{ uri: props.poster }]),
				h.view.style(s.play).prop("importantForAccessibility", "no-hide-descendants").children(PathIcon(h, PLAY, { size: 20, color: "white" })),
			)
	},
})
