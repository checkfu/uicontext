import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type ButtonOptions, buttonStyle } from "../../../Button.ts"
import { sx, type Style } from "../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { localeOf } from "../../../Locale.ts"
import { money, swatch } from "../domain/Shop.ts"

// Small pieces every shop screen shares: a price with its sale, a color swatch and the
// quantity stepper. Numbers use tabular figures so a total that changes doesn't jiggle its row.

const styles = stylex.create({
	plainLink: { textDecoration: "none" },
	hidden: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	price: { display: "inline-flex", alignItems: "baseline", flexWrap: "wrap", columnGap: space.sm, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	now: { color: color.fg, fontWeight: weight.medium },
	sale: { color: color.danger },
	was: { color: color.faint, textDecorationLine: "line-through", fontSize: "0.9em" },
	dot: {
		display: "inline-block", flexShrink: 0, inlineSize: 14, blockSize: 14, borderRadius: corner.pill,
		boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color.fg} 16%, transparent)`,
	},
	stepper: {
		display: "inline-flex", alignItems: "center", blockSize: `calc(${density.control} + 4px)`, borderWidth: stroke.control, borderStyle: "solid", borderColor: color.lineStrong,
		borderRadius: corner.control, backgroundColor: color.panel, overflow: "hidden", flexShrink: 0,
	},
	stepperSm: { blockSize: density.control },
	step: {
		display: "grid", placeItems: "center", inlineSize: { default: 34, "@media (pointer: coarse)": density.control }, blockSize: "100%", padding: 0, borderWidth: 0,
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: { default: color.fg, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "not-allowed" }, fontFamily: "inherit", fontSize: font.lg,
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active:not(:disabled)": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
	},
	count: {
		inlineSize: "2.75rem", blockSize: "100%", padding: 0, borderWidth: 0, textAlign: "center", backgroundColor: "transparent", color: color.fg,
		fontFamily: "inherit", fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" }, fontVariantNumeric: "tabular-nums", MozAppearance: "textfield",
		"::-webkit-inner-spin-button": { appearance: "none", margin: 0 }, "::-webkit-outer-spin-button": { appearance: "none", margin: 0 },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
	},
})

export const Price = <M>(h: Html.H<M>, options: { readonly price: number; readonly compareAt?: number | null; readonly from?: boolean; readonly style?: Style }) => {
	const sale = options.compareAt != null && options.compareAt > options.price
	return h.span.attrs(sx(styles.price, options.style)).children(
		h.span.attrs(sx(styles.now, sale && styles.sale)).children(
			sale && h.span.attrs(sx(styles.hidden)).children("Sale price "),
			`${options.from === true ? "From " : ""}${money(options.price, localeOf(h, undefined) ?? "en-US")}`,
		),
		sale && h.s.attrs(sx(styles.was)).children(h.span.attrs(sx(styles.hidden)).children("Was "), money(options.compareAt!, localeOf(h, undefined) ?? "en-US")),
	)
}

/** A link drawn as a button: "Shop all", "Check out". */
export const linkButton = (options: ButtonOptions = {}) => sx(...buttonStyle(options), styles.plainLink)

/** Read out, not shown: words the eye gets from the layout. */
export const srOnly = styles.hidden

/** A color's dot, sized for a card's row of colors. */
export const Dot = <M>(h: Html.H<M>, name: string | null, style?: Style) =>
	h.svg.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", ...sx(styles.dot, style) }).children(h.circle.attrs({ cx: "8", cy: "8", r: "8", fill: swatch(name) }))

export interface StepperOptions<M> {
	readonly label: string
	readonly value: number
	readonly min?: number
	readonly max: number
	readonly small?: boolean
	readonly onChange: (value: number) => M
}

/** − 2 +: the quantity of a line or an add. Typing a number commits on blur or Enter. */
export const QuantityStepper = <M>(h: Html.H<M>, options: StepperOptions<M>) => {
	const min = options.min ?? 1
	const clamp = (n: number) => Math.max(min, Math.min(options.max, Math.round(n)))
	return h.span.attrs({ role: "group", "aria-label": options.label, ...sx(styles.stepper, options.small && styles.stepperSm) }).children(
		h.button.attrs({ type: "button", "aria-label": `Decrease ${options.label.toLowerCase()}`, ...sx(styles.step) })
			.disabled(options.value <= min).on("click", options.onChange(options.value - 1)).children("−"),
		h.input.attrs({ type: "number", inputmode: "numeric", min: String(min), max: String(options.max), "aria-label": options.label, ...sx(styles.count) })
			.value(String(options.value))
			.on("change", ({ value }) => {
				const n = Number(value)
				return Number.isFinite(n) && value.trim() !== "" && clamp(n) !== options.value ? options.onChange(clamp(n)) : undefined
			}),
		h.button.attrs({ type: "button", "aria-label": `Increase ${options.label.toLowerCase()}`, ...sx(styles.step) })
			.disabled(options.value >= options.max).on("click", options.onChange(options.value + 1)).children("+"),
	)
}
