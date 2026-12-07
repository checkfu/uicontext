import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Input } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke } from "./tokens.stylex.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { phoneInputLabels } from "./locale/en/phoneInput.ts"

const { t } = labels(phoneInputLabels)

// PhoneInput: a phone number with its country: a flag and calling code to pick from, and the number
// beside it. Type it the way it's written at home ("07700 900123") or with its code ("+44 7700
// 900123"): a code typed or pasted picks the country, a leading 0 is dropped, and on leaving the
// field the number is spaced the way that country writes it. The app gets it as one string the
// world dials, "+447700900123", and whether it has the digits that country's numbers have.
//
//   FormField(h, { id: "phone", label: "Mobile", error }, (field) =>
//     PhoneInput(h, { props: { field, value: model.phone, country: "US" },
//       onEmit: { RequestedChange: ({ value, valid }) => Msg.ChangedPhone({ value, valid }) } }))
//
// The countries are a list most apps need, each with its calling code, how its numbers are spaced
// and how many digits they have; pass `countries` (codes from `phoneCountries`) to offer fewer or
// put some first. Names come from the browser in the reader's language.

export interface PhoneCountry {
	/** ISO 3166 code: "GB". */
	readonly code: string
	/** The calling code, digits only: "44". */
	readonly dial: string
	/** How a number is spaced, # for each digit: "#### ######". */
	readonly pattern: string
	/** How many digits a number has, after the calling code: [10] or [10, 11]. */
	readonly lengths: ReadonlyArray<number>
	/** A leading digit dialled at home and dropped abroad: "0" in most of Europe. */
	readonly trunk?: string
}

const c = (code: string, dial: string, pattern: string, lengths: ReadonlyArray<number>, trunk?: string): PhoneCountry => ({ code, dial, pattern, lengths, ...(trunk === undefined ? {} : { trunk }) })

/** The countries offered by default, by code. */
export const phoneCountries: ReadonlyArray<PhoneCountry> = [
	c("US", "1", "(###) ###-####", [10], "1"),
	c("CA", "1", "(###) ###-####", [10], "1"),
	c("GB", "44", "#### ######", [10], "0"),
	c("IE", "353", "## ### ####", [9], "0"),
	c("FR", "33", "# ## ## ## ##", [9], "0"),
	c("DE", "49", "#### #######", [10, 11], "0"),
	c("ES", "34", "### ### ###", [9]),
	c("IT", "39", "### ### ####", [9, 10]),
	c("PT", "351", "### ### ###", [9]),
	c("NL", "31", "# ########", [9], "0"),
	c("BE", "32", "### ## ## ##", [9], "0"),
	c("CH", "41", "## ### ## ##", [9], "0"),
	c("AT", "43", "### #######", [10, 11, 12], "0"),
	c("SE", "46", "##-### ## ##", [9], "0"),
	c("NO", "47", "### ## ###", [8]),
	c("DK", "45", "## ## ## ##", [8]),
	c("FI", "358", "## ### ####", [9, 10], "0"),
	c("PL", "48", "### ### ###", [9]),
	c("TR", "90", "### ### ## ##", [10], "0"),
	c("IL", "972", "##-###-####", [9], "0"),
	c("AE", "971", "## ### ####", [9], "0"),
	c("SA", "966", "## ### ####", [9], "0"),
	c("EG", "20", "### ### ####", [10], "0"),
	c("LB", "961", "## ### ###", [7, 8], "0"),
	c("NG", "234", "### ### ####", [10], "0"),
	c("KE", "254", "### ######", [9], "0"),
	c("ZA", "27", "## ### ####", [9], "0"),
	c("IN", "91", "##### #####", [10], "0"),
	c("SG", "65", "#### ####", [8]),
	c("PH", "63", "### ### ####", [10], "0"),
	c("CN", "86", "### #### ####", [11], "0"),
	c("JP", "81", "##-####-####", [10], "0"),
	c("KR", "82", "##-####-####", [9, 10], "0"),
	c("AU", "61", "### ### ###", [9], "0"),
	c("NZ", "64", "## ### ####", [8, 9, 10], "0"),
	c("MX", "52", "## #### ####", [10]),
	c("BR", "55", "(##) #####-####", [10, 11], "0"),
	c("AR", "54", "## ####-####", [10], "0"),
]

const byCode = new Map(phoneCountries.map((country) => [country.code, country]))

/** A country's flag, from its code's letters. */
export const flagOf = (code: string): string =>
	String.fromCodePoint(...[...code.toUpperCase()].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65))

/** The country a number written with its calling code belongs to: the longest code that fits, `preferred` first when codes are shared. */
export const countryFromDial = (digits: string, countries: ReadonlyArray<PhoneCountry>, preferred?: string): PhoneCountry | undefined => {
	const fits = countries.filter((country) => digits.startsWith(country.dial))
	if (fits.length === 0) return undefined
	const longest = Math.max(...fits.map((country) => country.dial.length))
	const best = fits.filter((country) => country.dial.length === longest)
	return best.find((country) => country.code === preferred) ?? best[0]
}

/** The number's own digits, without the calling code or a home prefix. */
export const nationalDigits = (text: string, country: PhoneCountry): string => {
	let digits = text.replace(/\D/g, "")
	if (country.trunk !== undefined && digits.startsWith(country.trunk) && digits.length > Math.max(...country.lengths)) digits = digits.slice(country.trunk.length)
	else if (country.trunk === "0" && digits.startsWith("0")) digits = digits.slice(1)
	return digits
}

/** The digits spaced the country's way; digits past the pattern follow after a space. */
export const formatPhone = (digits: string, country: PhoneCountry): string => {
	if (digits === "") return ""
	// a shorter number (Germany's 10 digits against its 11-digit pattern) drops the pattern's last slots
	const slots = [...country.pattern].filter((ch) => ch === "#").length
	let pattern = country.pattern
	for (let extra = slots - digits.length; extra > 0 && digits.length >= Math.min(...country.lengths); extra--) pattern = pattern.replace(/#(?=[^#]*$)/, "")
	let out = ""
	let at = 0
	for (const ch of pattern) {
		if (at >= digits.length) break
		if (ch === "#") out += digits[at++]
		else out += ch
	}
	return at < digits.length ? `${out} ${digits.slice(at)}` : out
}

/** "+447700900123", or "" when there are no digits. */
export const toE164 = (digits: string, country: PhoneCountry): string => (digits === "" ? "" : `+${country.dial}${digits}`)

/** Whether the number has as many digits as that country's numbers do. */
export const isValidPhone = (digits: string, country: PhoneCountry): boolean => country.lengths.includes(digits.length)

export interface ParsedPhone {
	readonly country: PhoneCountry
	readonly digits: string
}

/** What was typed, read against the chosen country: a leading + or 00 switches to the country it names. */
export const parsePhone = (text: string, current: PhoneCountry, countries: ReadonlyArray<PhoneCountry>): ParsedPhone => {
	const trimmed = text.trim()
	const international = trimmed.startsWith("+") ? trimmed.slice(1) : trimmed.startsWith("00") ? trimmed.slice(2) : null
	if (international !== null) {
		const all = international.replace(/\D/g, "")
		const found = countryFromDial(all, countries, current.code)
		if (found !== undefined) return { country: found, digits: all.slice(found.dial.length) }
	}
	return { country: current, digits: nationalDigits(trimmed, current) }
}

const FieldAttrs = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	"aria-describedby": Schema.UndefinedOr(Schema.String),
	"aria-invalid": Schema.UndefinedOr(Schema.Literal("true")),
	"aria-labelledby": Schema.optional(Schema.UndefinedOr(Schema.String)),
	"aria-required": Schema.optional(Schema.UndefinedOr(Schema.Literal("true"))),
})

export const PhoneInputProps = /* @__PURE__ */ Schema.Struct({
	/** The attributes a Form Field hands its control: id, description and error wiring. */
	field: Schema.optional(FieldAttrs),
	/** The field's name when there's no Form Field: "Mobile number". */
	label: Schema.optional(Schema.String),
	/** The number, as "+447700900123"; empty when left out. The app keeps it and hears each change. */
	value: Schema.optional(Schema.String),
	/** The country picked when the value doesn't say; "US" by default. */
	country: Schema.optional(Schema.String),
	/** The countries offered, by code, in order; all of `phoneCountries` by default. */
	countries: Schema.optional(Schema.Array(Schema.String)),
	/** The language country names are written in; the browser's by default. */
	locale: Schema.optional(Schema.String),
	disabled: Schema.optional(Schema.Boolean),
})
export type PhoneInputProps = typeof PhoneInputProps.Type

export const PhoneInputEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The number changed: as "+447700900123" ("" when empty), its country, and whether it has the right digits. */
	RequestedChange: { value: Schema.String, country: Schema.String, valid: Schema.Boolean },
})

const PhoneInputMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedText: { text: Schema.String },
	PickedCountry: { code: Schema.String },
	LeftField: {},
})

const offered = (props: PhoneInputProps): ReadonlyArray<PhoneCountry> => {
	const list = (props.countries ?? []).map((code) => byCode.get(code)).filter((country) => country !== undefined)
	return list.length > 0 ? list : phoneCountries
}

const countryOf = (props: PhoneInputProps, code: string | undefined): PhoneCountry => {
	const list = offered(props)
	return list.find((country) => country.code === code) ?? list.find((country) => country.code === props.country) ?? list[0]!
}

/** What the field shows: the text as typed while it reads as the app's number, else the number spaced. */
const shownOf = (props: PhoneInputProps, model: { readonly code: string | null; readonly text: string | null }): { readonly country: PhoneCountry; readonly text: string } => {
	const start = countryOf(props, model.code ?? props.country)
	const value = props.value ?? ""
	if (model.text !== null) {
		const typed = parsePhone(model.text, start, offered(props))
		if (toE164(typed.digits, typed.country) === value) return { country: typed.country, text: model.text }
	}
	if (value === "") return { country: start, text: "" }
	const parsed = parsePhone(value, start, offered(props))
	return { country: parsed.country, text: formatPhone(parsed.digits, parsed.country) }
}

const names = new Map<string, Intl.DisplayNames>()
const countryName = (code: string, locale: string | undefined): string => {
	const key = locale ?? ""
	let display = names.get(key)
	if (display === undefined) {
		display = new Intl.DisplayNames(locale === undefined ? undefined : [locale], { type: "region" })
		names.set(key, display)
	}
	return display.of(code) ?? code
}

const styles = stylex.create({
	root: { display: "flex", minInlineSize: 0, inlineSize: "100%" },
	picker: {
		position: "relative",
		flexShrink: 0,
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		boxSizing: "border-box",
		minBlockSize: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": `max(${density.control}, 44px)` },
		paddingInlineStart: space.md,
		paddingInlineEnd: space.sm,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-within": color.fg },
		borderStartStartRadius: corner.control,
		borderEndStartRadius: corner.control,
		backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		fontVariantNumeric: "tabular-nums",
		boxShadow: { default: "none", ":focus-within": `0 0 0 3px ${tint.focusRingStrong}` },
		zIndex: { default: null, ":focus-within": 1 },
		transitionProperty: "border-color, box-shadow, background-color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-within": "2px solid transparent" },
	},
	pickerInvalid: { borderColor: color.danger },
	pickerDisabled: { cursor: "not-allowed" },
	flag: { fontSize: "1.15em", lineHeight: 1 },
	// the native list sits over the flag and code: a tap opens the phone's own picker
	select: {
		position: "absolute",
		// over the border too, so the whole box takes the tap
		insetBlock: `calc(-1 * ${stroke.control})`,
		insetInline: `calc(-1 * ${stroke.control})`,
		opacity: 0,
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		fontSize: "1rem",
		appearance: "none",
	},
	caret: { color: color.muted, flexShrink: 0 },
	input: {
		flexGrow: 1,
		marginInlineStart: -1,
		borderStartStartRadius: 0,
		borderEndStartRadius: 0,
		fontVariantNumeric: "tabular-nums",
		// a number reads left to right in any language
		direction: "ltr",
	},
})

/** A phone number with its country's flag and calling code, handed over as "+447700900123". */
export const PhoneInput = /* @__PURE__ */ Html.component({
	name: "PhoneInput",
	props: PhoneInputProps,
	// the number is the app's: drawn from `value`, changed only by asking. The model keeps the
	// country picked while the number is empty, and the text as typed while it still reads as the value
	model: Schema.Struct({ code: Schema.NullOr(Schema.String), text: Schema.NullOr(Schema.String) }),
	message: PhoneInputMessage,
	events: PhoneInputEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ code: null, text: null }),
	update: {
		UpdatedText: ($, { text }) => {
			const current = shownOf($.props, $.model).country
			const parsed = parsePhone(text, current, offered($.props))
			// a calling code typed in moves to its country, and the field keeps only the number
			const switched = parsed.country.code !== current.code || (text.trim().startsWith("+") && parsed.digits !== text.replace(/\D/g, ""))
			return $.evolve({ code: parsed.country.code, text: switched ? formatPhone(parsed.digits, parsed.country) : text })
				.emit(PhoneInputEvents.RequestedChange({ value: toE164(parsed.digits, parsed.country), country: parsed.country.code, valid: isValidPhone(parsed.digits, parsed.country) }))
		},
		PickedCountry: ($, { code }) => {
			const country = countryOf($.props, code)
			const digits = nationalDigits(shownOf($.props, $.model).text, country)
			return $.evolve({ code: country.code, text: null })
				.emit(PhoneInputEvents.RequestedChange({ value: toE164(digits, country), country: country.code, valid: isValidPhone(digits, country) }))
		},
		// leaving the field spaces the number the way its country writes it
		LeftField: ($) => ($.model.text === null ? $.model : $.evolve({ text: null })),
	},
	view: (h, model) => {
		const props = h.props
		const list = offered(props)
		const { country, text } = shownOf(props, model)
		const field = props.field
		const invalid = field?.["aria-invalid"] === "true"
		const name = countryName(country.code, localeOf(h, props.locale))
		const example = formatPhone("1234567890123".slice(0, Math.max(...country.lengths)), country)
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.picker, invalid && styles.pickerInvalid, props.disabled && styles.pickerDisabled)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.flag) }).children(flagOf(country.code)),
				h.span.attrs({ "aria-hidden": "true", dir: "ltr" }).children(`+${country.dial}`),
				h.svg.attrs({ viewBox: "0 0 12 12", width: "12", height: "12", fill: "none", "aria-hidden": "true", ...sx(styles.caret) }).children(
					h.path.attrs({ d: "M3 4.5 6 7.5l3-3", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" }),
				),
				h.select
					.attrs({
						"aria-label": t(h, "phoneInput.countryCallingCodeName", { name, dial: country.dial }),
						disabled: props.disabled === true ? "" : undefined,
						...sx(styles.select),
					})
					.value(country.code)
					.on("change", ({ value }) => PhoneInputMessage.PickedCountry({ code: value }))
					.children(list.map((option) => h.option.key(option.code).attrs({ value: option.code }).children(`${flagOf(option.code)} ${countryName(option.code, localeOf(h, props.locale))} +${option.dial}`))),
			),
			Input(h, { invalid, style: styles.input })
				.attrs({
					type: "tel",
					inputmode: "tel",
					autocomplete: "tel-national",
					placeholder: example,
					id: field?.id,
					"aria-describedby": field?.["aria-describedby"],
					"aria-labelledby": field?.["aria-labelledby"],
					"aria-required": field?.["aria-required"],
					"aria-label": field === undefined ? props.label : undefined,
					disabled: props.disabled === true ? "" : undefined,
				})
				.value(text)
				.on("input", ({ value }) => PhoneInputMessage.UpdatedText({ text: value }))
				.on("blur", PhoneInputMessage.LeftField()),
		)
	},
})
