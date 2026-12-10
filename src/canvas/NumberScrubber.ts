import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight, state } from "../tokens.stylex.ts"
import { dragMount } from "./Drag.ts"
import { labels, localeSource } from "../Locale.ts"
import { numberScrubberLabels } from "../locale/en/numberScrubber.ts"

const { t } = labels(numberScrubberLabels)

// NumberScrubber: the inspector's number field. Drag its label left or right to change the value
// (Shift is ten times faster, Alt a tenth), or type: the arrow keys step by 1 and Shift+arrow by 10,
// and the field takes maths, either whole (`120/3`) or applied to the current value (`+8`, `-4`,
// `*2`, `/2`). Enter or leaving the field commits; Escape puts the value back. With several layers
// selected and different values, the value is null and the field reads Mixed: a scrub, an arrow or
// a relative entry shifts each layer by the same amount, and a plain number sets them all.
//
// The caller owns the value. A scrub reports each step with `live: true` and the release with
// `live: false`, so an app can draw every step and keep one undo step for the whole drag.

/**
 * The number a field's text asks for: plain maths (`120/3`, `(16+8)*2`), or an operator first to
 * apply it to `current` (`+8`, `*2`). A trailing unit (`px`, `%`, `°`) is ignored. Null when it isn't
 * a number.
 */
export const evaluateNumber = (input: string, current: number | null): number | null => {
	const text = input.trim().replace(/(px|%|°|deg)$/iu, "").trim()
	if (text === "") return null
	const relative = /^[+*/]/u.test(text)
	const source = relative ? `${current ?? 0}${text}` : text
	if (!/^[\d\s.+\-*/()]+$/u.test(source)) return null
	let at = 0
	const peek = () => source[at]
	const skip = () => { while (source[at] === " ") at++ }
	const number = (): number | null => {
		skip()
		if (peek() === "(") {
			at++
			const v = sum()
			skip()
			if (peek() !== ")") return null
			at++
			return v
		}
		if (peek() === "-") { at++; const v = number(); return v === null ? null : -v }
		const m = /^\d*\.?\d+|^\d+\.?/u.exec(source.slice(at))
		if (m === null) return null
		at += m[0].length
		return Number(m[0])
	}
	const product = (): number | null => {
		let v = number()
		for (;;) {
			skip()
			const op = peek()
			if (v === null || (op !== "*" && op !== "/")) return v
			at++
			const r = number()
			if (r === null) return null
			v = op === "*" ? v * r : r === 0 ? null : v / r
		}
	}
	const sum = (): number | null => {
		let v = product()
		for (;;) {
			skip()
			const op = peek()
			if (v === null || (op !== "+" && op !== "-")) return v
			at++
			const r = product()
			if (r === null) return null
			v = op === "+" ? v + r : v - r
		}
	}
	const value = sum()
	skip()
	return value === null || at !== source.length || !Number.isFinite(value) ? null : value
}

/** Whether the text asks for a change relative to each value: `+8`, `-4` after Mixed, `*2`. */
const relativeOf = (input: string) => /^\s*[+*/]/u.test(input)

export const NumberScrubberProps = /* @__PURE__ */ Schema.Struct({
	/** the short label people drag: "W", "X", "°" */
	label: Schema.String,
	/** the field's accessible name: "Width" */
	name: Schema.String,
	/** null when the selected layers differ: the field reads Mixed */
	value: Schema.NullOr(Schema.Number),
	min: Schema.optional(Schema.Number),
	max: Schema.optional(Schema.Number),
	/** how much one pixel of scrubbing and one arrow press change it; 1 by default */
	step: Schema.optional(Schema.Number),
	/** shown after the number: "%", "°" */
	unit: Schema.optional(Schema.String),
	/** decimals shown; 2 by default */
	precision: Schema.optional(Schema.Number),
	disabled: Schema.optional(Schema.Boolean),
})
export type NumberScrubberProps = typeof NumberScrubberProps.Type

const NumberScrubberModel = /* @__PURE__ */ Schema.Struct({
	/** what's typed, while the field has focus and the text differs from the value */
	draft: Schema.NullOr(Schema.String),
	/** the value when the scrub started, and the shift sent so far for a mixed value */
	scrub: Schema.NullOr(Schema.Struct({ from: Schema.Number, sent: Schema.Number })),
})
type NumberScrubberModel = typeof NumberScrubberModel.Type

const NumberScrubberMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedInput: { text: Schema.String },
	BlurredInput: {},
	PressedInputKey: { key: Schema.String, shift: Schema.Boolean, alt: Schema.Boolean },
	DraggedLabel: { phase: Schema.Literals(["start", "move", "end"]), dx: Schema.Number, shift: Schema.Boolean, alt: Schema.Boolean },
})
type NumberScrubberMessage = typeof NumberScrubberMessage.Type

export const NumberScrubberEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** set the value; `live` while scrubbing, false when it's final */
	RequestedChange: { value: Schema.Number, live: Schema.Boolean },
	/** shift each selected value by `by` (a mixed value, scrubbed or stepped); `live` as above */
	RequestedShift: { by: Schema.Number, live: Schema.Boolean },
})

const Scrub = dragMount("NumberScrubber.Scrub", (p) => NumberScrubberMessage.DraggedLabel({ phase: p.phase, dx: p.dx, shift: p.shift, alt: p.alt }), { lock: true })

const clampTo = (props: NumberScrubberProps, n: number) => {
	const p = 10 ** (props.precision ?? 2)
	const rounded = Math.round(n * p) / p
	return Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, rounded))
}

export const formatNumber = (n: number, precision = 2) =>
	new Intl.NumberFormat("en-US", { maximumFractionDigits: precision, useGrouping: false }).format(n)

const styles = stylex.create({
	root: {
		display: "grid",
		gridTemplateColumns: "24px minmax(0, 1fr)",
		alignItems: "center",
		height: { default: 28, "@media (pointer: coarse)": density.control },
		minWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: color.raised, ":focus-within": color.panel },
		boxShadow: { default: `inset 0 0 0 1px transparent`, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `inset 0 0 0 ${stroke.hairline} ${color.line}` }, ":focus-within": `inset 0 0 0 ${stroke.hairline} ${color.focusRing}` },
		transitionProperty: "box-shadow, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	disabled: { opacity: state.disabled },
	label: {
		display: "grid",
		placeItems: "center",
		height: "100%",
		color: color.faint,
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "ew-resize",
		touchAction: "none",
		userSelect: "none",
	},
	scrubbing: { color: color.fg },
	labelOff: { cursor: "default" },
	input: {
		width: "100%",
		minWidth: 0,
		height: "100%",
		padding: 0,
		paddingInlineEnd: space.sm,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.xs, "@media (pointer: coarse)": "1rem" },
		fontVariantNumeric: "tabular-nums",
		outline: "none",
		"::placeholder": { color: color.faint },
	},
})

export const NumberScrubber = /* @__PURE__ */ Html.component({
	name: "NumberScrubber",
	props: NumberScrubberProps,
	model: NumberScrubberModel,
	message: NumberScrubberMessage,
	events: NumberScrubberEvents,
	reads: { locale: localeSource },
	restore: () => ({ draft: null, scrub: null }),
}).make({
	init: () => ({ draft: null, scrub: null }),
	update: ($, message: NumberScrubberMessage) => {
		const p = $.props
		const m = $.model
		if (p.disabled === true) return m
		const step = p.step ?? 1
		const set = (value: number, live: boolean) => NumberScrubberEvents.RequestedChange({ value: clampTo(p, value), live })
		const shift = (by: number, live: boolean) => NumberScrubberEvents.RequestedShift({ by, live })
		switch (message._tag) {
			case "UpdatedInput":
				return $.evolve({ draft: message.text })
			case "BlurredInput": {
				if (m.draft === null) return m
				const text = m.draft
				const next = $.evolve({ draft: null })
				if (p.value === null && relativeOf(text) && /^\s*[+]/u.test(text)) {
					const by = evaluateNumber(text.replace(/^\s*\+/u, ""), null)
					return by === null ? next : next.emit(shift(by, false))
				}
				const value = evaluateNumber(text, p.value)
				if (value === null || value === p.value) return next
				return next.emit(set(value, false))
			}
			case "PressedInputKey": {
				if (message.key === "Escape") return $.evolve({ draft: null })
				if (message.key === "Enter") {
					if (m.draft === null) return m
					const text = m.draft
					const next = $.evolve({ draft: null })
					if (p.value === null && /^\s*\+/u.test(text)) {
						const by = evaluateNumber(text.replace(/^\s*\+/u, ""), null)
						return by === null ? next : next.emit(shift(by, false))
					}
					const value = evaluateNumber(text, p.value)
					return value === null || value === p.value ? next : next.emit(set(value, false))
				}
				if (message.key === "ArrowUp" || message.key === "ArrowDown") {
					const by = (message.key === "ArrowUp" ? 1 : -1) * step * (message.shift ? 10 : message.alt ? 0.1 : 1)
					const base = m.draft === null ? p.value : evaluateNumber(m.draft, p.value)
					if (base === null) return $.evolve({ draft: null }).emit(shift(by, false))
					return $.evolve({ draft: null }).emit(set(base + by, false))
				}
				return m
			}
			case "DraggedLabel": {
				const factor = message.shift ? 10 : message.alt ? 0.1 : 1
				if (message.phase === "start") return $.evolve({ scrub: { from: p.value ?? 0, sent: 0 }, draft: null })
				if (m.scrub === null) return m
				const total = Math.round(message.dx * step * factor * 100) / 100
				const live = message.phase === "move"
				if (p.value === null) {
					const by = total - m.scrub.sent
					const next = $.evolve({ scrub: live ? { ...m.scrub, sent: total } : null })
					return by === 0 && live ? next : next.emit(shift(by, live))
				}
				const value = clampTo(p, m.scrub.from + total)
				const next = $.evolve({ scrub: live ? m.scrub : null })
				return value === p.value && live ? next : next.emit(set(value, live))
			}
		}
	},
	view: (h, model) => {
		const p = h.props
		const disabled = p.disabled === true
		const shown = p.value === null ? "" : `${formatNumber(p.value, p.precision ?? 2)}${p.unit ?? ""}`
		return h.div.attrs(sx(styles.root, disabled && styles.disabled)).children(
			h.span.attrs({ "aria-hidden": "true", title: disabled ? undefined : t(h, "numberScrubber.dragToChangeName", { name: p.name.toLowerCase() }), ...sx(styles.label, model.scrub !== null && styles.scrubbing, disabled && styles.labelOff) })
				.onMount(Scrub())
				.children(p.label),
			h.input.attrs({
				type: "text",
				inputmode: "decimal",
				autocomplete: "off",
				spellcheck: "false",
				"aria-label": p.name,
				placeholder: p.value === null ? t(h, "numberScrubber.mixed") : undefined,
				...sx(styles.input) }).disabled(disabled).value(model.draft ?? shown)
				.on("input", ({ value }) => NumberScrubberMessage.UpdatedInput({ text: value }))
				.on("blur", () => NumberScrubberMessage.BlurredInput())
				.on("keydown", ({ key, shift, alt }) =>
					key === "ArrowUp" || key === "ArrowDown" || key === "Enter" || key === "Escape" ? NumberScrubberMessage.PressedInputKey({ key, shift, alt }) : undefined,
				{ preventDefault: true }),
		)
	},
})
