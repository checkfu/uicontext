import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight, family, state } from "./tokens.stylex.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { signaturePadLabels } from "./locale/en/signaturePad.ts"

const { t } = labels(signaturePadLabels)

// SignaturePad: sign with a finger, a pen or the mouse, as a contract, a delivery or a consent form
// asks. Or type your name instead, drawn in a hand: the keyboard and a screen reader have a way to
// sign too. Undo takes back the last stroke, Clear starts over. The app gets the signature as an
// SVG path (or the typed name) each time it changes.
//
//   SignaturePad(h, { key: "sign", props: { label: "Signature" }, onEmit: { Changed: (s) => Msg.Signed(s) } })
//
// Strokes are kept in a 600 by 200 box whatever size the pad is drawn at, so a signature drawn on a
// phone and shown on a desktop has the same shape.

const W = 600
const H = 200

export const Stroke = /* @__PURE__ */ Schema.Array(Schema.Tuple([Schema.Number, Schema.Number]))
export type Stroke = typeof Stroke.Type

/** An SVG path through every stroke, in the pad's 600 by 200 box: smooth curves through the midpoints. */
export const signaturePath = (strokes: ReadonlyArray<Stroke>): string =>
	strokes
		.map((s) => {
			const [first] = s
			if (first === undefined) return ""
			if (s.length === 1) return `M${first[0]} ${first[1]}l0.1 0`
			let d = `M${first[0]} ${first[1]}`
			for (let i = 1; i < s.length - 1; i++) {
				const [x, y] = s[i]!
				const [nx, ny] = s[i + 1]!
				d += `Q${x} ${y} ${Math.round(((x + nx) / 2) * 10) / 10} ${Math.round(((y + ny) / 2) * 10) / 10}`
			}
			const last = s.at(-1)!
			return `${d}L${last[0]} ${last[1]}`
		})
		.join("")

const PadEvent = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Began", { x: Schema.Number, y: Schema.Number }),
	Schema.TaggedStruct("Moved", { x: Schema.Number, y: Schema.Number }),
	Schema.TaggedStruct("Ended", {}),
])
type PadEvent = typeof PadEvent.Type

/** Follow a pointer pressed on the pad, in the pad's own 600 by 200 units. */
const TrackPen = /* @__PURE__ */ Mount.makeStream("SignaturePad.TrackPen", { args: {} }, (node: SVGSVGElement) =>
	Stream.callback<PadEvent>(Effect.fnUntraced(function* (queue) {
		yield* Effect.acquireRelease(
			Effect.sync(() => {
				let pointer: number | null = null
				const at = (event: PointerEvent) => {
					const box = node.getBoundingClientRect()
					const x = Math.round(((event.clientX - box.left) / Math.max(1, box.width)) * W * 10) / 10
					const y = Math.round(((event.clientY - box.top) / Math.max(1, box.height)) * H * 10) / 10
					return { x: Math.max(0, Math.min(W, x)), y: Math.max(0, Math.min(H, y)) }
				}
				const down = (event: PointerEvent) => {
					if (pointer !== null || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return
					pointer = event.pointerId
					try {
						node.setPointerCapture(event.pointerId)
					} catch {
						// a pointer the browser no longer tracks: the moves that arrive still draw
					}
					event.preventDefault()
					Queue.offerUnsafe(queue, { _tag: "Began", ...at(event) })
				}
				const move = (event: PointerEvent) => {
					if (event.pointerId !== pointer) return
					// a pen or a fast mouse sends several points per frame; keep them all for a smooth line
					const points = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [event]
					for (const p of points.length === 0 ? [event] : points) Queue.offerUnsafe(queue, { _tag: "Moved", ...at(p) })
				}
				const up = (event: PointerEvent) => {
					if (event.pointerId !== pointer) return
					pointer = null
					Queue.offerUnsafe(queue, { _tag: "Ended" })
				}
				node.addEventListener("pointerdown", down)
				node.addEventListener("pointermove", move)
				node.addEventListener("pointerup", up)
				node.addEventListener("pointercancel", up)
				return () => {
					node.removeEventListener("pointerdown", down)
					node.removeEventListener("pointermove", move)
					node.removeEventListener("pointerup", up)
					node.removeEventListener("pointercancel", up)
				}
			}),
			(stop) => Effect.sync(stop),
		)
	})),
)

export const SignaturePadProps = /* @__PURE__ */ Schema.Struct({
	/** names the pad's parts on the page; "signature" by default */
	id: Schema.optional(Schema.String),
	/** what's being signed for, above the pad: "Signature" */
	label: Schema.String,
	/** under the pad: "By signing you agree to the terms above." */
	hint: Schema.optional(Schema.String),
	/** the signer's name, shown on the line and offered when typing */
	name: Schema.optional(Schema.String),
	disabled: Schema.optional(Schema.Boolean),
	/** says the pad must be signed */
	invalid: Schema.optional(Schema.Boolean),
})
export type SignaturePadProps = typeof SignaturePadProps.Type

export const SignaturePadEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the signature now: drawn strokes as a path in a 600 by 200 box, or a typed name; both empty when cleared */
	Changed: { mode: Schema.Literals(["draw", "type"]), path: Schema.String, text: Schema.String },
})

const Message = /* @__PURE__ */ UiSchema.TaggedEnum({
	Pen: { event: PadEvent },
	ClickedUndo: {},
	ClickedClear: {},
	PickedMode: { mode: Schema.Literals(["draw", "type"]) },
	Typed: { text: Schema.String },
})

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, minInlineSize: 0, margin: 0, padding: 0, borderWidth: 0 },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	label: { padding: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	modes: { display: "inline-flex", padding: space.xxs, gap: space.xxs, borderRadius: corner.control, backgroundColor: color.raised },
	mode: {
		minBlockSize: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": 44 },
		minInlineSize: { default: 0, "@media (pointer: coarse)": 56 },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: "transparent",
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color, color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	modeOn: { backgroundColor: color.panel, color: color.fg, boxShadow: `0 0 0 ${stroke.hairline} ${color.line}` },
	pad: {
		position: "relative",
		aspectRatio: "3 / 1",
		borderWidth: stroke.control,
		borderStyle: "dashed",
		borderColor: color.controlLine,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		overflow: "hidden",
	},
	padInvalid: { borderColor: color.danger },
	padDisabled: { opacity: state.disabled },
	surface: { position: "absolute", inset: 0, inlineSize: "100%", blockSize: "100%", touchAction: "none", cursor: "crosshair", display: "block", direction: "ltr" },
	ink: { fill: "none", stroke: color.fg, strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" },
	line: { stroke: color.lineStrong, strokeWidth: 1 },
	sign: { fill: color.faint, fontSize: font.base, fontFamily: family.sans },
	nameUnder: { fill: color.muted, fontSize: font.sm, fontFamily: family.sans },
	typed: { fill: color.fg, fontSize: 64, fontFamily: "'Snell Roundhand', 'Segoe Script', 'Brush Script MT', cursive", fontStyle: "italic", unicodeBidi: "plaintext" },
	input: {
		boxSizing: "border-box",
		inlineSize: "100%",
		blockSize: density.control,
		paddingInline: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-visible": color.fg },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": "2px solid transparent" },
	},
	foot: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
	error: { color: color.danger },
	tools: { display: "flex", gap: space.xs },
	tool: {
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.fg, ":disabled": color.faint },
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: { default: "pointer", ":disabled": "default" },
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
})

export const SignaturePad = /* @__PURE__ */ Html.component({
	name: "SignaturePad",
	props: SignaturePadProps,
	model: Schema.Struct({ mode: Schema.Literals(["draw", "type"]), strokes: Schema.Array(Stroke), drawing: Schema.Boolean, text: Schema.String }),
	message: Message,
	events: SignaturePadEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ mode: "draw" as const, strokes: [], drawing: false, text: "" }),
	update: {
		Pen: ($, { event }) => {
			if ($.props.disabled === true || $.model.mode !== "draw") return $.model
			if (event._tag === "Began") return $.evolve({ drawing: true, strokes: (s) => [...s, [[event.x, event.y]]] })
			if (event._tag === "Moved") {
				if (!$.model.drawing) return $.model
				return $.evolve({ strokes: (s) => s.map((stroke, i) => (i === s.length - 1 ? [...stroke, [event.x, event.y] as const] : stroke)) })
			}
			if (!$.model.drawing) return $.model
			return $.evolve({ drawing: false }).emit(SignaturePadEvents.Changed({ mode: "draw", path: signaturePath($.model.strokes), text: "" }))
		},
		ClickedUndo: ($) => {
			const strokes = $.model.strokes.slice(0, -1)
			return $.evolve({ strokes }).emit(SignaturePadEvents.Changed({ mode: "draw", path: signaturePath(strokes), text: "" }))
		},
		ClickedClear: ($) => $.evolve({ strokes: [], text: "" }).emit(SignaturePadEvents.Changed({ mode: $.model.mode, path: "", text: "" })),
		PickedMode: ($, { mode }) => {
			if (mode === $.model.mode) return $.model
			const text = mode === "type" && $.model.text === "" ? ($.props.name ?? "") : $.model.text
			return $.evolve({ mode, text }).emit(SignaturePadEvents.Changed({ mode, path: mode === "draw" ? signaturePath($.model.strokes) : "", text: mode === "type" ? text : "" }))
		},
		Typed: ($, { text }) => $.evolve({ text }).emit(SignaturePadEvents.Changed({ mode: "type", path: "", text: text.trim() })),
	},
	view: (h, model) => {
		const props = h.props
		const disabled = props.disabled === true
		const empty = model.mode === "draw" ? model.strokes.length === 0 : model.text.trim() === ""
		const hint = props.invalid === true && empty ? "Sign here to continue." : props.hint
		const id = props.id ?? "signature"
		const modeButton = (mode: "draw" | "type", label: string) =>
			h.button.attrs({ type: "button", "aria-pressed": `${model.mode === mode}`, disabled: disabled ? "" : undefined, ...sx(styles.mode, model.mode === mode && styles.modeOn) }).on("click", Message.PickedMode({ mode })).children(label)
		return h.fieldset.attrs({ "aria-describedby": hint === undefined ? undefined : `${id}-hint`, ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.legend.attrs(sx(styles.label)).children(props.label),
				h.div.attrs({ role: "group", "aria-label": t(h, "signaturePad.howToSign"), ...sx(styles.modes) }).children(modeButton("draw", "Draw"), modeButton("type", "Type")),
			),
			model.mode === "type"
				? h.input.attrs({ type: "text", "aria-label": t(h, "signaturePad.typeYourFullName"), autocomplete: "name", placeholder: t(h, "signaturePad.yourFullName"), disabled: disabled ? "" : undefined, ...sx(styles.input) }).value(model.text).on("input", ({ value }) => Message.Typed({ text: value }))
				: null,
			h.div.attrs(sx(styles.pad, props.invalid === true && empty && styles.padInvalid, disabled && styles.padDisabled)).children(
				h.svg
					.attrs({
						viewBox: `0 0 ${W} ${H}`,
						preserveAspectRatio: "none",
						role: "img",
						"aria-label": empty ? t(h, "signaturePad.labelNotSigned", { label: props.label }) : (model.mode === "type" ? t(h, "signaturePad.labelTypedText", { label: props.label, text: model.text.trim() }) : t(h, "signaturePad.labelDrawnFormatcount", { label: props.label, formatCount: countLabel(h, model.strokes.length, "stroke") })),
						...sx(styles.surface),
					})
					.onMount(TrackPen({}).pipe(Mount.map((event) => Message.Pen({ event }))))
					.children(
						h.line.attrs({ x1: "40", x2: String(W - 40), y1: "150", y2: "150", "vector-effect": "non-scaling-stroke", ...sx(styles.line) }),
						h.svgText.attrs({ x: "40", y: "142", ...sx(styles.sign) }).children("×"),
						props.name === undefined ? null : h.svgText.attrs({ x: "40", y: "174", ...sx(styles.nameUnder) }).children(props.name),
						model.mode === "type"
							? h.svgText.attrs({ x: String(W / 2), y: "136", "text-anchor": "middle", ...(model.text.length > 16 ? { textLength: "520", lengthAdjust: "spacingAndGlyphs" } : {}), ...sx(styles.typed) }).children(model.text)
							: h.path.attrs({ d: signaturePath(model.strokes), "vector-effect": "non-scaling-stroke", ...sx(styles.ink) }),
						empty && model.mode === "draw" ? h.svgText.attrs({ x: String(W / 2), y: "100", "text-anchor": "middle", ...sx(styles.sign) }).children(t(h, "signaturePad.signHere")) : null,
					),
			),
			h.div.attrs(sx(styles.foot)).children(
				h.p.attrs({ id: `${id}-hint`, role: props.invalid === true && empty ? "alert" : undefined, ...sx(styles.hint, props.invalid === true && empty && styles.error) }).children(hint ?? ""),
				h.div.attrs(sx(styles.tools)).children(
					model.mode === "draw"
						? h.button.attrs({ type: "button", disabled: disabled || model.strokes.length === 0 ? "" : undefined, ...sx(styles.tool) }).on("click", Message.ClickedUndo()).children(t(h, "signaturePad.undo"))
						: null,
					h.button.attrs({ type: "button", disabled: disabled || empty ? "" : undefined, ...sx(styles.tool) }).on("click", Message.ClickedClear()).children(t(h, "signaturePad.clear")),
				),
			),
		)
	},
})
