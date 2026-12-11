import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { localeSource } from "../locale/key.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { numberInputLabels } from "../locale/en/numberInput.ts"
import { Icon, PathIcon } from "./Icon.ts"
import { themed, themeOf, themeSource, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

const { t } = labels(numberInputLabels)

// NumberInput on a phone: a number field between − and + buttons, with a range and a format. The
// field keeps what's being typed ("1," on the way to "1,5") until it's left, then shows the number
// in its format; the buttons step and hold to the range. The caller keeps the value.
//
//   NumberInput(h, { label: "Seats", value: model.seats, min: 1, max: 50,
//     onChange: (seats) => Msg.ChangedSeats({ seats }) })

/** How the number reads, as `Intl.NumberFormat` options; the same fields the browser's field takes. */
export interface Format {
	readonly localeMatcher?: "lookup" | "best fit" | undefined
	readonly numberingSystem?: string | undefined
	readonly style?: "decimal" | "percent" | "currency" | "unit" | undefined
	readonly currency?: string | undefined
	readonly currencyDisplay?: "code" | "symbol" | "narrowSymbol" | "name" | undefined
	readonly currencySign?: "standard" | "accounting" | undefined
	readonly unit?: string | undefined
	readonly unitDisplay?: "short" | "long" | "narrow" | undefined
	readonly notation?: "standard" | "scientific" | "engineering" | "compact" | undefined
	readonly compactDisplay?: "short" | "long" | undefined
	readonly signDisplay?: "auto" | "never" | "always" | "exceptZero" | "negative" | undefined
	readonly useGrouping?: boolean | "always" | "auto" | "min2" | "true" | "false" | undefined
	readonly minimumIntegerDigits?: number | undefined
	readonly minimumFractionDigits?: number | undefined
	readonly maximumFractionDigits?: number | undefined
	readonly minimumSignificantDigits?: number | undefined
	readonly maximumSignificantDigits?: number | undefined
	readonly roundingPriority?: "auto" | "morePrecision" | "lessPrecision" | undefined
	readonly roundingIncrement?: number | undefined
	readonly roundingMode?: "ceil" | "floor" | "expand" | "trunc" | "halfCeil" | "halfFloor" | "halfExpand" | "halfTrunc" | "halfEven" | undefined
	readonly trailingZeroDisplay?: "auto" | "stripIfInteger" | undefined
}

export interface NumberInputOptions<M> {
	/** Names the field among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** What the number is: "Seats", "Price". */
	readonly label: string
	/** The number, or `null` for an empty field. The caller keeps it. */
	readonly value: number | null
	readonly min?: number | undefined
	readonly max?: number | undefined
	/** What a button press changes it by; `1` by default. */
	readonly step?: number | undefined
	/** What a long press on a button changes it by; ten steps by default. */
	readonly largeStep?: number | undefined
	/**
	 * How it reads, as `Intl.NumberFormat` options: `{ style: "currency", currency: "EUR" }`,
	 * `{ style: "unit", unit: "kilogram" }`, `{ style: "percent" }`, `{ maximumFractionDigits: 2 }`.
	 */
	readonly format?: Format | undefined
	/** The reader's locale: "de-DE" reads "1.234,5". The app's by default. */
	readonly locale?: string | undefined
	/** A word after the number that Intl has no unit for: "seats", "per month". */
	readonly suffix?: string | undefined
	/** The − and + buttons; true by default. */
	readonly buttons?: boolean | undefined
	readonly placeholder?: string | undefined
	readonly description?: string | undefined
	readonly error?: string | undefined
	readonly disabled?: boolean | undefined
	readonly readOnly?: boolean | undefined
	readonly required?: boolean | undefined
	/** Each value asked for: while typing and per step. Store it as `value`. */
	readonly onChange: (value: number | null) => M
	/** The value once the person is done: on leaving the field, or after a step. Save here. */
	readonly onCommit?: ((value: number | null) => M) | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

// ---- Numbers in a locale --------------------------------------------------------------------------

const formats = new Map<string, Intl.NumberFormat>()
const formatter = (locale: string | undefined, format: Format | undefined) => {
	const key = JSON.stringify([locale, format])
	let found = formats.get(key)
	if (found === undefined) formats.set(key, (found = new Intl.NumberFormat(locale, format as unknown as Intl.NumberFormatOptions)))
	return found
}

/** The number in its format, as the field shows it when it isn't being typed in. */
export const formatted = (value: number | null, locale?: string, format?: Format) => (value === null ? "" : formatter(locale, format).format(value))

/** What someone typed as a number in the locale: "1.234,5" in de-DE is 1234.5; a percent is a fraction. */
export const parsed = (text: string, locale?: string, format?: Format): number | null => {
	const parts = formatter(locale, { useGrouping: true }).formatToParts(-12345.6)
	const decimal = parts.find((p) => p.type === "decimal")?.value ?? "."
	const group = parts.find((p) => p.type === "group")?.value ?? ","
	const cleaned = text
		.replaceAll(group === " " || group === " " ? /[\s  ]/gu : group, "")
		.replace(decimal, ".")
		.replace(/[−‒–]/gu, "-")
		.replace(/[^\d.-]/gu, "")
	if (cleaned === "" || cleaned === "-" || cleaned === ".") return null
	const n = Number(cleaned)
	if (!Number.isFinite(n)) return null
	return format?.style === "percent" ? n / 100 : n
}

const clamp = (n: number, min: number | undefined, max: number | undefined) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n))

/** `value` moved by `by` and held to the range, without float dust: 0.1 + 0.2 is 0.3. */
export const stepped = (value: number | null, by: number, min?: number, max?: number) => {
	const from = value ?? (by > 0 ? (min ?? 0) - by : (max ?? 0) - by)
	const digits = Math.max(decimals(from), decimals(by))
	return clamp(Number((from + by).toFixed(digits)), min, max)
}
const decimals = (n: number) => (Number.isInteger(n) ? 0 : (String(n).split(".")[1]?.length ?? 0))

// ---- The field ------------------------------------------------------------------------------------

const FieldProps = Schema.Struct({
	label: Schema.String,
	value: Schema.NullOr(Schema.Number),
	min: Schema.optional(Schema.Number),
	max: Schema.optional(Schema.Number),
	step: Schema.Number,
	largeStep: Schema.Number,
	format: Schema.optional(Schema.Unknown),
	locale: Schema.optional(Schema.String),
	suffix: Schema.optional(Schema.String),
	buttons: Schema.Boolean,
	placeholder: Schema.optional(Schema.String),
	description: Schema.optional(Schema.String),
	error: Schema.optional(Schema.String),
	disabled: Schema.Boolean,
	readOnly: Schema.Boolean,
	required: Schema.Boolean,
	testID: Schema.optional(Schema.String),
})

const FieldMessage = UiSchema.TaggedEnum({
	Typed: { text: Schema.String },
	Left: {},
	Stepped: { by: Schema.Number },
})

const FieldEvents = UiSchema.TaggedEnum({
	Changed: { value: Schema.NullOr(Schema.Number) },
	Committed: { value: Schema.NullOr(Schema.Number) },
})

const styles = themed((t) => ({
	field: { gap: t.space.xs },
	label: { ...t.type.control, color: t.color.fg },
	mark: { color: t.color.danger },
	row: {
		flexDirection: "row",
		alignItems: "center",
		minHeight: t.density.control,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		backgroundColor: t.color.panel,
		overflow: "hidden",
	},
	invalid: { borderColor: t.color.danger },
	input: { ...t.type.body, fontSize: t.font.lg, lineHeight: undefined, color: t.color.fg, flex: 1, minWidth: 0, minHeight: t.density.control, paddingHorizontal: t.space.lg, textAlign: "center", fontVariant: ["tabular-nums"] },
	suffix: { ...t.type.body, color: t.color.muted, paddingEnd: t.space.md },
	step: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center" },
	stepStart: { borderEndWidth: t.stroke.hairline, borderColor: t.color.line },
	stepEnd: { borderStartWidth: t.stroke.hairline, borderColor: t.color.line },
	pressed: { backgroundColor: t.color.hover },
	off: { opacity: 0.4 },
	disabled: { opacity: t.state.disabled },
	description: { ...t.type.meta, fontWeight: t.weight.regular, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

const MINUS = "M5 12h14"

/** The field itself: it keeps the text being typed, and tells the wrapper the numbers it asks for. */
export const NumberField = Native.component({
	name: "NumberField",
	props: FieldProps,
	model: Schema.Struct({ text: Schema.NullOr(Schema.String) }),
	message: FieldMessage,
	events: FieldEvents,
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: () => ({ text: null }),
	update: {
		Typed: ($, { text }) => {
			const p = $.props
			return $.set({ text }).emit(FieldEvents.Changed({ value: parsed(text, p.locale ?? localeRead($)?.locale, p.format as Format | undefined) }))
		},
		Left: ($) => {
			const p = $.props
			if ($.model.text === null) return $.model
			const value = p.value === null ? null : clamp(p.value, p.min, p.max)
			const out = $.set({ text: null })
			return value === p.value ? out.emit(FieldEvents.Committed({ value })) : out.emit(FieldEvents.Changed({ value })).emit(FieldEvents.Committed({ value }))
		},
		Stepped: ($, { by }) => {
			const p = $.props
			const value = stepped(p.value, by, p.min, p.max)
			return $.set({ text: null }).emit(FieldEvents.Changed({ value })).emit(FieldEvents.Committed({ value }))
		},
	},
	view: (h, model) => {
		const p = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = p.locale ?? localeRead(h)?.locale
		const format = p.format as Format | undefined
		const invalid = p.error !== undefined && p.error !== ""
		const locked = p.disabled || p.readOnly
		const shown = model.text ?? formatted(p.value, locale, format)
		const hint = [p.description, invalid ? p.error : undefined].filter((line) => line !== undefined && line !== "").join(". ")
		const step = (by: number, large: number, name: string, d: string | undefined, end: boolean) => {
			const off = locked || (by < 0 ? p.min !== undefined && p.value !== null && p.value <= p.min : p.max !== undefined && p.value !== null && p.value >= p.max)
			// a disabled Pressable would replace the state with its own, so an inert button just has no press
			return Pressable(h, off ? {} : { onPress: FieldMessage.Stepped({ by }), onLongPress: FieldMessage.Stepped({ by: large }), props: { ...pressFeedback(s.pressed) } })
				.style({ ...s.step, ...(end ? s.stepEnd : s.stepStart), ...(off ? s.off : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", t(h, by < 0 ? "numberInput.decreaseLabel" : "numberInput.increaseLabel", { label: name }))
				.prop("accessibilityState", off ? { disabled: true } : {})
				.children(d === undefined ? Icon(h, "plus", 18) : PathIcon(h, d, 18))
		}
		return h.view.style({ ...s.field, ...(p.disabled ? s.disabled : {}) }).children(
			h.text.style(s.label).prop("importantForAccessibility", "no").children(p.label, p.required && h.text.style(s.mark).children(" *")),
			h.view.style({ ...s.row, ...(invalid ? s.invalid : {}) }).children(
				p.buttons && step(-p.step, -p.largeStep, p.label, MINUS, false),
				h.input
					.style(s.input)
					.value(shown)
					.placeholder(p.placeholder)
					.prop("placeholderTextColor", theme.color.faint)
					.prop("selectionColor", theme.color.accent)
					.prop("editable", !locked)
					.prop("keyboardType", format?.maximumFractionDigits === 0 && (p.min ?? 0) >= 0 ? "numeric" : "decimal-pad")
					.prop("accessibilityLabel", p.required ? `${p.label}, required` : p.label)
					.prop("accessibilityHint", hint === "" ? undefined : hint)
					.prop("accessibilityValue", { ...(p.min === undefined ? {} : { min: p.min }), ...(p.max === undefined ? {} : { max: p.max }), ...(p.value === null ? {} : { now: p.value }), text: shown })
					.prop("accessibilityState", a11yState({ disabled: p.disabled }))
					.prop("testID", p.testID)
					.on("input", ({ value }) => FieldMessage.Typed({ text: value }))
					.on("blur", FieldMessage.Left())
					.on("submit", FieldMessage.Left()),
				p.suffix !== undefined && h.text.style(s.suffix).prop("importantForAccessibility", "no").children(p.suffix),
				p.buttons && step(p.step, p.largeStep, p.label, undefined, true),
			),
			p.description !== undefined && h.text.style(s.description).prop("importantForAccessibility", "no").children(p.description),
			invalid && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(p.error),
		)
	},
})

export const NumberInput = <M>(h: Native.H<M>, options: NumberInputOptions<M>) => {
	const step = options.step ?? 1
	return NumberField(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: {
			label: options.label,
			value: options.value,
			...(options.min === undefined ? {} : { min: options.min }),
			...(options.max === undefined ? {} : { max: options.max }),
			step,
			largeStep: options.largeStep ?? step * 10,
			...(options.format === undefined ? {} : { format: options.format }),
			...(options.locale === undefined ? {} : { locale: options.locale }),
			...(options.suffix === undefined ? {} : { suffix: options.suffix }),
			buttons: options.buttons !== false && options.readOnly !== true,
			...(options.placeholder === undefined ? {} : { placeholder: options.placeholder }),
			...(options.description === undefined ? {} : { description: options.description }),
			...(options.error === undefined ? {} : { error: options.error }),
			disabled: options.disabled === true,
			readOnly: options.readOnly === true,
			required: options.required === true,
			...(options.testID === undefined ? {} : { testID: options.testID }),
		},
		onEmit: {
			Changed: ({ value }) => options.onChange(value),
			Committed: ({ value }) => (options.onCommit === undefined ? undefined : options.onCommit(value)),
		},
	})
}
