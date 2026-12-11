import type { Html } from "effect/ui/html"
import { NumberField } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, motion, space, stroke, weight, state } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { touch } from "./Touch.ts"
import { given, labels, localeOf, localeSource } from "./Locale.ts"
import { numberInputLabels } from "./locale/en/numberInput.ts"

const { t } = labels(numberInputLabels)

// NumberInput: a number field with − and + buttons, a range, and the reader's own number format:
// "€1.234,50", "12 kg", "45%". The kit's `NumberField` formats and parses for the locale, refuses
// letters, steps with the arrow keys (Shift for ten, Alt for a tenth) and the buttons (hold to
// repeat), and keeps the value within `min` and `max`. Drag the label left or right to scrub the value,
// as in a design tool's inspector.
//
//   NumberInput(h, { label: "Seats", value: model.seats, min: 1, max: 500,
//     onChange: (seats) => Msg.UpdatedSeats({ seats }) })
//   NumberInput(h, { label: "Price", value: 49.5, format: { style: "currency", currency: "EUR" }, locale: "de-DE", ... })

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, minInlineSize: 0 },
	label: { justifySelf: "start", fontSize: font.sm, fontWeight: weight.medium, color: color.fg, userSelect: "none" },
	// a label you can drag says so with its cursor
	scrub: { cursor: { default: "ew-resize", ":is([data-disabled], [data-readonly])": "default" }, touchAction: "none" },
	// its height and border are touch.fieldFrame's
	group: {
		display: "flex",
		alignItems: "stretch",
		inlineSize: "100%",
		minInlineSize: 0,
		borderColor: {
			default: color.controlLine,
			":has(:focus-visible)": color.focusRing,
			":is([data-invalid])": color.danger,
			":is([data-disabled], [data-readonly]):not(:focus-within)": color.lineStrong,
		},
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":is([data-disabled], [data-readonly])": color.raised },
		overflow: "hidden",
		transitionProperty: "border-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":has(:focus-visible)": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: 0,
	},
	input: {
		flexGrow: 1,
		minInlineSize: 0,
		inlineSize: "100%",
		paddingInline: space.md,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.fg, ":disabled": color.muted },
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		fontVariantNumeric: "tabular-nums",
		textAlign: "end",
		outline: "none",
	},
	start: { textAlign: "start" },
	suffix: { display: "flex", alignItems: "center", paddingInlineEnd: space.md, marginInlineStart: `calc(${space.sm} * -1)`, color: color.muted, fontSize: font.sm, whiteSpace: "nowrap", userSelect: "none" },
	button: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		inlineSize: { default: 32, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		borderInlineStartWidth: { default: 0, ":last-child": 1 },
		borderInlineEndWidth: { default: 0, ":first-child": 1 },
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: {
			default: "transparent",
			"@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover:not([data-disabled])": color.hover },
			":active:not([data-disabled])": color.selected,
		},
		color: { default: color.muted, ":is([data-disabled])": color.faint },
		WebkitTapHighlightColor: "transparent",
		cursor: { default: "pointer", ":is([data-disabled])": "not-allowed" },
		opacity: { default: 1, ":is([data-disabled])": state.disabled },
	},
	description: { margin: 0, fontSize: font.sm, color: color.muted },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	cursor: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", overflow: "visible", color: color.fg },
})

const Icon = <M>(h: Html.H<M>, d: string) =>
	h.svg
		.attrs({ width: "14", height: "14", viewBox: "0 0 14 14", fill: "none", "aria-hidden": "true" })
		.children(h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", ...sx(iconStroke.w160) }))

type Format = NonNullable<Parameters<typeof NumberField>[1]["props"]["format"]>

export interface NumberInputOptions<M> {
	/** Names the field among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** What the number is: "Seats", "Price". */
	readonly label: string
	/** The number, or `null` for an empty field. The caller keeps it. */
	readonly value: number | null
	readonly min?: number | undefined
	readonly max?: number | undefined
	/** What a key, a button press and a dragged pixel change it by; `1` by default. */
	readonly step?: number | undefined
	/** What Shift with an arrow changes it by; ten steps by default. */
	readonly largeStep?: number | undefined
	/**
	 * How it reads, as `Intl.NumberFormat` options: `{ style: "currency", currency: "EUR" }`,
	 * `{ style: "unit", unit: "kilogram" }`, `{ style: "percent" }`, `{ maximumFractionDigits: 2 }`.
	 */
	readonly format?: Format | undefined
	/** The reader's locale: "de-DE" reads "1.234,5". The browser's by default. */
	readonly locale?: string | undefined
	/** A word after the number that Intl has no unit for: "seats", "per month". */
	readonly suffix?: string | undefined
	/** Drag the label to change the value; true by default. */
	readonly scrub?: boolean | undefined
	/** The − and + buttons; true by default. */
	readonly buttons?: boolean | undefined
	readonly placeholder?: string | undefined
	readonly description?: string | undefined
	readonly error?: string | undefined
	readonly disabled?: boolean | undefined
	readonly readOnly?: boolean | undefined
	readonly required?: boolean | undefined
	readonly name?: string | undefined
	/** Each value asked for: while typing, per step and during a scrub. Store it as `value`. */
	readonly onChange: (value: number | null) => M
	/** The value once the person is done: on blur, after a key, on releasing a button or a scrub. Save here. */
	readonly onCommit?: ((value: number | null) => M) | undefined
	/** StyleX styles applied after the field's own. */
	readonly style?: Style | undefined
}

export const NumberInput = <M>(h: Html.H<M>, options: NumberInputOptions<M>) => {
	const id = h.id("number", options.key ?? "")
	const descriptionId = `${id}-description`
	const message = options.error ?? options.description
	const step = options.step ?? 1
	// a read-only value has nothing to step
	const buttons = options.buttons !== false && options.readOnly !== true
	return NumberField(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: {
			value: options.value,
			...(options.min === undefined ? {} : { min: options.min }),
			...(options.max === undefined ? {} : { max: options.max }),
			step,
			largeStep: options.largeStep ?? step * 10,
			...(options.format === undefined ? {} : { format: options.format }),
			...given("locale", localeOf(h, options.locale)),
			disabled: options.disabled === true,
			readOnly: options.readOnly === true,
			required: options.required === true,
			...(options.name === undefined ? {} : { name: options.name }),
		},
		onEmit: {
			Updated: ({ value }) => options.onChange(value),
			Committed: ({ value }) => (options.onCommit === undefined ? undefined : options.onCommit(value)),
		},
		view: (numberField) => {
			const label = h.label.attrs({ for: id, ...sx(styles.label, options.scrub !== false && styles.scrub) }).children(
				options.label,
				options.scrub === false ? null : numberField.scrubAreaCursor(h.span.attrs(sx(styles.cursor)))?.children(Icon(h, "M2 7h10M4.5 4.5L2 7l2.5 2.5M9.5 4.5L12 7l-2.5 2.5")),
			)
			return numberField.root(h.div).attrs(sx(styles.root, options.style)).children(
				options.scrub === false ? label : numberField.scrubArea({ element: label }),
				numberField.group(h.div).attrs({ "data-invalid": options.error === undefined ? undefined : "", ...sx(touch.fieldFrame, styles.group) }).children(
					buttons ? numberField.decrement({ element: h.button.attrs({ type: "button", "aria-label": t(h, "numberInput.decreaseLabel", { label: options.label }), ...sx(styles.button) }).children(Icon(h, "M3 7h8")) }) : null,
					numberField.input(h.input.attrs({
						id,
						placeholder: options.placeholder,
						"aria-invalid": options.error === undefined ? undefined : "true",
						"aria-describedby": message === undefined ? undefined : descriptionId,
						...sx(styles.input, !buttons && options.suffix === undefined && styles.start),
					})),
					options.suffix === undefined ? null : h.span.attrs({ "aria-hidden": "true", ...sx(styles.suffix) }).children(options.suffix),
					buttons ? numberField.increment({ element: h.button.attrs({ type: "button", "aria-label": t(h, "numberInput.increaseLabel", { label: options.label }), ...sx(styles.button) }).children(Icon(h, "M3 7h8M7 3v8")) }) : null,
				),
				message === undefined
					? null
					: h.p.attrs({ id: descriptionId, role: options.error === undefined ? undefined : "alert", ...sx(options.error === undefined ? styles.description : styles.error) }).children(message),
			)
		},
	})
}
