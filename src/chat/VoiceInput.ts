import { Command, Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Context, Data, Effect, Queue, Schema, Stream } from "effect"
import { sx } from "../Sx.ts"
import { color, corner, elevation, font, motion, space, stroke, density } from "../tokens.stylex.ts"
import { iconStroke } from "../IconStroke.ts"
import { labels, localeSource } from "../Locale.ts"
import { voiceInputLabels } from "../locale/en/voiceInput.ts"

const { t } = labels(voiceInputLabels)

// Voice Input: talk instead of typing. Press the mic and let go to keep listening (then Send or
// Cancel), or hold it, talk, and let go to send. While it listens it covers the box it sits in (the
// Composer is one) with a live level meter, the time so far, what the app has heard so far, and
// Cancel and Send. Escape cancels, Enter sends.
//
// The component records; the app transcribes. Every second `Spoke` hands over the audio so far, for a
// live transcript the app passes back as `transcript`; `Finished` hands over the whole recording to
// turn into a message. Implement `Transcriber` with your speech-to-text service and run it from a
// Command. The browser asks for the microphone the first time; if the person says no, the panel says
// how to allow it.
//
//   VoiceInput(h, { props: { transcript: model.heard },
//     onEmit: { Spoke: ({ audio }) => Msg.Spoke({ audio }), Finished: ({ audio }) => Msg.FinishedVoice({ audio }),
//       RequestedCancel: () => Msg.CancelledVoice(), Started: () => undefined } })

/** Speech to text, for the app to implement with its own service. */
export class TranscriptionFailed extends Data.TaggedError("TranscriptionFailed")<{ readonly reason: string }> {}

export class Transcriber extends Context.Service<Transcriber, {
	/** what was said in `audio`, as text */
	readonly transcribe: (audio: Blob, seconds: number) => Effect.Effect<string, TranscriptionFailed>
}>()("uicontext/Transcriber") {}

const Phase = /* @__PURE__ */ Schema.Literals(["idle", "starting", "listening", "finishing", "denied", "unavailable"])
type Phase = typeof Phase.Type

const VoiceInputModel = /* @__PURE__ */ Schema.Struct({
	phase: Phase,
	/** "hold": sends when the press ends; "toggle": listens until Send or Cancel; "pending": pressed, not yet held */
	mode: Schema.Literals(["pending", "hold", "toggle"]),
	press: Schema.Number,
	/** the click that follows a press is part of the press, not a new one */
	swallowClick: Schema.Boolean,
})
type VoiceInputModel = typeof VoiceInputModel.Type

const VoiceInputMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PressedMic: {},
	ReleasedMic: {},
	ClickedMic: {},
	CompletedHoldWait: { press: Schema.Number },
	ClickedSend: {},
	ClickedCancel: {},
	PressedPanelKey: { key: Schema.String },
	StartedListening: {},
	FailedListening: { reason: Schema.Literals(["denied", "unavailable"]) },
	HeardAudio: { audio: Schema.instanceOf(Blob), seconds: Schema.Number },
	FinishedRecording: { audio: Schema.instanceOf(Blob), seconds: Schema.Number },
	ClickedDismissError: {},
})

export const VoiceInputEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the microphone is on */
	Started: {},
	/** the audio so far, about once a second, for a live transcript */
	Spoke: { audio: Schema.instanceOf(Blob), seconds: Schema.Number },
	/** the person sent the recording: transcribe it and send the text */
	Finished: { audio: Schema.instanceOf(Blob), seconds: Schema.Number },
	/** the person threw the recording away */
	RequestedCancel: {},
})

/** How long a press lasts before it counts as hold-to-talk. */
const HOLD_MS = 350
const BARS = 28

const WaitForHold = /* @__PURE__ */ Command.make("VoiceInput.WaitForHold", { args: { press: Schema.Number }, mode: "switch" }, ({ press }) =>
	Effect.sleep(HOLD_MS).pipe(Effect.as(VoiceInputMessage.CompletedHoldWait({ press }))))

const SendButton = /* @__PURE__ */ Html.ref("VoiceInput.send", "button")
const MicButton = /* @__PURE__ */ Html.ref("VoiceInput.mic", "button")
const silent = () => Component.noop

type Heard =
	| { readonly _tag: "Started" }
	| { readonly _tag: "Failed"; readonly reason: "denied" | "unavailable" }
	| { readonly _tag: "Spoke"; readonly audio: Blob; readonly seconds: number }
	| { readonly _tag: "Recorded"; readonly audio: Blob; readonly seconds: number }

const clockText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`

/**
 * Turns the microphone on for as long as the panel is in the page: draws the level on the panel's
 * bars and the time on its clock, and records. `finish` turning true stops the recording and hands
 * it over; leaving the page any other way throws it away. The tracks stop either way.
 */
const Listen = /* @__PURE__ */ Mount.makeStream("VoiceInput.Listen", { args: { finish: Schema.Boolean } }, (node: HTMLElement, initial, changes) =>
	Stream.callback<Heard>((queue) => Effect.gen(function* () {
		const offer = (heard: Heard) => Queue.offerUnsafe(queue, heard)
		const media = typeof navigator === "undefined" ? undefined : navigator.mediaDevices
		if (media?.getUserMedia === undefined || typeof MediaRecorder === "undefined") {
			offer({ _tag: "Failed", reason: "unavailable" })
			return
		}
		const state = { finish: initial.finish, frame: 0, ticker: 0 as ReturnType<typeof setInterval> | 0, recorder: undefined as MediaRecorder | undefined }
		// heard from the start: a finish asked for while the browser still starts the mic isn't missed
		yield* Stream.runForEach(changes, ({ finish }) => Effect.sync(() => {
			if (!finish || state.finish) return
			state.finish = true
			if (state.recorder !== undefined && state.recorder.state !== "inactive") state.recorder.stop()
		})).pipe(Effect.forkScoped)
		const session = yield* Effect.acquireRelease(
			Effect.tryPromise({ try: () => media.getUserMedia({ audio: true }), catch: (error) => error }).pipe(
				Effect.map((stream) => {
					const started = performance.now()
					const seconds = () => (performance.now() - started) / 1000
					const chunks: Array<Blob> = []
					const recorder = new MediaRecorder(stream)
					const audio = new AudioContext()
					// created after an await, so it may start suspended
					void audio.resume()
					const analyser = audio.createAnalyser()
					analyser.fftSize = 512
					audio.createMediaStreamSource(stream).connect(analyser)
					const samples = new Uint8Array(analyser.fftSize)
					const levels: Array<number> = Array.from({ length: BARS }, () => 0)
					const bars = [...node.querySelectorAll<HTMLElement>("[data-bar]")]
					const clock = node.querySelector<HTMLElement>("[data-clock]")
					let last = 0
					const draw = (now: number) => {
						state.frame = requestAnimationFrame(draw)
						// a new bar every 70ms, so the meter scrolls at a readable pace
						if (now - last < 70) return
						last = now
						analyser.getByteTimeDomainData(samples)
						let sum = 0
						for (const sample of samples) sum += ((sample - 128) / 128) ** 2
						const rms = Math.sqrt(sum / samples.length)
						levels.shift()
						levels.push(Math.min(1, rms * 4))
						bars.forEach((bar, i) => bar.style.setProperty("transform", `scaleY(${Math.max(0.08, levels[i] ?? 0).toFixed(3)})`))
					}
					state.frame = requestAnimationFrame(draw)
					state.ticker = setInterval(() => {
						if (clock !== null) clock.textContent = clockText(seconds())
					}, 250)
					recorder.addEventListener("dataavailable", (event) => {
						if (event.data.size > 0) chunks.push(event.data)
						if (recorder.state === "recording") offer({ _tag: "Spoke", audio: new Blob(chunks, { type: recorder.mimeType }), seconds: seconds() })
					})
					recorder.addEventListener("stop", () => {
						if (state.finish) offer({ _tag: "Recorded", audio: new Blob(chunks, { type: recorder.mimeType }), seconds: seconds() })
					})
					recorder.start(1000)
					state.recorder = recorder
					offer({ _tag: "Started" })
					return { stream, recorder, audio }
				}),
				Effect.tapError((error) => Effect.sync(() =>
					offer({ _tag: "Failed", reason: error instanceof DOMException && error.name === "NotAllowedError" ? "denied" : "unavailable" }))),
				Effect.option,
			),
			(session) => Effect.sync(() => {
				cancelAnimationFrame(state.frame)
				if (state.ticker !== 0) clearInterval(state.ticker)
				if (session._tag === "None") return
				if (session.value.recorder.state !== "inactive") session.value.recorder.stop()
				for (const track of session.value.stream.getTracks()) track.stop()
				void session.value.audio.close()
			}),
		)
		if (session._tag === "Some" && state.finish && session.value.recorder.state !== "inactive") session.value.recorder.stop()
	})))

const toMessage = (heard: Heard) => {
	switch (heard._tag) {
		case "Started":
			return VoiceInputMessage.StartedListening()
		case "Failed":
			return VoiceInputMessage.FailedListening({ reason: heard.reason })
		case "Spoke":
			return VoiceInputMessage.HeardAudio({ audio: heard.audio, seconds: heard.seconds })
		case "Recorded":
			return VoiceInputMessage.FinishedRecording({ audio: heard.audio, seconds: heard.seconds })
	}
}

const iconButton = {
	display: "inline-grid",
	placeItems: "center",
	flexShrink: 0,
	width: { default: 32, "@media (pointer: coarse)": density.control },
	height: { default: 32, "@media (pointer: coarse)": density.control },
	padding: 0,
	borderWidth: 0,
	borderRadius: corner.pill,
	fontFamily: "inherit",
	cursor: "pointer",
	transform: { default: "none", ":active": `scale(${motion.press})` },
	transitionProperty: "background-color, color, transform",
	transitionDuration: motion.fast,
	transitionTimingFunction: motion.ease,
	outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	outlineOffset: 2,
} as const

const styles = stylex.create({
	mic: {
		...iconButton,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		// a press-and-hold on a phone shouldn't select text or open the callout
		userSelect: "none",
		WebkitTouchCallout: "none",
		touchAction: "manipulation",
	},
	micOn: { backgroundColor: color.selected, color: color.fg },
	// covers the box it sits in: the composer becomes the recording
	panel: {
		position: "absolute",
		inset: 0,
		zIndex: 3,
		containerType: "inline-size",
		display: "flex",
		alignItems: "center",
		gap: space.md,
		paddingInline: space.md,
		borderRadius: "inherit",
		backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}`,
		animationName: { default: stylex.keyframes({ from: { opacity: 0, transform: "scale(0.98)" } }), "@media (prefers-reduced-motion: reduce)": stylex.keyframes({ from: { opacity: 0 } }) },
		animationDuration: motion.enter,
		animationTimingFunction: motion.easeOut,
		outline: "none",
	},
	cancel: { ...iconButton, backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: color.fg },
	send: { ...iconButton, backgroundColor: color.accent, color: color.accentFg, ":disabled": { opacity: 0.5, cursor: "not-allowed" } },
	meter: { display: "flex", alignItems: "center", gap: 2, flexShrink: 0, height: 28 },
	bar: {
		width: 3,
		height: 28,
		borderRadius: `calc(${corner.tag} - 4px)`,
		backgroundColor: color.fg,
		transform: "scaleY(0.08)",
		transformOrigin: "center",
		transitionProperty: "transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: "linear",
	},
	// the meter shortens on a narrow box so the transcript keeps room
	barWide: { display: { default: "block", "@container (max-width: 420px)": "none" } },
	clock: { flexShrink: 0, minWidth: "4ch", color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	heard: {
		flexGrow: 1,
		minWidth: 0,
		overflow: "hidden",
		whiteSpace: "nowrap",
		textOverflow: "ellipsis",
		// the newest words stay in view: the text runs right to left, and fades in from the start edge
		direction: "rtl",
		textAlign: "start",
		color: color.fg,
		fontSize: font.base,
		maskImage: "linear-gradient(to right, transparent, black 2.5rem)",
	},
	heardText: { direction: "ltr", unicodeBidi: "plaintext" },
	waiting: { color: color.faint },
	error: { flexGrow: 1, minWidth: 0, margin: 0, color: color.fg, fontSize: font.sm, lineHeight: 1.4 },
	dot: {
		width: 8,
		height: 8,
		flexShrink: 0,
		borderRadius: corner.pill,
		backgroundColor: color.danger,
		boxShadow: elevation.card,
		animationName: { default: stylex.keyframes({ "50%": { opacity: 0.35 } }), "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1.2s",
		animationIterationCount: "infinite",
	},
})

const Icon = <M>(h: Html.H<M>, d: string, size = 16) =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w160) }),
	)
const micPath = "M8 2a2 2 0 0 0-2 2v4a2 2 0 0 0 4 0V4a2 2 0 0 0-2-2Zm-4.5 6a4.5 4.5 0 0 0 9 0M8 12.5V14.5"

const listening = (phase: Phase) => phase === "starting" || phase === "listening" || phase === "finishing"

/** Starts a press: listening at once, and hold-to-talk if the press lasts. */
const start = (model: VoiceInputModel, mode: "pending" | "toggle") =>
	({ ...model, phase: "starting" as const, mode, press: model.press + 1 })

export const VoiceInput = /* @__PURE__ */ Html.component({
	name: "VoiceInput",
	props: Schema.Struct({
		/** what the app has heard so far, from `Spoke`; shown while listening */
		transcript: Schema.optional(Schema.String),
		/** the mic can't be used right now (a reply is streaming, no plan) */
		disabled: Schema.optional(Schema.Boolean),
	}),
	model: VoiceInputModel,
	message: VoiceInputMessage,
	events: VoiceInputEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, phase: "idle" as const, mode: "toggle" as const, swallowClick: false }),
}).make({
	init: () => ({ phase: "idle", mode: "toggle", press: 0, swallowClick: false }),
	update: {
		PressedMic: ($) => {
			if ($.props.disabled === true || $.model.phase !== "idle") return $.model
			const next = start($.model, "pending")
			return $.set({ ...next, swallowClick: true }).run(WaitForHold.make({ press: next.press }))
		},
		CompletedHoldWait: ($, { press }) =>
			press === $.model.press && $.model.mode === "pending" && listening($.model.phase) ? $.evolve({ mode: "hold" }) : $.model,
		ReleasedMic: ($) => {
			if (!listening($.model.phase)) return $.model
			// a short press keeps listening until Send; a held one sends as it ends
			if ($.model.mode === "pending") return $.model.phase === "listening" ? $.evolve({ mode: "toggle" }).run(HtmlCommand.focus(SendButton, silent)) : $.evolve({ mode: "toggle" })
			if ($.model.mode === "hold") {
				// let go before the mic started: nothing was said, so nothing records
				return $.model.phase === "starting"
					? $.evolve({ phase: "idle", swallowClick: true }).emit(VoiceInputEvents.RequestedCancel())
					: $.evolve({ phase: "finishing" })
			}
			return $.model
		},
		ClickedMic: ($) => {
			if ($.model.swallowClick) return $.evolve({ swallowClick: false })
			if ($.props.disabled === true || $.model.phase !== "idle") return $.model
			return $.set(start($.model, "toggle"))
		},
		StartedListening: ($) => {
			if ($.model.phase !== "starting") return $.model
			const started = $.evolve({ phase: "listening" }).emit(VoiceInputEvents.Started())
			// a tap keeps listening: Send takes focus, so Enter sends and Escape cancels
			return $.model.mode === "toggle" ? started.run(HtmlCommand.focus(SendButton, silent)) : started
		},
		FailedListening: ($, { reason }) => (listening($.model.phase) ? $.evolve({ phase: reason, swallowClick: false }) : $.model),
		HeardAudio: ($, { audio, seconds }) => ($.model.phase === "listening" ? $.emit(VoiceInputEvents.Spoke({ audio, seconds })) : $.model),
		ClickedSend: ($) => ($.model.phase === "listening" ? $.evolve({ phase: "finishing" }) : $.model),
		ClickedCancel: ($) =>
			listening($.model.phase)
				? $.evolve({ phase: "idle", swallowClick: false }).emit(VoiceInputEvents.RequestedCancel()).run(HtmlCommand.focus(MicButton, silent))
				: $.model,
		PressedPanelKey: ($, { key }) => {
			if (key === "Escape") {
				return listening($.model.phase)
					? $.evolve({ phase: "idle", swallowClick: false }).emit(VoiceInputEvents.RequestedCancel()).run(HtmlCommand.focus(MicButton, silent))
					: $.evolve({ phase: "idle" }).run(HtmlCommand.focus(MicButton, silent))
			}
			return key === "Enter" && $.model.phase === "listening" ? $.evolve({ phase: "finishing" }) : $.model
		},
		FinishedRecording: ($, { audio, seconds }) =>
			$.model.phase === "finishing"
				? $.evolve({ phase: "idle", swallowClick: false }).emit(VoiceInputEvents.Finished({ audio, seconds })).run(HtmlCommand.focus(MicButton, silent))
				: $.model,
		ClickedDismissError: ($) => $.evolve({ phase: "idle" }).run(HtmlCommand.focus(MicButton, silent)),
	},
	view: (h, model) => {
		const { phase } = model
		const on = listening(phase)
		const failed = phase === "denied" || phase === "unavailable"
		const transcript = (h.props.transcript ?? "").trim()
		const panelKeys = (key: string) => (key === "Escape" || key === "Enter" ? VoiceInputMessage.PressedPanelKey({ key }) : undefined)
		return h.div.children(
			h.button
				.ref(MicButton)
				.attrs({
					type: "button",
					"aria-label": t(h, "voiceInput.dictate"),
					title: t(h, "voiceInput.dictateHoldToTalk"),
					"aria-pressed": on ? "true" : "false",
					...sx(styles.mic, on && styles.micOn),
				})
				.disabled(h.props.disabled === true)
				.on("pointerdown", ({ button, pointerType }) => (button === 0 && pointerType !== "" ? VoiceInputMessage.PressedMic() : undefined), { capturePointer: true })
				.on("pointerup", () => VoiceInputMessage.ReleasedMic())
				.on("pointercancel", () => VoiceInputMessage.ReleasedMic())
				.on("click", VoiceInputMessage.ClickedMic())
				.children(Icon(h, micPath)),
			on && h.div.key("panel")
				.attrs({ role: "group", "aria-label": t(h, "voiceInput.dictation"), ...sx(styles.panel) })
				.onMount(Listen({ finish: phase === "finishing" }).pipe(Mount.map(toMessage)))
				.on("keydown", ({ key }) => panelKeys(key), { preventDefault: true })
				.children(
					h.button
						.attrs({ type: "button", "aria-label": t(h, "voiceInput.cancelDictation"), title: t(h, "voiceInput.cancelEsc"), ...sx(styles.cancel) })
						.on("click", VoiceInputMessage.ClickedCancel())
						.children(Icon(h, "M4.5 4.5l7 7m0-7-7 7", 14)),
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }),
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.meter) }).children(
						...Array.from({ length: BARS }, (_, i) => h.span.key(`b${i}`).attrs({ "data-bar": "", ...sx(styles.bar, i < BARS / 2 && styles.barWide) })),
					),
					h.span.attrs({ "data-clock": "", "aria-hidden": "true", ...sx(styles.clock) }).children("0:00"),
					h.span.attrs({ "aria-live": "polite", ...sx(styles.heard, transcript === "" && styles.waiting) }).children(
						h.span.attrs(sx(styles.heardText)).children(
							phase === "finishing" ? t(h, "voiceInput.finishing") : (transcript === "" ? (phase === "starting" ? t(h, "voiceInput.startingTheMicrophone") : t(h, "voiceInput.listening")) : transcript),
						),
					),
					h.button
						.ref(SendButton)
						.attrs({ type: "button", "aria-label": t(h, "voiceInput.sendDictation"), title: t(h, "voiceInput.sendEnter"), ...sx(styles.send) })
						.disabled(phase !== "listening")
						.on("click", VoiceInputMessage.ClickedSend())
						.children(Icon(h, "M8 13V3M3.5 7.5 8 3l4.5 4.5")),
				),
			failed && h.div.key("error")
				.attrs({ role: "alert", ...sx(styles.panel) })
				.on("keydown", ({ key }) => panelKeys(key), { preventDefault: true })
				.children(
					h.p.attrs(sx(styles.error)).children(phase === "denied" ? t(h, "voiceInput.theMicrophoneIsBlocked") : t(h, "voiceInput.noMicrophoneIsAvailable")),
					h.button
						.attrs({ type: "button", "aria-label": t(h, "voiceInput.close"), title: t(h, "voiceInput.close"), ...sx(styles.cancel) })
						.on("click", VoiceInputMessage.ClickedDismissError())
						.children(Icon(h, "M4.5 4.5l7 7m0-7-7 7", 14)),
				),
		)
	},
})
