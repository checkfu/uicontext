import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"

// SwatchPicker: pick one color from a few: a label's color, a calendar's, a sticky note's, a
// product's finish. Each swatch is a real radio button, so Tab reaches the set once, the arrow keys
// move and choose, in either reading direction, and it posts with a form. A swatch says its name to a
// screen reader and on hover, and the chosen one wears a ring and a check. `none` adds a first swatch
// for no color.
//
//   SwatchPicker(h, { name: "label-color", label: "Color", value: model.color, onChange: (c) => Msg.Picked({ color: c }),
//     swatches: [{ value: "#2563eb", name: "Blue" }, { value: "#16a34a", name: "Green" }] })

const sizes = stylex.create({
	sm: { inlineSize: 20, blockSize: 20 },
	md: { inlineSize: 28, blockSize: 28 },
	lg: { inlineSize: density.control, blockSize: density.control },
})

const gaps = stylex.create({ sm: { gap: space.sm }, md: { gap: space.sm }, lg: { gap: space.md } })

// a swatch's own color, the ink of its check, and its ring when chosen
const paint = stylex.create({
	fill: (fill: string, ink: string) => ({ backgroundColor: fill, color: ink }),
	ring: (ring: string) => ({ boxShadow: ring }),
})

const inks = { light: "#fff", dark: "#111", scheme: "light-dark(#fff, #111)" } as const
const ringOf = (fill: string) => `0 0 0 2px ${color.panel}, 0 0 0 4px ${fill}`

const styles = stylex.create({
	group: { margin: 0, padding: 0, borderWidth: 0, minInlineSize: 0 },
	legend: { padding: 0, marginBlockEnd: space.sm, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	legendHidden: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	row: { display: "flex", flexWrap: "wrap" },
	swatch: {
		position: "relative",
		display: "inline-grid",
		placeItems: "center",
		borderRadius: corner.pill,
		boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color.fg} 14%, transparent)`,
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, box-shadow",
		transitionDuration: motion.fast,
		// coarse pointers: a finger gets 44px whatever the swatch's size
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	square: { borderRadius: corner.control },
	chosen: { boxShadow: `0 0 0 2px ${color.panel}, 0 0 0 4px ${color.fg}` },
	focus: {
		outline: {
			default: "none",
			":has(input:focus-visible)": `2px solid ${color.focusRing}`,
		},
		outlineOffset: 5,
	},
	input: { position: "absolute", inset: 0, margin: 0, opacity: 0, cursor: "pointer" },
	check: { pointerEvents: "none" },
	none: {
		backgroundColor: color.panel,
		backgroundImage: `linear-gradient(to top right, transparent calc(50% - 1px), ${color.danger} calc(50% - 1px), ${color.danger} calc(50% + 1px), transparent calc(50% + 1px))`,
	},
})

export interface Swatch {
	/** The color, as CSS writes it; also what the form posts. */
	readonly value: string
	/** Its name, said to a screen reader and shown on hover: "Ocean blue". */
	readonly name: string
	/**
	 * The check's color on this swatch: "light" on a dark color, "dark" on a pale one, "scheme" for a
	 * theme color that's dark on a light page and pale on a dark one. Guessed from a hex value otherwise.
	 */
	readonly ink?: "light" | "dark" | "scheme"
}

export interface SwatchPickerOptions<M> {
	/** The radios' shared name, unique on the page. */
	readonly name: string
	/** What's being colored: "Label color". */
	readonly label: string
	/** Hides the label, for a picker whose purpose shows around it. Screen readers still hear it. */
	readonly hideLabel?: boolean
	/** The colors, in order. */
	readonly swatches: ReadonlyArray<Swatch>
	/** The chosen color, or null for none. */
	readonly value: string | null
	/** Called with the color chosen, or null for none. */
	readonly onChange: (value: string | null) => M
	/** Adds a first swatch for no color, named this: "No color". */
	readonly none?: string
	/** 20, 28 or 36px; `md` by default. */
	readonly size?: "sm" | "md" | "lg"
	/** `round` by default. */
	readonly shape?: "round" | "square"
	readonly style?: Style
}

/** Whether a check on this color should be light: true for a dark hex color. */
export const isDark = (value: string): boolean => {
	const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())?.[1]
	if (hex === undefined) return true
	const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex
	const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
	return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! < 0.4
}

const checkMark = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.check) }).children(
		h.path.attrs({ d: "M3.5 8.5l3 3 6-7", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" }),
	)

/** A row of color swatches as radio buttons: one choice, arrow keys between. */
export const SwatchPicker = <M>(h: Html.H<M>, options: SwatchPickerOptions<M>): View.Content<M> => {
	const size = options.size ?? "md"
	const one = (value: string | null, name: string, ink: "light" | "dark" | "scheme") => {
		const chosen = options.value === value
		const id = `${options.name}-${value === null ? "none" : value.replace(/[^a-z0-9]/gi, "")}`
		return h.label
			.key(id)
			.attrs({
				title: name,
				...sx(
					styles.swatch, sizes[size], options.shape === "square" && styles.square, value === null && styles.none, chosen && styles.chosen, styles.focus,
					value !== null && paint.fill(value, inks[ink]), value !== null && chosen && paint.ring(ringOf(value)),
				),
			})
			.children(
				h.input
					.attrs({ type: "radio", name: options.name, value: value ?? "", "aria-label": name, ...sx(styles.input) })
					.checked(chosen)
					.on("change", options.onChange(value)),
				chosen && value !== null ? checkMark(h) : null,
			)
	}
	return h.fieldset.attrs(sx(styles.group, options.style)).children(
		h.legend.attrs(sx(styles.legend, options.hideLabel && styles.legendHidden)).children(options.label),
		h.div.attrs(sx(styles.row, gaps[size])).children(
			options.none === undefined ? null : one(null, options.none, "dark"),
			...options.swatches.map((s) => one(s.value, s.name, s.ink ?? (isDark(s.value) ? "light" : "dark"))),
		),
	)
}
