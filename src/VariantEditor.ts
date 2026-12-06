import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Checkbox } from "./Checkbox.ts"
import { formatMoney, formatNumber } from "./domain/Format.ts"
import { only } from "./Emit.ts"
import { Input } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { TagInput } from "./TagInput.ts"
import { color, corner, density, font, motion, space, stroke } from "./tokens.stylex.ts"
import { currencyOf, localeOf, localeSource, t } from "./Locale.ts"

// VariantEditor: a product's options and the variants they make: sizes and colors for a shirt,
// plans and terms for a subscription, formats for a print. Name up to three options and type their
// values; every combination becomes a row with its price, SKU and stock, and whether it's offered.
// Rows keep what was typed when values are added or taken away. Tick rows (or all of them) to set
// a price or stock at once; Fill SKUs writes the empty ones from the values. Enter in a cell moves
// down a row, so a column fills like a sheet. An offered row without a price, and SKUs used twice,
// are marked. With `compareAt`, each row also takes the price it was before a sale, marked when it
// isn't above the price. With `fixedOptions`, the app names the options and people only type their
// values, picking from `suggestions` if given.
//
// It keeps its own edits, and takes `value` again when the app changes it to something else, as an
// agent might. To throw the edits away, as on Discard, give it a new `key`.
//
//   VariantEditor(h, { props: { label: "Variants", value: model.variants, price: 48 },
//     onEmit: { RequestedChange: ({ value }) => Msg.ChangedVariants({ value }) } })
//
// `combinations` and `rebuildVariants` work on a value alone, on a server too.

export const ProductOption = Schema.Struct({ name: Schema.String, values: Schema.Array(Schema.String) })
export type ProductOption = typeof ProductOption.Type

export const ProductVariant = Schema.Struct({
	/** One value per option, in the options' order. */
	values: Schema.Array(Schema.String),
	price: Schema.NullOr(Schema.Number),
	/** What it cost before a sale, shown struck through by the price; with `compareAt` on. */
	compareAt: Schema.optional(Schema.NullOr(Schema.Number)),
	sku: Schema.String,
	stock: Schema.NullOr(Schema.Number),
	offered: Schema.Boolean,
})
export type ProductVariant = typeof ProductVariant.Type

export const VariantSet = Schema.Struct({ options: Schema.Array(ProductOption), variants: Schema.Array(ProductVariant) })
export type VariantSet = typeof VariantSet.Type

/** Every combination of the options' values, first option slowest; options without values are skipped. */
export const combinations = (options: ReadonlyArray<ProductOption>): ReadonlyArray<ReadonlyArray<string>> =>
	options.filter((o) => o.values.length > 0).reduce<ReadonlyArray<ReadonlyArray<string>>>((rows, o) => rows.flatMap((r) => o.values.map((v) => [...r, v])), [[]])

const keyOf = (values: ReadonlyArray<string>) => values.join(" / ")

const sameSet = (a: VariantSet, b: VariantSet) => a === b || JSON.stringify(a) === JSON.stringify(b)

interface EditorState {
	readonly value: VariantSet
	readonly base: VariantSet
	readonly drafts: { readonly [id: string]: string }
	readonly selected: ReadonlyArray<string>
}

/** The editor's state, or a fresh one from `value` when the app changed it since: a Discard, a load. */
const live = <S extends EditorState>(model: S, props: { readonly value: VariantSet }): S =>
	sameSet(props.value, model.base) || sameSet(props.value, model.value) ? model : { ...model, value: props.value, base: props.value, drafts: {}, selected: [] }

/** The variants for these options: rows already there keep their price, SKU and stock; new ones start at `price`. */
export const rebuildVariants = (options: ReadonlyArray<ProductOption>, variants: ReadonlyArray<ProductVariant>, price: number | null): ReadonlyArray<ProductVariant> => {
	const used = options.filter((o) => o.values.length > 0)
	return combinations(options).map((values) => {
		const same = variants.find((v) => keyOf(v.values) === keyOf(values))
		if (same !== undefined) return same
		// a row from before an option was added carries over to its first value
		const before = variants.find((v) => v.values.length < values.length && keyOf(v.values) === keyOf(values.slice(0, v.values.length)) && values.slice(v.values.length).every((x, i) => used[v.values.length + i]?.values[0] === x))
		return before !== undefined ? { ...before, values } : { values, price, sku: "", stock: 0, offered: true }
	})
}

const readNumber = (text: string): number | null | undefined => {
	const t = text.trim().replace(/[^\d.,-]/g, "").replace(/,(?=\d{1,2}$)/, ".").replace(/,/g, "")
	if (t === "") return null
	const n = Number(t)
	return Number.isFinite(n) && n >= 0 ? n : undefined
}

const abbrev = (value: string) => value.normalize("NFKD").replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase() || "X"

export const VariantEditorProps = Schema.Struct({
	/** What it edits: "Variants". */
	label: Schema.String,
	value: VariantSet,
	/** The price new variants start at. */
	price: Schema.optional(Schema.Number),
	/** ISO 4217: "USD" by default. */
	currency: Schema.optional(Schema.String),
	/** Starts the SKUs Fill SKUs writes: "TEE" makes "TEE-M-BLA". */
	skuPrefix: Schema.optional(Schema.String),
	/** Shows a Compare at column: the price before a sale. */
	compareAt: Schema.optional(Schema.Boolean),
	/** The app names the options: people type their values but don't rename, add or remove them. */
	fixedOptions: Schema.optional(Schema.Boolean),
	/** Values to offer for each option, by option name: { Size: ["S", "M", "L"] }. */
	suggestions: Schema.optional(Schema.Record(Schema.String, Schema.Array(Schema.String))),
	/** Starts the ids inside it, unique on the page; "variants" by default. */
	id: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type VariantEditorProps = typeof VariantEditorProps.Type

export const VariantEditorEvents = UiSchema.TaggedEnum({
	/** The options or a variant changed. */
	RequestedChange: { value: VariantSet },
})

const Cell = Schema.Literals(["price", "compareAt", "sku", "stock"])
type Cell = typeof Cell.Type

const VariantEditorMessage = UiSchema.TaggedEnum({
	RenamedOption: { index: Schema.Number, name: Schema.String },
	ChangedValues: { index: Schema.Number, values: Schema.Array(Schema.String) },
	AddedOption: {},
	RemovedOption: { index: Schema.Number },
	TypedCell: { key: Schema.String, field: Cell, text: Schema.String },
	LeftCell: { key: Schema.String, field: Cell },
	PressedEnter: { key: Schema.String, field: Cell, back: Schema.Boolean },
	ToggledOffered: { key: Schema.String, offered: Schema.Boolean },
	ToggledRow: { key: Schema.String, on: Schema.Boolean },
	ToggledAll: { on: Schema.Boolean },
	TypedBulk: { field: Schema.Literals(["price", "stock"]), text: Schema.String },
	AppliedBulk: { field: Schema.Literals(["price", "stock"]) },
	ClickedFillSkus: {},
})

const CellRef = Html.ref("VariantEditor.cell", "input")
const OptionName = Html.ref("VariantEditor.option", "input")
const silent = () => Component.noop
const suggestedNames = ["Size", "Color", "Material", "Style"]

const styles = stylex.create({
	root: { display: "grid", gap: space.lg, minInlineSize: 0 },
	title: { margin: 0, fontSize: font.sm, fontWeight: 600, color: color.fg },
	options: { display: "grid", gap: space.md, padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	fixed: { gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 14rem), 1fr))", alignItems: "start" },
	option: { display: "grid", gridTemplateColumns: { default: "10rem minmax(0, 1fr) auto", "@container (max-width: 520px)": "minmax(0, 1fr) auto" }, gap: space.md, alignItems: "end" },
	optionValues: { gridColumn: { default: "auto", "@container (max-width: 520px)": "1 / -1" }, gridRow: { default: "auto", "@container (max-width: 520px)": "2" } },
	wrap: { containerType: "inline-size", display: "grid", gap: space.lg },
	fieldLabel: { display: "grid", gap: space.sm, fontSize: font.sm, fontWeight: 500, color: color.fg },
	button: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.fg, ":disabled": color.muted },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		whiteSpace: "nowrap",
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
	},
	quiet: { borderColor: "transparent", backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: color.muted },
	add: { justifySelf: "start" },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, minBlockSize: density.control },
	summary: { flexGrow: 1, margin: 0, fontSize: font.xs, color: color.muted, unicodeBidi: "plaintext" },
	bulk: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, paddingBlock: space.sm, paddingInline: space.md, borderRadius: corner.control, backgroundColor: `color-mix(in srgb, ${color.accent} 8%, transparent)` },
	bulkCount: { fontSize: font.sm, fontWeight: 600, color: color.fg, marginInlineEnd: space.sm },
	bulkInput: { inlineSize: "6rem" },
	scroll: { overflowX: "auto", overscrollBehavior: "contain", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	table: { inlineSize: "100%", minInlineSize: "38rem", borderCollapse: "collapse", fontSize: font.sm },
	th: { paddingBlock: space.sm, paddingInline: space.sm, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, backgroundColor: color.app, fontSize: font.xs, fontWeight: 500, color: color.muted, textAlign: "start", whiteSpace: "nowrap" },
	thNum: { textAlign: "end" },
	check: { inlineSize: "2.5rem", paddingInlineStart: space.md },
	groupRow: { backgroundColor: color.app },
	group: { paddingBlock: space.xs, paddingInline: space.md, fontSize: font.xs, fontWeight: 600, color: color.muted, textAlign: "start" },
	td: { paddingBlock: space.xs, paddingInline: space.sm, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, verticalAlign: "middle" },
	name: { fontWeight: 500, color: color.fg, whiteSpace: "nowrap", textAlign: "start" },
	off: { color: color.muted, textDecorationLine: "line-through" },
	numCell: { inlineSize: "6.5rem", minInlineSize: "5rem", textAlign: "end", fontVariantNumeric: "tabular-nums" },
	skuCell: { inlineSize: "100%", minInlineSize: "8rem" },
})

const synced = ($: { readonly model: EditorState; readonly props: { readonly value: VariantSet } }) => {
	const m = live($.model, $.props)
	return { value: m.value, base: m.base, drafts: m.drafts, selected: m.selected }
}

/** A product's options as names and values, every combination as a row with price, SKU, stock and offered, with bulk edits. */
export const VariantEditor = Html.component({
	name: "VariantEditor",
	props: VariantEditorProps,
	model: Schema.Struct({
		value: VariantSet,
		// the app's value the edits started from; a different one replaces them
		base: VariantSet,
		// text in a cell while it's typed, by `${key}|${field}`
		drafts: Schema.Record(Schema.String, Schema.String),
		selected: Schema.Array(Schema.String),
		bulkPrice: Schema.String,
		bulkStock: Schema.String,
	}),
	message: VariantEditorMessage,
	events: VariantEditorEvents,
	reads: { locale: localeSource },
}).make({
	init: ({ props }) => ({ value: props.value, base: props.value, drafts: {}, selected: [], bulkPrice: "", bulkStock: "" }),
	update: {
		RenamedOption: ($, { index, name }) => {
			const options = live($.model, $.props).value.options.map((o, i) => (i === index ? { ...o, name } : o))
			const value = { ...live($.model, $.props).value, options }
			return $.evolve({ ...synced($), value }).emit(VariantEditorEvents.RequestedChange({ value }))
		},
		ChangedValues: ($, { index, values }) => {
			const options = live($.model, $.props).value.options.map((o, i) => (i === index ? { ...o, values } : o))
			const value = { options, variants: rebuildVariants(options, live($.model, $.props).value.variants, $.props.price ?? null) }
			const keys = new Set(value.variants.map((v) => keyOf(v.values)))
			return $.evolve({ ...synced($), value, selected: live($.model, $.props).selected.filter((k) => keys.has(k)) }).emit(VariantEditorEvents.RequestedChange({ value }))
		},
		AddedOption: ($) => {
			const taken = new Set(live($.model, $.props).value.options.map((o) => o.name))
			const name = suggestedNames.find((n) => !taken.has(n)) ?? ""
			const options = [...live($.model, $.props).value.options, { name, values: [] }]
			const value = { ...live($.model, $.props).value, options }
			return $.evolve({ ...synced($), value }).emit(VariantEditorEvents.RequestedChange({ value })).run(HtmlCommand.focus(OptionName.at(String(options.length - 1)), silent))
		},
		RemovedOption: ($, { index }) => {
			const options = live($.model, $.props).value.options.filter((_, i) => i !== index)
			// each row keeps its other values; the first row of each new combination wins
			const variants = rebuildVariants(options, live($.model, $.props).value.variants.map((v) => ({ ...v, values: v.values.filter((_, i) => i !== index) })), $.props.price ?? null)
			const value = { options, variants }
			return $.evolve({ ...synced($), value, selected: [] }).emit(VariantEditorEvents.RequestedChange({ value }))
		},
		TypedCell: ($, { key, field, text }) => {
			if (field !== "sku") return $.evolve({ ...synced($), drafts: { ...live($.model, $.props).drafts, [`${key}|${field}`]: text } })
			const value = { ...live($.model, $.props).value, variants: live($.model, $.props).value.variants.map((v) => (keyOf(v.values) === key ? { ...v, sku: text } : v)) }
			return $.evolve({ ...synced($), value }).emit(VariantEditorEvents.RequestedChange({ value }))
		},
		LeftCell: ($, { key, field }) => {
			const id = `${key}|${field}`
			const text = live($.model, $.props).drafts[id]
			if (field === "sku" || text === undefined) return $.model
			const { [id]: _, ...drafts } = live($.model, $.props).drafts
			const n = readNumber(text)
			// unreadable text stays in the field, marked, until it's fixed
			if (n === undefined) return $.model
			const value = { ...live($.model, $.props).value, variants: live($.model, $.props).value.variants.map((v) => (keyOf(v.values) !== key ? v : field === "price" ? { ...v, price: n } : field === "compareAt" ? { ...v, compareAt: n } : { ...v, stock: n === null ? null : Math.round(n) })) }
			return $.evolve({ ...synced($), value, drafts }).emit(VariantEditorEvents.RequestedChange({ value }))
		},
		PressedEnter: ($, { key, field, back }) => {
			const keys = live($.model, $.props).value.variants.map((v) => keyOf(v.values))
			const next = keys[keys.indexOf(key) + (back ? -1 : 1)]
			return next === undefined ? $.model : $.run(HtmlCommand.focus(CellRef.at(`${next}|${field}`), silent))
		},
		ToggledOffered: ($, { key, offered }) => {
			const value = { ...live($.model, $.props).value, variants: live($.model, $.props).value.variants.map((v) => (keyOf(v.values) === key ? { ...v, offered } : v)) }
			return $.evolve({ ...synced($), value }).emit(VariantEditorEvents.RequestedChange({ value }))
		},
		ToggledRow: ($, { key, on }) => $.evolve({ ...synced($), selected: on ? [...live($.model, $.props).selected.filter((k) => k !== key), key] : live($.model, $.props).selected.filter((k) => k !== key) }),
		ToggledAll: ($, { on }) => $.evolve({ ...synced($), selected: on ? live($.model, $.props).value.variants.map((v) => keyOf(v.values)) : [] }),
		TypedBulk: ($, { field, text }) => (field === "price" ? $.evolve({ ...synced($), bulkPrice: text }) : $.evolve({ ...synced($), bulkStock: text })),
		AppliedBulk: ($, { field }) => {
			const n = readNumber(field === "price" ? $.model.bulkPrice : $.model.bulkStock)
			if (n === undefined || n === null) return $.model
			const picked = new Set(live($.model, $.props).selected)
			const value = { ...live($.model, $.props).value, variants: live($.model, $.props).value.variants.map((v) => (picked.has(keyOf(v.values)) ? (field === "price" ? { ...v, price: n } : { ...v, stock: Math.round(n) }) : v)) }
			const drafts = Object.fromEntries(Object.entries(live($.model, $.props).drafts).filter(([k]) => !(k.endsWith(`|${field}`) && picked.has(k.slice(0, -field.length - 1)))))
			return $.evolve({ ...synced($), value, drafts, ...(field === "price" ? { bulkPrice: "" } : { bulkStock: "" }) }).emit(VariantEditorEvents.RequestedChange({ value }))
		},
		ClickedFillSkus: ($) => {
			const prefix = ($.props.skuPrefix ?? "SKU").trim()
			const value = { ...live($.model, $.props).value, variants: live($.model, $.props).value.variants.map((v) => (v.sku.trim() !== "" ? v : { ...v, sku: [prefix, ...v.values.map(abbrev)].filter((x) => x !== "").join("-") })) }
			return $.evolve({ ...synced($), value }).emit(VariantEditorEvents.RequestedChange({ value }))
		},
	},
	view: (h, current) => {
		const props = h.props
		const model = live(current, props)
		const base = props.id ?? "variants"
		const locale = localeOf(h, props.locale)
		const currency = currencyOf(h, props.currency) ?? "USD"
		const { options, variants } = model.value
		const used = options.filter((o) => o.values.length > 0)
		const offered = variants.filter((v) => v.offered)
		const stock = offered.reduce((n, v) => n + (v.stock ?? 0), 0)
		const skuCount = new Map<string, number>()
		for (const v of variants) if (v.sku.trim() !== "") skuCount.set(v.sku.trim(), (skuCount.get(v.sku.trim()) ?? 0) + 1)
		const allOn = variants.length > 0 && model.selected.length === variants.length
		const picked = new Set(model.selected)
		const shown = (key: string, field: "price" | "compareAt" | "stock", n: number | null) => model.drafts[`${key}|${field}`] ?? (n === null ? "" : field !== "stock" ? formatNumber(n, locale, { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }) : String(n))
		const nameOf = (v: ProductVariant) => (v.values.length === 0 ? "Default" : keyOf(v.values))
		const row = (v: ProductVariant) => {
			const key = keyOf(v.values)
			const priceDraft = model.drafts[`${key}|price`]
			const stockDraft = model.drafts[`${key}|stock`]
			const priceBad = (priceDraft !== undefined && readNumber(priceDraft) === undefined) || (v.offered && priceDraft === undefined && v.price === null)
			const stockBad = stockDraft !== undefined && readNumber(stockDraft) === undefined
			const compareDraft = model.drafts[`${key}|compareAt`]
			const compareAt = v.compareAt ?? null
			// a sale price reads lower than the one it's compared with
			const compareBad = (compareDraft !== undefined && readNumber(compareDraft) === undefined) || (compareDraft === undefined && compareAt !== null && v.price !== null && compareAt <= v.price)
			const skuBad = (skuCount.get(v.sku.trim()) ?? 0) > 1
			const name = nameOf(v)
			const cell = (field: Cell, text: string, bad: boolean, extra: object) =>
				Input(h, { size: "sm", invalid: bad, style: field === "sku" ? styles.skuCell : styles.numCell })
					.ref(CellRef.at(`${key}|${field}`))
					.attrs({ type: "text", "aria-label": `${field === "price" ? t(h, "variantEditor.price") : field === "compareAt" ? t(h, "variantEditor.compareAt") : field === "sku" ? t(h, "variantEditor.sku") : t(h, "variantEditor.stock")}, ${name}`, ...extra })
					.value(text)
					.on("input", ({ value }) => VariantEditorMessage.TypedCell({ key, field, text: value }))
					.on("blur", VariantEditorMessage.LeftCell({ key, field }))
					.on("keydown", ({ key: k, shift }) => (k === "Enter" ? VariantEditorMessage.PressedEnter({ key, field, back: shift }) : undefined), { preventDefault: true })
			return h.tr.key(key).children(
				h.td.attrs(sx(styles.td, styles.check)).children(
					Checkbox(h, { key: `pick-${key}`, checked: picked.has(key), ariaLabel: `Select ${name}`, onToggle: (on) => VariantEditorMessage.ToggledRow({ key, on }) }),
				),
				h.th.attrs({ scope: "row", ...sx(styles.td, styles.name, !v.offered && styles.off) }).children(h.bdi.children(name)),
				h.td.attrs(sx(styles.td)).children(cell("price", shown(key, "price", v.price), priceBad, { inputmode: "decimal", placeholder: v.offered ? t(h, "variantEditor.required") : "" })),
				props.compareAt === true && h.td.attrs(sx(styles.td)).children(cell("compareAt", shown(key, "compareAt", compareAt), compareBad, { inputmode: "decimal", placeholder: "—", title: compareBad ? t(h, "variantEditor.compareAtAbovePrice") : undefined })),
				h.td.attrs(sx(styles.td)).children(cell("sku", v.sku, skuBad, { spellcheck: "false", autocapitalize: "characters", title: skuBad ? t(h, "variantEditor.anotherVariantHasThis") : undefined })),
				h.td.attrs(sx(styles.td)).children(cell("stock", shown(key, "stock", v.stock), stockBad, { inputmode: "numeric" })),
				h.td.attrs(sx(styles.td)).children(
					Checkbox(h, { key: `offer-${key}`, checked: v.offered, ariaLabel: `Offer ${name}`, onToggle: (on) => VariantEditorMessage.ToggledOffered({ key, offered: on }) }),
				),
			)
		}
		// with two or more options, rows group under the first option's values
		const groups: ReadonlyArray<readonly [string, ReadonlyArray<ProductVariant>]> = used.length < 2
			? [["", variants]]
			: used[0]!.values.map((first) => [first, variants.filter((v) => v.values[0] === first)] as const)
		const missingPrice = offered.filter((v) => v.price === null).length
		const dupes = [...skuCount.values()].filter((n) => n > 1).length
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).children(
			h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
			h.div.attrs(sx(styles.wrap)).children(
				h.div.attrs({ role: "group", "aria-label": t(h, "variantEditor.options"), ...sx(styles.options, props.fixedOptions === true && styles.fixed) }).children(
					options.map((o, i) => props.fixedOptions === true
						? h.div.key(`o${i}`).children(
							TagInput(h, {
								key: `values-${i}`,
								props: { label: o.name, tags: o.values, placeholder: t(h, "variantEditor.typeAValueThen"), ...(props.suggestions?.[o.name] === undefined ? {} : { suggestions: props.suggestions[o.name]! }) },
								onEmit: only({ RequestedTags: ({ tags }) => VariantEditorMessage.ChangedValues({ index: i, values: tags }) }),
							}),
						)
						: h.div.key(`o${i}`).attrs(sx(styles.option)).children(
							h.label.attrs(sx(styles.fieldLabel)).children(
								t(h, "variantEditor.optionN2", { n: i + 1 }),
								Input(h, { size: "md" })
									.ref(OptionName.at(String(i)))
									.attrs({ type: "text", placeholder: suggestedNames[i] ?? t(h, "variantEditor.name") })
									.value(o.name)
									.on("input", ({ value }) => VariantEditorMessage.RenamedOption({ index: i, name: value })),
							),
							h.div.attrs(sx(styles.optionValues)).children(
								TagInput(h, {
									key: `values-${i}`,
									props: { label: o.name.trim() === "" ? t(h, "variantEditor.optionNValues", { n: i + 1 }) : t(h, "variantEditor.nameValues", { name: o.name }), tags: o.values, placeholder: t(h, "variantEditor.typeAValueThen"), ...(props.suggestions?.[o.name] === undefined ? {} : { suggestions: props.suggestions[o.name]! }) },
									onEmit: only({ RequestedTags: ({ tags }) => VariantEditorMessage.ChangedValues({ index: i, values: tags }) }),
								}),
							),
							h.button
								.attrs({ type: "button", "aria-label": t(h, "variantEditor.removeValue", { value: (o.name.trim() === "" ? t(h, "variantEditor.optionN", { n: i + 1 }) : o.name) }), ...sx(styles.button, styles.quiet) })
								.on("click", VariantEditorMessage.RemovedOption({ index: i }))
								.children(t(h, "variantEditor.remove")),
						)),
					options.length >= 3 || props.fixedOptions === true
						? null
						: h.button.attrs({ type: "button", ...sx(styles.button, styles.add) }).on("click", VariantEditorMessage.AddedOption()).children(options.length === 0 ? t(h, "variantEditor.addOptionsLikeSize") : t(h, "variantEditor.addAnotherOption")),
				),
				model.selected.length === 0
					? h.div.attrs(sx(styles.bar)).children(
						h.p.attrs({ "aria-live": "polite", ...sx(styles.summary) }).children(
							[
								variants.length === 1 ? "1 variant" : `${variants.length} variants`,
								`${offered.length} offered`,
								`${formatNumber(stock, locale)} in stock`,
								missingPrice > 0 ? `${missingPrice} without a price` : null,
								dupes > 0 ? (dupes === 1 ? "1 SKU used twice" : `${dupes} SKUs used twice`) : null,
							].filter((x) => x !== null).join(" · "),
						),
						h.button
							.attrs({ type: "button", ...sx(styles.button) })
							.disabled(variants.every((v) => v.sku.trim() !== ""))
							.on("click", VariantEditorMessage.ClickedFillSkus())
							.children(t(h, "variantEditor.fillSkus")),
					)
					: h.div.attrs({ role: "group", "aria-label": t(h, "variantEditor.changeTheSelectedVariants"), ...sx(styles.bulk) }).children(
						h.span.attrs({ "aria-live": "polite", ...sx(styles.bulkCount) }).children(t(h, "variantEditor.lengthSelected", { length: model.selected.length })),
						Input(h, { size: "sm", style: styles.bulkInput })
							.attrs({ type: "text", inputmode: "decimal", "aria-label": t(h, "variantEditor.priceForTheSelected", { currency }), placeholder: formatMoney(0, currency, { maximumFractionDigits: 0 }, locale).replace(/0/, "…") })
							.value(model.bulkPrice)
							.on("input", ({ value }) => VariantEditorMessage.TypedBulk({ field: "price", text: value }))
							.on("keydown", ({ key }) => (key === "Enter" ? VariantEditorMessage.AppliedBulk({ field: "price" }) : undefined), { preventDefault: true }),
						h.button.attrs({ type: "button", ...sx(styles.button) }).disabled(readNumber(model.bulkPrice) == null).on("click", VariantEditorMessage.AppliedBulk({ field: "price" })).children(t(h, "variantEditor.setPrice")),
						Input(h, { size: "sm", style: styles.bulkInput })
							.attrs({ type: "text", inputmode: "numeric", "aria-label": t(h, "variantEditor.stockForTheSelected"), placeholder: "0" })
							.value(model.bulkStock)
							.on("input", ({ value }) => VariantEditorMessage.TypedBulk({ field: "stock", text: value }))
							.on("keydown", ({ key }) => (key === "Enter" ? VariantEditorMessage.AppliedBulk({ field: "stock" }) : undefined), { preventDefault: true }),
						h.button.attrs({ type: "button", ...sx(styles.button) }).disabled(readNumber(model.bulkStock) == null).on("click", VariantEditorMessage.AppliedBulk({ field: "stock" })).children(t(h, "variantEditor.setStock")),
						h.button.attrs({ type: "button", ...sx(styles.button, styles.quiet) }).on("click", VariantEditorMessage.ToggledAll({ on: false })).children(t(h, "variantEditor.clear")),
					),
				h.div.attrs(sx(styles.scroll)).children(
					h.table.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.table) }).children(
						h.thead.children(
							h.tr.children(
								h.th.attrs({ scope: "col", ...sx(styles.th, styles.check) }).children(
									Checkbox(h, { key: "all", checked: allOn, indeterminate: model.selected.length > 0 && !allOn, ariaLabel: "Select every variant", onToggle: (on) => VariantEditorMessage.ToggledAll({ on }) }),
								),
								h.th.attrs({ scope: "col", ...sx(styles.th) }).children(used.length === 0 ? t(h, "variantEditor.variant") : used.map((o) => o.name || "Option").join(" / ")),
								h.th.attrs({ scope: "col", ...sx(styles.th, styles.thNum) }).children(t(h, "variantEditor.priceCurrency", { currency })),
								props.compareAt === true && h.th.attrs({ scope: "col", ...sx(styles.th, styles.thNum) }).children(t(h, "variantEditor.compareAt")),
								h.th.attrs({ scope: "col", ...sx(styles.th) }).children(t(h, "variantEditor.sku")),
								h.th.attrs({ scope: "col", ...sx(styles.th, styles.thNum) }).children(t(h, "variantEditor.stock")),
								h.th.attrs({ scope: "col", ...sx(styles.th) }).children(t(h, "variantEditor.offered")),
							),
						),
						groups.map(([first, rows]) =>
							h.tbody.key(`g-${first}`).children(
								first === "" ? null : h.tr.attrs(sx(styles.groupRow)).children(h.th.attrs({ scope: "colgroup", colspan: props.compareAt === true ? "7" : "6", ...sx(styles.group) }).children(`${first} · ${rows.length}`)),
								rows.map(row),
							)),
					),
				),
			),
		)
	},
})
