import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { Select } from "./FormControls.ts"
import { spinning } from "./Loop.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, leading, motion, space, weight, stroke } from "./tokens.stylex.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { videoPlayerLabels } from "./locale/en/videoPlayer.ts"

const { t } = labels(videoPlayerLabels)

// VideoPlayer: a video with the page's own controls: a product tour, a lesson, a recorded demo, a
// clip attached to a bug. Play, back and forward 10 seconds, a position bar that shows what's loaded,
// marks each chapter and names the time under the pointer, volume, speed, captions and full screen.
// The controls fade while it plays and come back on a move, a tap or a key. Chapters list under the
// video, the one playing marked, each a button that plays from there. Keys while focus is in the
// player: Space or K to play and pause, J and L for 10 seconds, the arrows for 5, M to mute, C for
// captions, F for full screen, 0 to 9 to jump to a tenth.
//
//   VideoPlayer(h, { props: { label: "Setting up a workspace", src: "/tour.mp4",
//     poster: "/tour.jpg", width: 1920, height: 1080, chapters, captions } })
//
// `chapterAt` and `cueAt` work alone, for a transcript beside the video.

export const VideoChapter = /* @__PURE__ */ Schema.Struct({ start: Schema.Number, label: Schema.String })
export type VideoChapter = typeof VideoChapter.Type

export const VideoCue = /* @__PURE__ */ Schema.Struct({ start: Schema.Number, end: Schema.Number, text: Schema.String })
export type VideoCue = typeof VideoCue.Type

/** The chapter playing at `time`: the last to start at or before it. */
export const chapterAt = (chapters: ReadonlyArray<VideoChapter>, time: number): number => {
	let found = -1
	for (const [i, c] of chapters.entries()) if (c.start <= time) found = i
	return found
}

/** The caption showing at `time`, if any. */
export const cueAt = (cues: ReadonlyArray<VideoCue>, time: number): VideoCue | undefined => cues.find((c) => time >= c.start && time < c.end)

/** "1:07", "1:02:03" */
const clock = (seconds: number): string => {
	const s = Math.max(0, Math.floor(seconds))
	const h = Math.floor(s / 3600)
	const m = Math.floor((s % 3600) / 60)
	const pad = (n: number) => String(n).padStart(2, "0")
	return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

const spoken = (from: object, seconds: number) => {
	const s = Math.max(0, Math.floor(seconds))
	const m = Math.floor(s / 60)
	return m === 0 ? countLabel(from, s, "second") : s % 60 === 0 ? countLabel(from, m, "minute") : `${countLabel(from, m, "minute")} ${countLabel(from, s % 60, "second")}`
}

export const VideoPlayerProps = /* @__PURE__ */ Schema.Struct({
	/** What the video is: "Setting up a workspace". Names the player. */
	label: Schema.String,
	src: Schema.String,
	/** The picture before it plays. */
	poster: Schema.optional(Schema.String),
	/** The video's own size, for the frame's shape before it loads. */
	width: Schema.Number,
	height: Schema.Number,
	chapters: Schema.optional(Schema.Array(VideoChapter)),
	/** Captions, drawn over the video in the page's type. */
	captions: Schema.optional(Schema.Array(VideoCue)),
	/** Captions on from the start. */
	captionsOn: Schema.optional(Schema.Boolean),
	/** Starts the ids inside it, unique on the page; "video" by default. */
	id: Schema.optional(Schema.String),
})
export type VideoPlayerProps = typeof VideoPlayerProps.Type

export const VideoPlayerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** It played to the end. */
	Finished: {},
	/** A new chapter started playing. */
	ReachedChapter: { index: Schema.Number },
})

const rates = [0.5, 0.75, 1, 1.25, 1.5, 2] as const

const VideoPlayerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	HeardTime: { time: Schema.Number, buffered: Schema.Number },
	HeardPlaying: { playing: Schema.Boolean, ended: Schema.Boolean },
	HeardWaiting: { waiting: Schema.Boolean },
	HeardDuration: { duration: Schema.Number },
	HeardVolume: { volume: Schema.Number, muted: Schema.Boolean },
	HeardRate: { rate: Schema.Number },
	HeardFullscreen: { on: Schema.Boolean },
	Idled: { idle: Schema.Boolean },
	HoveredTrack: { at: Schema.NullOr(Schema.Number) },
	ToggledCaptions: {},
})
type VideoPlayerMessage = typeof VideoPlayerMessage.Type

type Fullscreenable = HTMLElement & { webkitRequestFullscreen?: () => void }
type WebkitVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void }
type WebkitDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void }

/**
 * The page's controls drive the video element (play, seek, volume, speed, full screen), and the
 * model follows what the element reports, so the two never disagree.
 */
const DriveVideo = /* @__PURE__ */ Mount.makeStream("VideoPlayer.DriveVideo", {}, (node: HTMLElement) =>
	Stream.callback<VideoPlayerMessage>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const video = node.querySelector("video")
				const player = node.querySelector<HTMLElement>("[data-player]") ?? node
				if (video === null) return () => undefined
				const send = (m: VideoPlayerMessage) => Queue.offerUnsafe(queue, m)
				const loaded = () => {
					const b = video.buffered
					for (let i = 0; i < b.length; i++) if (b.start(i) <= video.currentTime + 0.5 && b.end(i) >= video.currentTime) return b.end(i)
					return video.currentTime
				}
				const time = () => send(VideoPlayerMessage.HeardTime({ time: video.currentTime, buffered: loaded() }))
				const playing = () => send(VideoPlayerMessage.HeardPlaying({ playing: !video.paused, ended: video.ended }))
				const waiting = () => send(VideoPlayerMessage.HeardWaiting({ waiting: true }))
				const ready = () => send(VideoPlayerMessage.HeardWaiting({ waiting: false }))
				const duration = () => {
					if (Number.isFinite(video.duration)) send(VideoPlayerMessage.HeardDuration({ duration: video.duration }))
				}
				const volume = () => send(VideoPlayerMessage.HeardVolume({ volume: video.volume, muted: video.muted }))
				const rate = () => send(VideoPlayerMessage.HeardRate({ rate: video.playbackRate }))
				const doc = document as WebkitDocument
				const fullscreen = () => send(VideoPlayerMessage.HeardFullscreen({ on: (document.fullscreenElement ?? doc.webkitFullscreenElement ?? null) === player }))
				const toggle = () => {
					if (video.paused || video.ended) void video.play().catch(() => undefined)
					else video.pause()
				}
				const seek = (to: number) => {
					const end = Number.isFinite(video.duration) ? video.duration : to
					video.currentTime = Math.min(Math.max(0, to), end)
					time()
				}
				const screen = () => {
					if ((document.fullscreenElement ?? doc.webkitFullscreenElement ?? null) !== null) {
						if (document.exitFullscreen !== undefined) void document.exitFullscreen().catch(() => undefined)
						else doc.webkitExitFullscreen?.()
						return
					}
					const el = player as Fullscreenable
					if (el.requestFullscreen !== undefined) void el.requestFullscreen().catch(() => undefined)
					else if (el.webkitRequestFullscreen !== undefined) el.webkitRequestFullscreen()
					// a phone's browser only puts the video itself full screen
					else (video as WebkitVideo).webkitEnterFullscreen?.()
				}
				// the controls fade two and a half seconds after the last move while it plays
				let timer = 0
				let idle = false
				const wake = () => {
					clearTimeout(timer)
					if (idle) {
						idle = false
						send(VideoPlayerMessage.Idled({ idle: false }))
					}
					timer = window.setTimeout(() => {
						if (video.paused || node.contains(document.activeElement) && document.activeElement?.matches("input, select") === true) return
						idle = true
						send(VideoPlayerMessage.Idled({ idle: true }))
					}, 2500)
				}
				const click = (event: MouseEvent) => {
					const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-play], [data-skip], [data-seek], [data-mute], [data-screen]") : null
					if (target === null) return
					if (target.dataset.play !== undefined) toggle()
					else if (target.dataset.skip !== undefined) seek(video.currentTime + Number(target.dataset.skip))
					else if (target.dataset.seek !== undefined) {
						seek(Number(target.dataset.seek))
						if (video.paused) void video.play().catch(() => undefined)
					} else if (target.dataset.mute !== undefined) {
						video.muted = !video.muted
						if (!video.muted && video.volume === 0) video.volume = 0.5
					} else screen()
					wake()
				}
				const dblclick = (event: MouseEvent) => {
					if (event.target instanceof Element && event.target.closest("[data-surface]") !== null) screen()
				}
				const input = (event: Event) => {
					const t = event.target
					if (t instanceof HTMLInputElement && t.dataset.position !== undefined) seek(Number(t.value))
					if (t instanceof HTMLInputElement && t.dataset.volume !== undefined) {
						video.volume = Number(t.value)
						video.muted = Number(t.value) === 0
					}
					if (t instanceof HTMLSelectElement && t.dataset.rate !== undefined) video.playbackRate = Number(t.value)
				}
				const key = (event: KeyboardEvent) => {
					if (event.ctrlKey || event.metaKey || event.altKey) return
					const t = event.target
					const field = t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type !== "range")
					const onRange = t instanceof HTMLInputElement && t.type === "range"
					const onButton = t instanceof HTMLButtonElement
					if (field) return
					const k = event.key.toLowerCase()
					let handled = true
					if (k === "k" || (k === " " && !onButton)) toggle()
					else if (k === "j") seek(video.currentTime - 10)
					else if (k === "l") seek(video.currentTime + 10)
					else if (!onRange && k === "arrowleft") seek(video.currentTime - 5)
					else if (!onRange && k === "arrowright") seek(video.currentTime + 5)
					else if (k === "m") video.muted = !video.muted
					else if (k === "c") send(VideoPlayerMessage.ToggledCaptions())
					else if (k === "f") screen()
					else if (!onRange && /^[0-9]$/.test(k) && Number.isFinite(video.duration)) seek((Number(k) / 10) * video.duration)
					else handled = false
					if (handled) event.preventDefault()
					wake()
				}
				// the time under the pointer on the position bar
				const track = node.querySelector<HTMLElement>("[data-track]")
				const hover = (event: PointerEvent) => {
					if (track === null) return
					const r = track.getBoundingClientRect()
					send(VideoPlayerMessage.HoveredTrack({ at: Math.min(1, Math.max(0, (event.clientX - r.left) / r.width)) }))
				}
				const leave = () => send(VideoPlayerMessage.HoveredTrack({ at: null }))
				const pairs: ReadonlyArray<readonly [EventTarget, string, EventListener]> = [
					[video, "timeupdate", time],
					[video, "seeked", time],
					[video, "progress", time],
					[video, "play", playing],
					[video, "pause", playing],
					[video, "ended", playing],
					[video, "waiting", waiting],
					[video, "playing", ready],
					[video, "canplay", ready],
					[video, "loadedmetadata", duration],
					[video, "durationchange", duration],
					[video, "volumechange", volume],
					[video, "ratechange", rate],
					[video, "play", wake],
					[document, "fullscreenchange", fullscreen],
					[document, "webkitfullscreenchange", fullscreen],
					[node, "click", click as EventListener],
					[node, "dblclick", dblclick as EventListener],
					[node, "input", input],
					[node, "change", input],
					[node, "keydown", key as EventListener],
					[node, "pointermove", wake],
					[node, "pointerdown", wake],
					...(track === null ? [] : [[track, "pointermove", hover as EventListener], [track, "pointerleave", leave]] as const),
				]
				for (const [t, e, f] of pairs) t.addEventListener(e, f)
				duration()
				volume()
				return () => {
					clearTimeout(timer)
					video.pause()
					for (const [t, e, f] of pairs) t.removeEventListener(e, f)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	))

const styles = stylex.create({
	root: { display: "grid", gap: space.md, margin: 0, minInlineSize: 0 },
	player: {
		position: "relative",
		overflow: "hidden",
		borderRadius: corner.card,
		backgroundColor: color.mediaStage,
		color: color.onMedia,
		colorScheme: "dark",
		containerType: "inline-size",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	full: { borderRadius: 0, display: "grid", placeItems: "center" },
	ratio: (r: string) => ({ aspectRatio: r }),
	video: { display: "block", inlineSize: "100%", blockSize: "100%", objectFit: "contain" },
	idle: { cursor: "none" },
	surface: { position: "absolute", inset: 0, cursor: "pointer" },
	big: {
		position: "absolute",
		insetBlockStart: "50%",
		insetInlineStart: "50%",
		display: "grid",
		placeItems: "center",
		inlineSize: 64,
		blockSize: 64,
		marginBlockStart: -32,
		marginInlineStart: -32,
		borderRadius: corner.pill,
		backgroundColor: color.mediaScrim,
		pointerEvents: "none",
		transitionProperty: "opacity, transform",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
	},
	bigGone: { opacity: 0, transform: "scale(1.25)" },
	spinner: {
		position: "absolute",
		insetBlockStart: "50%",
		insetInlineStart: "50%",
		inlineSize: 36,
		blockSize: 36,
		marginBlockStart: -18,
		marginInlineStart: -18,
		borderRadius: corner.pill,
		borderWidth: 3,
		borderStyle: "solid",
		borderColor: color.mediaWash,
		borderTopColor: color.onMedia,
		pointerEvents: "none",
	},
	cue: {
		position: "absolute",
		insetInline: space.xl,
		insetBlockEnd: space.xl,
		display: "flex",
		justifyContent: "center",
		pointerEvents: "none",
		transitionProperty: "transform",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
	},
	cueUp: { transform: "translateY(-64px)" },
	cueText: { maxInlineSize: "40ch", paddingBlock: space.xxs, paddingInline: space.sm, borderRadius: corner.tag, backgroundColor: color.mediaScrimStrong, fontSize: { default: font.base, "@container (min-width: 720px)": font.lg }, lineHeight: leading.label, textAlign: "center", unicodeBidi: "plaintext" },
	bar: {
		position: "absolute",
		insetInline: 0,
		insetBlockEnd: 0,
		display: "grid",
		gap: space.xxs,
		paddingInline: space.md,
		paddingBlockEnd: space.xs,
		paddingBlockStart: space.xxl,
		backgroundImage: `linear-gradient(to top, ${color.mediaScrimStrong}, transparent)`,
		transitionProperty: "opacity",
		transitionDuration: motion.base,
	},
	barGone: { opacity: { default: 0, ":focus-within": 1 }, pointerEvents: { default: "none", ":focus-within": "auto" } },
	// the position bar draws loaded and played under a range input that takes the pointer and the keys
	track: { position: "relative", blockSize: { default: 20, "@media (pointer: coarse)": 44 }, display: "flex", alignItems: "center", direction: "ltr", borderRadius: corner.tag, outline: { default: "none", ":has(> input:focus-visible)": `${stroke.focus} solid ${color.onMedia}` }, outlineOffset: stroke.focusGap },
	rail: { position: "absolute", insetInline: 0, blockSize: 4, borderRadius: corner.pill, backgroundColor: color.mediaWash, overflow: "hidden", pointerEvents: "none" },
	loaded: { position: "absolute", insetBlock: 0, insetInlineStart: 0, backgroundColor: color.mediaWash },
	played: { position: "absolute", insetBlock: 0, insetInlineStart: 0, backgroundColor: color.accent },
	wide: (w: string) => ({ inlineSize: w }),
	gap: { position: "absolute", insetBlock: 0, inlineSize: space.xxs, marginInlineStart: -1, backgroundColor: color.mediaScrim },
	at: (x: string) => ({ insetInlineStart: x }),
	// fixed shape: half the knob, so it centers on its point
	knob: { position: "absolute", inlineSize: 12, blockSize: 12, marginInlineStart: -6, borderRadius: corner.pill, backgroundColor: color.onMedia, pointerEvents: "none", boxShadow: `0 0 0 ${stroke.hairline} ${color.mediaScrim}` },
	range: { position: "absolute", inset: 0, inlineSize: "100%", blockSize: "100%", margin: 0, opacity: 0, cursor: "pointer" },
	peek: { position: "absolute", insetBlockEnd: "100%", marginBlockEnd: space.xs, transform: "translateX(-50%)", paddingBlock: space.xxs, paddingInline: space.sm, borderRadius: corner.tag, backgroundColor: color.mediaScrimStrong, fontSize: font.xs, whiteSpace: "nowrap", pointerEvents: "none", fontVariantNumeric: "tabular-nums" },
	row: { display: "flex", alignItems: "center", gap: space.xxs, minInlineSize: 0 },
	grow: { flexGrow: 1, minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.xs, color: color.onMediaMuted },
	time: { fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", direction: "ltr", unicodeBidi: "isolate", paddingInline: space.xs },
	icon: {
		position: "relative",
		display: "inline-grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: { default: 36, "@media (pointer: coarse)": 44 },
		blockSize: { default: 36, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.mediaWash } },
		color: color.onMedia,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.onMedia}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
	},
	iconOn: { color: color.accent },
	// a small player keeps play, mute, time, speed, captions and full screen
	roomy: { display: { default: null, "@container (max-width: 30rem)": "none" } },
	volume: { inlineSize: 72, accentColor: color.onMedia, cursor: "pointer", display: { default: null, "@media (pointer: coarse)": "none" } },
	rate: { inlineSize: "auto", backgroundColor: color.mediaWash, borderColor: "transparent", color: color.onMedia },
	chapters: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	chapter: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		inlineSize: "100%",
		minBlockSize: { default: 36, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	chapterNow: { backgroundColor: color.hover, fontWeight: weight.semibold },
	chapterTime: { minInlineSize: "4ch", color: color.muted, fontSize: font.xs, fontVariantNumeric: "tabular-nums", direction: "ltr", unicodeBidi: "isolate" },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
})

const icon = <M>(h: Html.H<M>, d: ReadonlyArray<string>, fill = false) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "18", height: "18", fill: "none", "aria-hidden": "true" }).children(
		d.map((p, i) => h.path.key(String(i)).attrs(fill ? { d: p, fill: "currentColor" } : { d: p, stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" })),
	)

const playIcon = ["M5 3l8 5-8 5z"]
const pauseIcon = ["M4.5 3h2.5v10H4.5zM9 3h2.5v10H9z"]

/** A video with the page's own controls, chapters and captions. */
export const VideoPlayer = /* @__PURE__ */ Html.component({
	name: "VideoPlayer",
	props: VideoPlayerProps,
	model: Schema.Struct({
		playing: Schema.Boolean,
		ended: Schema.Boolean,
		started: Schema.Boolean,
		waiting: Schema.Boolean,
		time: Schema.Number,
		buffered: Schema.Number,
		duration: Schema.NullOr(Schema.Number),
		volume: Schema.Number,
		muted: Schema.Boolean,
		rate: Schema.Number,
		captions: Schema.Boolean,
		fullscreen: Schema.Boolean,
		idle: Schema.Boolean,
		hover: Schema.NullOr(Schema.Number),
	}),
	message: VideoPlayerMessage,
	events: VideoPlayerEvents,
	reads: { locale: localeSource },
}).make({
	init: ({ props }) => ({ playing: false, ended: false, started: false, waiting: false, time: 0, buffered: 0, duration: null, volume: 1, muted: false, rate: 1, captions: props.captionsOn ?? false, fullscreen: false, idle: false, hover: null }),
	update: {
		HeardTime: ($, { time, buffered }) => {
			const chapters = $.props.chapters ?? []
			const was = chapterAt(chapters, $.model.time)
			const now = chapterAt(chapters, time)
			const next = $.evolve({ time, buffered })
			return now !== was && now !== -1 && $.model.playing ? next.emit(VideoPlayerEvents.ReachedChapter({ index: now })) : next
		},
		HeardPlaying: ($, { playing, ended }) => {
			const next = $.evolve({ playing, ended, started: $.model.started || playing, idle: playing ? $.model.idle : false })
			return ended && !$.model.ended ? next.emit(VideoPlayerEvents.Finished()) : next
		},
		HeardWaiting: ($, { waiting }) => $.evolve({ waiting }),
		HeardDuration: ($, { duration }) => $.evolve({ duration }),
		HeardVolume: ($, { volume, muted }) => $.evolve({ volume, muted }),
		HeardRate: ($, { rate }) => $.evolve({ rate }),
		HeardFullscreen: ($, { on }) => $.evolve({ fullscreen: on }),
		Idled: ($, { idle }) => $.evolve({ idle: idle && $.model.playing }),
		HoveredTrack: ($, { at }) => $.evolve({ hover: at }),
		ToggledCaptions: ($) => $.evolve({ captions: !$.model.captions }),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "video"
		const chapters = props.chapters ?? []
		const cues = props.captions ?? []
		const duration = model.duration ?? 0
		const share = (t: number) => (duration > 0 ? `${((Math.min(t, duration) / duration) * 100).toFixed(3)}%` : "0%")
		const current = chapterAt(chapters, model.time)
		const cue = model.captions ? cueAt(cues, model.time) : undefined
		const hidden = model.idle && model.playing
		const quiet = model.muted || model.volume === 0
		const hoverTime = model.hover === null ? null : model.hover * duration
		const hoverChapter = hoverTime === null ? -1 : chapterAt(chapters, hoverTime)
		return h.figure.attrs({ "aria-labelledby": `${base}-label`, ...sx(styles.root) }).onMount(DriveVideo({})).children(
			h.div
				.attrs({ "data-player": "", role: "group", "aria-label": props.label, "aria-roledescription": t(h, "videoPlayer.videoPlayer"), ...sx(styles.player, model.fullscreen ? styles.full : styles.ratio(`${props.width} / ${props.height}`), hidden && styles.idle) })
				.children(
					h.video.attrs({ src: props.src, poster: props.poster, preload: "metadata", playsinline: "", "aria-hidden": "true", ...sx(styles.video) }),
					// a press on the picture plays and pauses; the Play button is the same for the keyboard
					h.div.attrs({ "data-play": "", "data-surface": "", "aria-hidden": "true", ...sx(styles.surface) }),
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.big, model.started && styles.bigGone) }).children(icon(h, playIcon, true)),
					model.waiting && model.playing ? h.span.attrs({ role: "status", "aria-label": t(h, "videoPlayer.loading"), ...sx(styles.spinner, spinning) }) : null,
					h.div.attrs(sx(styles.cue, !hidden && styles.cueUp)).children(cue === undefined ? null : h.span.attrs(sx(styles.cueText)).children(cue.text)),
					h.div.attrs(sx(styles.bar, hidden && styles.barGone)).children(
						h.div.attrs({ "data-track": "", ...sx(styles.track) }).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.rail) }).children(
								h.span.attrs(sx(styles.loaded, styles.wide(share(model.buffered)))),
								h.span.attrs(sx(styles.played, styles.wide(share(model.time)))),
								chapters.slice(1).map((c, i) => h.span.key(String(i)).attrs(sx(styles.gap, styles.at(share(c.start))))),
							),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.knob, styles.at(share(model.time))) }),
							hoverTime === null || duration === 0
								? null
								: h.span.attrs({ "aria-hidden": "true", ...sx(styles.peek, styles.at(share(hoverTime))) }).children(hoverChapter === -1 ? clock(hoverTime) : `${clock(hoverTime)} · ${chapters[hoverChapter]!.label}`),
							h.input.attrs({
								type: "range",
								"data-position": "",
								min: "0",
								max: String(Math.max(duration, 0.1)),
								step: "any",
								value: String(Math.min(model.time, duration)),
								"aria-label": t(h, "videoPlayer.position"),
								"aria-valuetext": t(h, "videoPlayer.spokenOfSpokenValue", { spoken: spoken(h, model.time), spoken2: spoken(h, duration), value: (current === -1 ? "" : `, ${chapters[current]!.label}`) }),
								...sx(styles.range),
							}),
						),
						h.div.attrs(sx(styles.row)).children(
							h.button.attrs({ type: "button", "data-play": "", "aria-label": model.playing ? t(h, "videoPlayer.pause") : (model.ended ? t(h, "videoPlayer.playAgain") : t(h, "videoPlayer.play")), title: model.playing ? t(h, "videoPlayer.pauseK") : t(h, "videoPlayer.playK"), ...sx(styles.icon) })
								.children(icon(h, model.playing ? pauseIcon : model.ended ? ["M3 8a5 5 0 1 0 1.5-3.5", "M3 2.5v2.5h2.5"] : playIcon, !model.ended || model.playing)),
							h.button.attrs({ type: "button", "data-skip": "-10", "aria-label": t(h, "videoPlayer.backSeconds"), title: t(h, "videoPlayer.backSecondsJ"), ...sx(styles.icon, styles.roomy) }).children(icon(h, ["M3 8a5 5 0 1 0 1.5-3.5", "M3 2.5v2.5h2.5"])),
							h.button.attrs({ type: "button", "data-skip": "10", "aria-label": t(h, "videoPlayer.forwardSeconds"), title: t(h, "videoPlayer.forwardSecondsL"), ...sx(styles.icon, styles.roomy) }).children(icon(h, ["M13 8a5 5 0 1 1-1.5-3.5", "M13 2.5v2.5h-2.5"])),
							h.button.attrs({ type: "button", "data-mute": "", "aria-label": quiet ? t(h, "videoPlayer.unmute") : t(h, "videoPlayer.mute"), title: quiet ? t(h, "videoPlayer.unmuteM") : t(h, "videoPlayer.muteM"), ...sx(styles.icon) })
								.children(icon(h, quiet ? ["M2.5 6h2.5l3.5-3v10l-3.5-3H2.5z", "M11 6l3 4M14 6l-3 4"] : ["M2.5 6h2.5l3.5-3v10l-3.5-3H2.5z", "M11 5.5a3.5 3.5 0 0 1 0 5", "M12.8 3.8a6 6 0 0 1 0 8.4"])),
							h.input.attrs({ type: "range", "data-volume": "", min: "0", max: "1", step: "0.05", value: String(model.muted ? 0 : model.volume), "aria-label": t(h, "videoPlayer.volume"), "aria-valuetext": `${Math.round((model.muted ? 0 : model.volume) * 100)}%`, ...sx(styles.volume, styles.roomy) }),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.time) }).children(`${clock(model.time)} / ${clock(duration)}`),
							h.span.attrs(sx(styles.grow)).children(current === -1 ? "" : chapters[current]!.label),
							Select(h, { size: "sm", style: styles.rate })
								.attrs({ "data-rate": "", "aria-label": t(h, "videoPlayer.speed"), title: t(h, "videoPlayer.speed") })
								.value(String(model.rate))
								.children(rates.map((r) => h.option.key(String(r)).attrs({ value: String(r) }).children(r === 1 ? "1×" : `${r}×`))),
							cues.length === 0
								? null
								: h.button
									.attrs({ type: "button", "aria-label": t(h, "videoPlayer.captions"), "aria-pressed": model.captions ? "true" : "false", title: t(h, "videoPlayer.captionsC"), ...sx(styles.icon, model.captions && styles.iconOn) })
									.on("click", VideoPlayerMessage.ToggledCaptions())
									.children(icon(h, ["M2 3.5h12v9H2z", "M7 6.5a1.5 1.5 0 1 0 0 3M12 6.5a1.5 1.5 0 1 0 0 3"])),
							h.button.attrs({ type: "button", "data-screen": "", "aria-label": model.fullscreen ? t(h, "videoPlayer.exitFullScreen") : t(h, "videoPlayer.fullScreen"), title: t(h, "videoPlayer.fullScreenF"), ...sx(styles.icon) })
								.children(icon(h, model.fullscreen ? ["M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4"] : ["M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"])),
						),
					),
				),
			h.figcaption.attrs({ id: `${base}-label`, ...sx(styles.heading) }).children(props.label),
			chapters.length === 0
				? null
				: h.ol.attrs({ "aria-label": t(h, "videoPlayer.chapters"), ...sx(styles.chapters) }).children(
					chapters.map((c, i) =>
						h.li.key(String(i)).children(
							h.button
								.attrs({ type: "button", "data-seek": String(c.start), "aria-current": i === current ? "true" : undefined, ...sx(styles.chapter, i === current && styles.chapterNow) })
								.children(h.span.attrs(sx(styles.chapterTime)).children(clock(c.start)), c.label),
						)),
				),
		)
	},
})
