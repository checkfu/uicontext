import { Component, Mount } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer } from "effect"
import { AiInputsLogic, AiInputsMessage, type AiInputsTrouble, type RecordVoiceNote, roomFor, type StopVoiceNote, type VoiceSource, voiceNotesLayer } from "./AiInputs.core.ts"
import { PickFailed, PickFiles } from "./FilePicker.core.ts"
import { buttonStyle } from "./Button.ts"
import { aiInputAccept, aiInputMaxBytes, AI_INPUTS_MAX, type AiInput, clockOf } from "./domain/AiInput.ts"
import { formatBytes } from "./domain/Upload.ts"
import { FileName } from "./FileList.ts"
import { iconPaths } from "./icons/paths.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeOf } from "./Locale.ts"
import { aiInputsLabels } from "./locale/en/aiInputs.ts"
import { liveRegion, sx, visuallyHidden } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { type Received, ReceiveFiles } from "./upload/Receive.ts"

export { AiInputsEvents, AiInputsProps, RecordVoiceNote, sampleVoiceNotes, StopVoiceNote, type VoiceSource, voiceNotesLayer } from "./AiInputs.core.ts"

const { t } = labels(aiInputsLabels)

// AI Inputs in a browser: Attach chooses pictures and PDFs, a drop or a paste anywhere on the page
// adds them too (a pasted screenshot is a picture), and the mic records a voice note. Each shows as a
// chip with its size, a picture with its thumbnail, until the page sends them. What it does is in
// ./AiInputs.core.ts, shared with the phone.
//
//   AiInputs(h, { key: "inputs", props: { inputs: model.inputs },
//     onEmit: { Added: ({ inputs }) => Msg.Attached({ inputs }), Removed: ({ id }) => Msg.Detached({ id }) } })

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, minWidth: 0 },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	// the file input sits inside the button-styled label, so the label takes its focus ring
	picker: { outline: { default: null, ":has(:focus-visible)": `2px solid ${color.accent}` }, outlineOffset: 2, cursor: "pointer" },
	off: { opacity: 0.5, cursor: "not-allowed" },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
	recording: { display: "inline-flex", alignItems: "center", gap: space.xs, fontSize: font.sm, color: color.fg, fontVariantNumeric: "tabular-nums" },
	clock: { color: color.muted, minInlineSize: "4ch" },
	dot: {
		inlineSize: 8, blockSize: 8, borderRadius: "50%", backgroundColor: color.danger,
		animationName: stylex.keyframes({ "0%": { opacity: 1 }, "50%": { opacity: 0.35 }, "100%": { opacity: 1 } }),
		animationDuration: { default: "1.6s", "@media (prefers-reduced-motion: reduce)": "0s" },
		animationIterationCount: "infinite",
		animationTimingFunction: motion.easeInOut,
	},
	list: { margin: 0, padding: 0, listStyle: "none", display: "flex", flexWrap: "wrap", gap: space.xs, minWidth: 0 },
	chip: {
		display: "flex", alignItems: "center", gap: space.xs, minWidth: 0, maxInlineSize: "100%", blockSize: `calc(${density.control} + 4px)`, paddingInlineStart: space.xxs, paddingInlineEnd: space.xxs,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control, backgroundColor: color.panel,
	},
	thumb: { flexShrink: 0, inlineSize: 28, blockSize: 28, borderRadius: `calc(${corner.control} - 2px)`, objectFit: "cover", backgroundColor: color.raised },
	glyph: { flexShrink: 0, display: "grid", placeItems: "center", inlineSize: 28, blockSize: 28, borderRadius: `calc(${corner.control} - 2px)`, backgroundColor: color.raised, color: color.muted },
	ext: { fontSize: 9, fontWeight: weight.semibold, letterSpacing: "0.03em" },
	name: { minWidth: 0, maxInlineSize: 180, fontSize: font.sm, color: color.fg },
	meta: { flexShrink: 0, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	remove: {
		flexShrink: 0, display: "grid", placeItems: "center", inlineSize: `calc(${density.control} - 8px)`, blockSize: `calc(${density.control} - 8px)`, padding: 0, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":active": color.hover },
		color: color.muted, cursor: "pointer", transitionProperty: "background-color", transitionDuration: motion.fast,
	},
	over: { outline: `2px dashed ${color.accent}`, outlineOffset: 4, borderRadius: corner.card },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
})

const glyph = <M>(h: Html.H<M>, path: string, size = 15) =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w150) })
		.children(h.path.attr("d", path))

/** What the trouble says, in words. */
export const troubleText = (h: Parameters<typeof t>[0], trouble: AiInputsTrouble) => {
	const names = trouble.names.join(", ")
	switch (trouble.why) {
		case "type": return t(h, "aiInputs.refusedType", { names })
		case "empty": return t(h, "aiInputs.refusedEmpty", { names })
		case "size": return t(h, "aiInputs.refusedSize", { names, image: formatBytes(aiInputMaxBytes.image), other: formatBytes(aiInputMaxBytes.document) })
		case "count": return t(h, "aiInputs.refusedCount", { max: AI_INPUTS_MAX })
		case "denied": return t(h, "aiInputs.denied")
		case "unavailable": return t(h, "aiInputs.unavailable")
		case "silent": return t(h, "aiInputs.silent")
		case "pick": return t(h, "aiInputs.pickFailed")
	}
}

/** What a chip says after the name: a voice note's length, else its size. */
export const chipMeta = (input: AiInput, locale?: string) => (input.kind === "audio" && input.seconds !== undefined ? clockOf(input.seconds) : formatBytes(input.size, locale))

let made = 0
const fileOf = (file: File) => ({ id: `in-${Date.now().toString(36)}-${++made}`, name: file.name || "Pasted image.png", type: file.type, size: file.size, uri: URL.createObjectURL(file) })
const received = (r: Received) => (r._tag === "Over" ? AiInputsMessage.MovedDrag({ over: r.where !== "none" }) : AiInputsMessage.Received({ files: r.files.map(fileOf) }))

const AiInputsNoDeps = /* @__PURE__ */ Html.component(AiInputsLogic).make({
	view: (h, model) => {
		const props = h.props
		const disabled = props.disabled === true
		const audio = props.audio !== false
		const full = !roomFor(props)
		const locale = localeOf(h, undefined)
		const offPicker = disabled || full
		return h.div.attrs({ "data-over": model.over ? "" : undefined, ...sx(styles.root, model.over && styles.over) })
			.onMount(ReceiveFiles({ page: true, disabled }).pipe(Mount.map(received)))
			.children(
				h.div.attrs(sx(styles.bar)).children(
					h.label.attrs({ title: full ? t(h, "aiInputs.refusedCount", { max: AI_INPUTS_MAX }) : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "outline" }), styles.picker, offPicker && styles.off) }).children(
						h.input.key("input")
							.attrs({ type: "file", multiple: "", accept: aiInputAccept(audio).join(","), ...sx(visuallyHidden) })
							.disabled(offPicker)
							.value("")
							.on("change", ({ files }) => AiInputsMessage.Received({ files: files.map(fileOf) })),
						glyph(h, iconPaths.attach),
						t(h, "aiInputs.attach"),
					),
					audio && model.recording === "idle" &&
						h.button.attrs({ type: "button", disabled: disabled ? "" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
							.on("click", AiInputsMessage.PressedRecord()).children(glyph(h, iconPaths.mic), t(h, "aiInputs.record")),
					audio && model.recording !== "idle" && [
						h.span.attrs(sx(styles.recording)).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }),
							t(h, model.recording === "stopping" ? "aiInputs.saving" : "aiInputs.recording"),
							model.recording === "recording" && h.span.attrs({ role: "timer", ...sx(styles.clock) }).children(clockOf(model.heard)),
						),
						h.button.attrs({ type: "button", "aria-busy": model.recording === "stopping" ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", tone: "danger", emphasis: "soft" })) })
							.on("click", AiInputsMessage.PressedStop()).children(t(h, "aiInputs.stop")),
					],
					props.inputs.length === 0 && model.recording === "idle" && h.p.attrs(sx(styles.hint)).children(t(h, "aiInputs.hint")),
				),
				props.inputs.length > 0 && h.ul.attrs({ "aria-label": t(h, "aiInputs.list"), ...sx(styles.list) }).children(...props.inputs.map((input) =>
					h.li.key(input.id).attrs(sx(styles.chip)).children(
						input.kind === "image"
							? h.img.attrs({ src: input.uri, alt: "", ...sx(styles.thumb) })
							: h.span.attrs({ "aria-hidden": "true", ...sx(styles.glyph) }).children(input.kind === "audio" ? glyph(h, iconPaths.mic, 14) : h.span.attrs(sx(styles.ext)).children(t(h, "aiInputs.pdf"))),
						FileName(h, input.name, styles.name),
						h.span.attrs(sx(styles.meta)).children(chipMeta(input, locale)),
						h.button.attrs({ type: "button", "aria-label": t(h, "aiInputs.remove", { name: input.name }), disabled: disabled ? "" : undefined, ...sx(styles.remove) })
							.on("click", AiInputsMessage.PressedRemove({ id: input.id })).children(glyph(h, iconPaths.close, 13)),
					))),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.problem) }).children(model.trouble === null ? null : troubleText(h, model.trouble)),
			)
	},
})

/** The browser's own microphone, through MediaRecorder. */
export const browserVoiceSource = (): VoiceSource => {
	let live: { readonly recorder: MediaRecorder; readonly stream: MediaStream; readonly chunks: Array<Blob> } | null = null
	return {
		start: async () => {
			if (typeof MediaRecorder === "undefined" || navigator.mediaDevices?.getUserMedia === undefined) throw new Error("no microphone")
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch((e: unknown) => (e instanceof DOMException && e.name === "NotAllowedError" ? null : Promise.reject(e)))
			if (stream === null) return "denied"
			const type = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m))
			const recorder = type === undefined ? new MediaRecorder(stream) : new MediaRecorder(stream, { mimeType: type })
			const chunks: Array<Blob> = []
			recorder.addEventListener("dataavailable", (e) => chunks.push(e.data))
			recorder.start()
			live = { recorder, stream, chunks }
		},
		stop: () => new Promise((resolve) => {
			const now = live
			live = null
			if (now === null) return resolve(null)
			now.recorder.addEventListener("stop", () => {
				now.stream.getTracks().forEach((track) => track.stop())
				const type = (now.recorder.mimeType || "audio/webm").split(";")[0]!
				const blob = new Blob(now.chunks, { type })
				const ext = type.includes("ogg") ? "ogg" : type.includes("mp4") ? "m4a" : "webm"
				resolve(blob.size === 0 ? null : { uri: URL.createObjectURL(blob), type, size: blob.size, name: `Voice note ${new Date().toTimeString().slice(0, 5).replace(":", ".")}.${ext}` })
			}, { once: true })
			now.recorder.stop()
		}),
	}
}

// a browser chooses files with its own input, never a phone's picker
const noPicker = PickFiles.toLayer(() => Effect.fail(new PickFailed({ reason: "unavailable" })))

/** Pictures, PDFs and voice notes for the AI, recorded with the browser's microphone. */
export const AiInputs = AiInputsNoDeps.pipe(Component.provide(Layer.mergeAll(noPicker, voiceNotesLayer(browserVoiceSource()))))

/** The same over another recorder, such as `sampleVoiceNotes()` in tests and the docs. */
export const aiInputsWith = (voice: Layer.Layer<RecordVoiceNote | StopVoiceNote>) => AiInputsNoDeps.pipe(Component.provide(Layer.mergeAll(noPicker, voice)))
