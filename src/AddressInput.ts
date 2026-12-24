import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Autocomplete } from "./Autocomplete.ts"
import { Input, Select } from "./FormControls.ts"
import { flagOf } from "./PhoneInput.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, leading, space, stroke, weight } from "./tokens.stylex.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { addressInputLabels } from "./locale/en/addressInput.ts"

const { t } = labels(addressInputLabels)

// AddressInput: a postal address that fits the country it's in: checkout, shipping, billing, a
// company's registered office. Pick the country and the fields change to match: ZIP code and state
// in the United States, postcode and no state in the United Kingdom, province and postal code in
// Canada, prefecture first in Japan. States and provinces are a list; postcodes are checked
// against the country's pattern when the field is left, with an example of what fits. Type in the
// first line and the app can look addresses up (`suggestions`, from `RequestedSuggestions`); picking
// one fills every field. Underneath, the address as it will be printed on a label.
//
//   AddressInput(h, { props: { label: "Shipping address", value: model.address, suggestions: model.found },
//     onEmit: { RequestedChange: ({ value, complete }) => Msg.ChangedAddress({ value, complete }),
//       RequestedSuggestions: ({ query, country }) => Msg.LookUp({ query, country }) } })
//
// `addressFormats`, `postalProblem` and `formatAddress` work alone, on a server too.

export const Address = /* @__PURE__ */ Schema.Struct({
	/** "US", "GB": ISO 3166 codes. */
	country: Schema.String,
	line1: Schema.String,
	line2: Schema.String,
	city: Schema.String,
	/** A state, province, county or prefecture; a code where the country has a list ("CA", "ON"). */
	region: Schema.String,
	postal: Schema.String,
})
export type Address = typeof Address.Type

export const AddressSuggestion = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** One line, as the list shows it: "1 Ferry Building, San Francisco, CA". */
	label: Schema.String,
	address: Address,
})
export type AddressSuggestion = typeof AddressSuggestion.Type

type Field = "line1" | "line2" | "city" | "region" | "postal"

interface AddressFormat {
	/** The fields in the order people fill them in. */
	readonly order: ReadonlyArray<Field>
	readonly city: string
	readonly region: string | null
	/** A list for the region, code and name. */
	readonly regions?: ReadonlyArray<readonly [string, string]> | undefined
	readonly postal: string | null
	readonly pattern?: RegExp | undefined
	readonly example?: string | undefined
	readonly upper?: boolean | undefined
	/** How a label prints it, by field: each line a list of fields joined by spaces. */
	readonly print: ReadonlyArray<ReadonlyArray<Field>>
}

const usStates: ReadonlyArray<readonly [string, string]> = [
	["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"], ["CO", "Colorado"], ["CT", "Connecticut"], ["DE", "Delaware"],
	["DC", "District of Columbia"], ["FL", "Florida"], ["GA", "Georgia"], ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"],
	["KS", "Kansas"], ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"], ["MD", "Maryland"], ["MA", "Massachusetts"], ["MI", "Michigan"], ["MN", "Minnesota"],
	["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"], ["NE", "Nebraska"], ["NV", "Nevada"], ["NH", "New Hampshire"], ["NJ", "New Jersey"], ["NM", "New Mexico"],
	["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"], ["OK", "Oklahoma"], ["OR", "Oregon"], ["PA", "Pennsylvania"], ["RI", "Rhode Island"],
	["SC", "South Carolina"], ["SD", "South Dakota"], ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"],
	["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"], ["PR", "Puerto Rico"],
]
const caProvinces: ReadonlyArray<readonly [string, string]> = [
	["AB", "Alberta"], ["BC", "British Columbia"], ["MB", "Manitoba"], ["NB", "New Brunswick"], ["NL", "Newfoundland and Labrador"], ["NS", "Nova Scotia"],
	["NT", "Northwest Territories"], ["NU", "Nunavut"], ["ON", "Ontario"], ["PE", "Prince Edward Island"], ["QC", "Quebec"], ["SK", "Saskatchewan"], ["YT", "Yukon"],
]
const auStates: ReadonlyArray<readonly [string, string]> = [
	["ACT", "Australian Capital Territory"], ["NSW", "New South Wales"], ["NT", "Northern Territory"], ["QLD", "Queensland"], ["SA", "South Australia"], ["TAS", "Tasmania"], ["VIC", "Victoria"], ["WA", "Western Australia"],
]

const europe = (postal: string, pattern: RegExp, example: string): AddressFormat => ({
	order: ["line1", "line2", "postal", "city"], city: "City", region: null, postal, pattern, example, print: [["line1"], ["line2"], ["postal", "city"]],
})

/** How each country writes an address: its fields, their names, and its postcodes. */
export const addressFormats: Readonly<Record<string, AddressFormat>> = {
	US: { order: ["line1", "line2", "city", "region", "postal"], city: "City", region: "State", regions: usStates, postal: "ZIP code", pattern: /^\d{5}(-\d{4})?$/, example: "94107", print: [["line1"], ["line2"], ["city", "region", "postal"]] },
	CA: { order: ["line1", "line2", "city", "region", "postal"], city: "City", region: "Province", regions: caProvinces, postal: "Postal code", pattern: /^[A-Z]\d[A-Z] ?\d[A-Z]\d$/, example: "K1A 0B1", upper: true, print: [["line1"], ["line2"], ["city", "region", "postal"]] },
	GB: { order: ["line1", "line2", "city", "postal"], city: "Town or city", region: null, postal: "Postcode", pattern: /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/, example: "SW1A 1AA", upper: true, print: [["line1"], ["line2"], ["city"], ["postal"]] },
	AU: { order: ["line1", "line2", "city", "region", "postal"], city: "Suburb", region: "State", regions: auStates, postal: "Postcode", pattern: /^\d{4}$/, example: "2000", print: [["line1"], ["line2"], ["city", "region", "postal"]] },
	IE: { order: ["line1", "line2", "city", "region", "postal"], city: "Town", region: "County", postal: "Eircode", pattern: /^[A-Z]\d[\dW] ?[A-Z\d]{4}$/, example: "D02 X285", upper: true, print: [["line1"], ["line2"], ["city"], ["region"], ["postal"]] },
	JP: { order: ["postal", "region", "city", "line1", "line2"], city: "City", region: "Prefecture", postal: "Postal code", pattern: /^\d{3}-?\d{4}$/, example: "100-0001", print: [["postal"], ["region", "city"], ["line1"], ["line2"]] },
	DE: europe("Postleitzahl", /^\d{5}$/, "10115"),
	FR: europe("Code postal", /^\d{5}$/, "75001"),
	ES: europe("Código postal", /^\d{5}$/, "28013"),
	IT: europe("CAP", /^\d{5}$/, "00184"),
	NL: { ...europe("Postcode", /^\d{4} ?[A-Z]{2}$/, "1012 AB"), upper: true },
	PT: europe("Código postal", /^\d{4}-\d{3}$/, "1100-148"),
	SE: europe("Postnummer", /^\d{3} ?\d{2}$/, "111 52"),
}

const fallback: AddressFormat = { order: ["line1", "line2", "city", "region", "postal"], city: "City", region: "Region", postal: "Postal code", print: [["line1"], ["line2"], ["city", "region", "postal"]] }
const formatOf = (country: string) => addressFormats[country] ?? fallback

/** What's wrong with a postcode for its country, or null when it fits or the country has none. */
export const postalProblem = (address: Address): string | null => {
	const f = formatOf(address.country)
	const text = address.postal.trim()
	if (f.postal === null || f.pattern === undefined) return null
	if (text === "") return `Enter a ${f.postal.toLocaleLowerCase()}.`
	return f.pattern.test(f.upper === true ? text.toUpperCase() : text) ? null : `That doesn't look like a ${f.postal.toLocaleLowerCase()}. It looks like ${f.example}.`
}

/** Every field the country needs is there and the postcode fits. */
export const isComplete = (address: Address): boolean => {
	const f = formatOf(address.country)
	return address.line1.trim() !== "" && address.city.trim() !== "" && (f.regions === undefined || address.region !== "") && postalProblem(address) === null
}

/** The address as lines for a label, in the country's order, with the country last. */
export const formatAddress = (address: Address, countryName: string): ReadonlyArray<string> => {
	const f = formatOf(address.country)
	const lines = f.print
		.map((fields) => fields.map((k) => (k === "postal" && f.upper === true ? address.postal.toUpperCase() : address[k]).trim()).filter((x) => x !== "").join(" "))
		.filter((line) => line !== "")
	return lines.length === 0 ? [] : [...lines, countryName.toLocaleUpperCase()]
}

export const AddressInputProps = /* @__PURE__ */ Schema.Struct({
	/** What the address is for: "Shipping address". */
	label: Schema.String,
	/** The address; the app keeps it and hears each change. */
	value: Address,
	/** Countries offered, first ones first; every country with a format by default. */
	countries: Schema.optional(Schema.Array(Schema.String)),
	/** Addresses the app found for the first line. */
	suggestions: Schema.optional(Schema.Array(AddressSuggestion)),
	/** The app is looking addresses up. */
	looking: Schema.optional(Schema.Boolean),
	/** Starts the ids inside it, unique on the page; "address" by default. */
	id: Schema.optional(Schema.String),
	/** For country names; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type AddressInputProps = typeof AddressInputProps.Type

export const AddressInputEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The address changed; `complete` when it has what its country needs. */
	RequestedChange: { value: Address, complete: Schema.Boolean },
	/** Text in the first line to look up, in the chosen country. */
	RequestedSuggestions: { query: Schema.String, country: Schema.String },
})

const AddressInputMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedCountry: { country: Schema.String },
	ChangedLine1: { text: Schema.String },
	UpdatedField: { field: Schema.Literals(["line2", "city", "region", "postal"]), text: Schema.String },
	LeftField: { field: Schema.String },
})

const styles = stylex.create({
	root: { display: "grid", gap: space.md, minInlineSize: 0, margin: 0, padding: 0, borderWidth: 0, containerType: "inline-size", inlineSize: "100%" },
	legend: { padding: 0, marginBlockEnd: space.sm, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	grid: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(6, minmax(0, 1fr))", "@container (max-width: 420px)": "minmax(0, 1fr)" },
		gap: space.md,
	},
	field: { display: "grid", gap: space.sm, minInlineSize: 0, gridColumn: { default: "span 6", "@container (max-width: 420px)": "auto" } },
	half: { gridColumn: { default: "span 3", "@container (max-width: 420px)": "auto" } },
	third: { gridColumn: { default: "span 2", "@container (max-width: 420px)": "auto" } },
	label: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	optional: { fontWeight: weight.regular, color: color.muted },
	error: { margin: 0, fontSize: font.xs, color: color.danger },
	preview: {
		display: "grid",
		gap: space.xxs,
		margin: 0,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.line,
		borderRadius: corner.control,
		fontSize: font.sm,
		color: color.fg,
	},
	printed: { fontStyle: "normal", lineHeight: leading.body },
	previewHead: { fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
})

const countryNames = new Map<string, Intl.DisplayNames>()
const countryName = (code: string, locale: string | undefined): string => {
	const key = locale ?? ""
	let display = countryNames.get(key)
	if (display === undefined) {
		display = new Intl.DisplayNames(locale === undefined ? undefined : [locale], { type: "region" })
		countryNames.set(key, display)
	}
	return display.of(code) ?? code
}

const autofill: Record<Field, string> = { line1: "address-line1", line2: "address-line2", city: "address-level2", region: "address-level1", postal: "postal-code" }

/** A postal address whose fields, names, lists and postcode check follow the country, with lookups and a printed preview. */
export const AddressInput = /* @__PURE__ */ Html.component({
	name: "AddressInput",
	props: AddressInputProps,
	// the address is the app's: drawn from `value`, changed only by asking
	model: Schema.Struct({
		// fields left at least once: their problems show from then on
		left: Schema.Array(Schema.String),
	}),
	message: AddressInputMessage,
	events: AddressInputEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ left: [] }),
	update: {
		PickedCountry: ($, { country }) => {
			const f = formatOf(country)
			// a region from another country's list doesn't carry over
			const region = f.regions === undefined ? $.props.value.region : f.regions.some(([code]) => code === $.props.value.region) ? $.props.value.region : ""
			const address = { ...$.props.value, country, region }
			return $.emit(AddressInputEvents.RequestedChange({ value: address, complete: isComplete(address) }))
		},
		ChangedLine1: ($, { text }) => {
			const picked = ($.props.suggestions ?? []).find((s) => s.label === text)
			if (picked !== undefined) {
				const address = picked.address
				return $.emit(AddressInputEvents.RequestedChange({ value: address, complete: isComplete(address) }))
			}
			const address = { ...$.props.value, line1: text }
			const changed = $.emit(AddressInputEvents.RequestedChange({ value: address, complete: isComplete(address) }))
			return text.trim().length < 3 ? changed : changed.emit(AddressInputEvents.RequestedSuggestions({ query: text, country: address.country }))
		},
		UpdatedField: ($, { field, text }) => {
			const address = { ...$.props.value, [field]: text }
			return $.emit(AddressInputEvents.RequestedChange({ value: address, complete: isComplete(address) }))
		},
		LeftField: ($, { field }) => {
			const f = formatOf($.props.value.country)
			const left = $.model.left.includes(field) ? $.model.left : [...$.model.left, field]
			// postcodes settle into the country's capitals when left
			if (field !== "postal" || f.upper !== true || $.props.value.postal === $.props.value.postal.toUpperCase()) return $.evolve({ left })
			const address = { ...$.props.value, postal: $.props.value.postal.toUpperCase().trim() }
			return $.evolve({ left }).emit(AddressInputEvents.RequestedChange({ value: address, complete: isComplete(address) }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "address"
		const locale = localeOf(h, props.locale)
		const a = props.value
		const f = formatOf(a.country)
		const codes = props.countries ?? Object.keys(addressFormats)
		const offered = codes.includes(a.country) ? codes : [a.country, ...codes]
		const sortedRest = (list: ReadonlyArray<string>) => [...list].sort((x, y) => countryName(x, locale).localeCompare(countryName(y, locale), locale))
		// the app's order is kept; with no list given, countries sort by name
		const countries = props.countries === undefined ? sortedRest(offered) : offered
		const postal = model.left.includes("postal") ? postalProblem(a) : null
		const cityMissing = model.left.includes("city") && a.city.trim() === ""
		const lines = formatAddress(a, countryName(a.country, locale))
		const id = (k: string) => `${base}-${k}`
		const label = (k: Field | "country", text: string, optional = false) =>
			h.label.attrs({ for: id(k), ...sx(styles.label) }).children(text, optional ? h.span.attrs(sx(styles.optional)).children(t(h, "addressInput.optional")) : null)
		// street lines run full width; the rest share a row, three to a row with a region, two without
		const width = (k: Field) => (k === "line1" || k === "line2" ? null : f.region !== null ? styles.third : styles.half)
		const field = (k: Field) => {
			if (k === "line1") {
				return h.div.key(k).attrs(sx(styles.field)).children(
					Autocomplete(h, {
						key: `line1-${a.country}`,
						props: {
							label: t(h, "addressInput.address"),
							value: a.line1,
							suggestions: (props.suggestions ?? []).map((s) => ({ value: s.id, label: s.label })),
							remote: true,
							loading: props.looking === true,
							placeholder: a.country === "JP" ? t(h, "addressInput.blockAndBuilding") : t(h, "addressInput.streetAndNumber"),
							autocomplete: autofill.line1,
							empty: t(h, "addressInput.noAddressesFoundKeep"),
						},
						onEmit: { RequestedChange: ({ value }) => AddressInputMessage.ChangedLine1({ text: value }) },
					}),
				)
			}
			if (k === "region" && f.region === null) return null
			if (k === "postal" && f.postal === null) return null
			const text = k === "line2" ? "Apartment, suite, floor" : k === "city" ? f.city : k === "region" ? f.region! : f.postal!
			const problem = k === "postal" ? postal : k === "city" && cityMissing ? `Enter a ${f.city.toLocaleLowerCase()}.` : null
			const control = k === "region" && f.regions !== undefined
				? Select(h)
					.attrs({ id: id(k), autocomplete: autofill.region })
					.value(a.region)
					.on("change", ({ value }) => AddressInputMessage.UpdatedField({ field: "region", text: value }))
					.children(
						h.option.attrs({ value: "" }).children(t(h, "addressInput.chooseAText", { text: text.toLocaleLowerCase() })),
						f.regions.map(([code, name]) => h.option.key(code).attrs({ value: code }).children(name)),
					)
				: Input(h)
					.attrs({
						id: id(k),
						type: "text",
						autocomplete: autofill[k],
						...(k === "postal" ? { inputmode: f.example !== undefined && /^[\d -]+$/.test(f.example) ? "numeric" : "text", autocapitalize: f.upper === true ? "characters" : "off", spellcheck: "false" } : {}),
						"aria-invalid": problem === null ? undefined : "true",
						"aria-describedby": problem === null ? undefined : id(`${k}-error`),
					})
					.value(a[k])
					.on("input", ({ value }) => AddressInputMessage.UpdatedField({ field: k, text: value }))
					.on("blur", AddressInputMessage.LeftField({ field: k }))
			return h.div.key(k).attrs(sx(styles.field, width(k))).children(
				label(k, text, k === "line2"),
				control,
				problem === null ? null : h.p.attrs({ id: id(`${k}-error`), ...sx(styles.error) }).children(problem),
			)
		}
		return h.fieldset.attrs(sx(styles.root)).children(
			h.legend.attrs(sx(styles.legend)).children(props.label),
			h.div.attrs(sx(styles.grid)).children(
				h.div.attrs(sx(styles.field)).children(
					label("country", "Country or region"),
					Select(h)
						.attrs({ id: id("country"), autocomplete: "country" })
						.value(a.country)
						.on("change", ({ value }) => AddressInputMessage.PickedCountry({ country: value }))
						.children(countries.map((c) => h.option.key(c).attrs({ value: c }).children(`${flagOf(c)}  ${countryName(c, locale)}`))),
				),
				f.order.map(field),
			),
			lines.length < 2
				? null
				: h.div.attrs(sx(styles.preview)).children(
					h.span.attrs(sx(styles.previewHead)).children(t(h, "addressInput.onTheLabel")),
					h.address.attrs(sx(styles.printed)).children(lines.flatMap((l, i) => (i === 0 ? [l] : [h.br.key(`b${i}`), l]))),
				),
		)
	},
})
