import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, font, motion, radius, space } from "./tokens.stylex.ts"

// A native select draws its own arrow; hide it and draw a small chevron with two gradient strokes in
// the muted ink, so it follows the theme and color scheme, with room on the right so the value never
// runs under it.
const chevron =
	`linear-gradient(45deg, transparent calc(50% - .75px), ${color.muted} calc(50% - .75px), ${color.muted} calc(50% + .75px), transparent calc(50% + .75px)),
	linear-gradient(-45deg, transparent calc(50% - .75px), ${color.muted} calc(50% - .75px), ${color.muted} calc(50% + .75px), transparent calc(50% + .75px))`

const styles = stylex.create({
	field: { display: "grid", gap: space.sm, minInlineSize: 0 },
	label: { fontWeight: 500, fontSize: font.sm, color: color.fg },
	description: { margin: 0, color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
	error: { margin: 0, color: color.danger, fontSize: font.sm, overflowWrap: "anywhere" },
	empty: { position: "absolute", margin: 0, width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" },
	control: {
		boxSizing: "border-box",
		inlineSize: "100%",
		minInlineSize: 0,
		minBlockSize: 36,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: {
			default: color.controlLine,
			":focus-visible": color.fg,
			':is([aria-invalid="true"])': color.danger,
		},
		borderRadius: radius.md,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		lineHeight: 1.5,
		paddingBlock: space.xs,
		paddingInline: space.lg,
		outline: { default: "none", ":focus": "2px solid transparent" },
		boxShadow: {
			default: "none",
			":focus-visible": `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)`,
			':is([aria-invalid="true"]):focus-visible': `0 0 0 3px color-mix(in srgb, ${color.danger} 14%, transparent)`,
		},
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		opacity: { default: 1, ":disabled": 0.6 },
		appearance: { default: null, ":is(select)": "none" },
		backgroundImage: { default: null, ":is(select)": chevron },
		backgroundRepeat: "no-repeat",
		backgroundPosition: "right 16px center, right 12px center",
		backgroundSize: "4px 4px",
		paddingInlineEnd: { default: null, ":is(select)": 32 },
		cursor: { default: null, ":is(select)": "pointer" },
		"::placeholder": { color: color.faint },
	},
	textarea: { minBlockSize: 80, resize: "vertical" },
})

interface ControlOptions {
	readonly invalid?: boolean
	readonly style?: Style
}

const controlAttrs = ({ invalid, style }: ControlOptions, variant?: Style) => ({
	...sx(styles.control, variant, style),
	"aria-invalid": invalid === true ? ("true" as const) : undefined,
})

export const Input = <M>(h: Pick<Html.H<M>, "input">, options: ControlOptions = {}) =>
	h.input.attrs(controlAttrs(options))

export const Select = <M>(h: Pick<Html.H<M>, "select">, options: ControlOptions = {}) =>
	h.select.attrs(controlAttrs(options))

export const Textarea = <M>(h: Pick<Html.H<M>, "textarea">, options: ControlOptions = {}) =>
	h.textarea.attrs(controlAttrs(options, styles.textarea))

interface FieldOptions {
	readonly id: string
	readonly label: string
	readonly description?: string
	readonly error?: string
	readonly style?: Style
}

type FieldControlAttrs = {
	readonly id: string
	readonly "aria-describedby": string | undefined
	readonly "aria-invalid": "true" | undefined
}

/** Pass the field's attributes to the native control to connect its label, hint and error. */
export const FormField = <M, C extends View.Input<M, unknown>>(
	h: Pick<Html.H<M>, "div" | "label" | "p">,
	{ id, label, description, error, style }: FieldOptions,
	control: (attrs: FieldControlAttrs) => C,
) => {
	const descriptionId = description ? `${id}-description` : undefined
	const errorId = error ? `${id}-error` : undefined
	const describedBy = [descriptionId, errorId].filter(Boolean).join(" ")
	return h.div.attrs(sx(styles.field, style)).children(
		h.label.attrs({ for: id, ...sx(styles.label) }).children(label),
		control({
			id,
			"aria-describedby": describedBy || undefined,
			"aria-invalid": errorId === undefined ? undefined : "true",
		}),
		descriptionId === undefined
			? null
			: h.p.attrs({ id: descriptionId, ...sx(styles.description) }).children(description),
		h.p.attrs({
			id: `${id}-error`,
			role: "status",
			...sx(errorId === undefined ? styles.empty : styles.error),
		}).children(error),
	)
}
