import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { formatMoney, formatPercent } from "./domain/Format.ts"
import { Input, Select } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import { countLabel, currencyOf, labels, localeOf, localeSource } from "./Locale.ts"
import { lineItemsLabels } from "./locale/en/lineItems.ts"
import { EnterNew } from "./EnterNew.ts"

const { t } = labels(lineItemsLabels)

// LineItems: the lines of an invoice, a quote or a purchase order, typed in place: what it is, how
// many, at what price, and the tax it takes. Each line's amount and the totals under them (subtotal,
// tax at each rate, total) follow as you type. Enter on the last line starts a new one, so a whole
// bill can be typed without the mouse; lines move up and down and come out with their buttons.
// Quantities and prices take what people type: "1,200.50", "3.5", "$40".
//
//   LineItems(h, { props: { label: "Invoice INV-2041", value: invoice.lines, currency: "EUR",
//     taxRates: [0, 0.07, 0.19] },
//     onEmit: { RequestedChange: ({ value, total }) => Msg.EditedLines({ lines: value, total }) } })
//
// `lineTotals` does the same sums for a PDF, an email or the server's own check.

export const LineItem = /* @__PURE__ */ Schema.Struct({
	description: Schema.String,
	quantity: Schema.Number,
	/** The price of one, before tax. */
	unitPrice: Schema.Number,
	/** A fraction: 0.2 for 20%. Without one, the line takes no tax; a line without one has no `taxRate` key. */
	taxRate: Schema.optionalKey(Schema.Number),
})
export type LineItem = typeof LineItem.Type

/** A line as the app hands it in: as `LineItem`, and `taxRate` may also be `undefined`. */
const LineItemInput = /* @__PURE__ */ Schema.Struct({ ...LineItem.fields, taxRate: Schema.optional(Schema.Number) })

export interface LineTotals {
	readonly subtotal: number
	/** tax at each rate, smallest rate first, leaving out rates no line uses */
	readonly taxes: ReadonlyArray<{ readonly rate: number; readonly base: number; readonly amount: number }>
	readonly total: number
}

/** Rounded to cents, the way a bill shows it, so a total is the sum of what's printed. */
const cents = (n: number) => Math.round(n * 100) / 100

export const lineAmount = (line: Pick<LineItem, "quantity" | "unitPrice">) => cents(line.quantity * line.unitPrice)

/** Subtotal, tax grouped by rate, and total. Tax is worked out on each rate's sum, not line by line. */
export const lineTotals = (lines: ReadonlyArray<typeof LineItemInput.Type>): LineTotals => {
	const byRate = new Map<number, number>()
	let subtotal = 0
	for (const line of lines) {
		const amount = lineAmount(line)
		subtotal += amount
		if (line.taxRate !== undefined && line.taxRate > 0) byRate.set(line.taxRate, (byRate.get(line.taxRate) ?? 0) + amount)
	}
	const taxes = [...byRate].sort(([a], [b]) => a - b).map(([rate, base]) => ({ rate, base: cents(base), amount: cents(base * rate) }))
	subtotal = cents(subtotal)
	return { subtotal, taxes, total: cents(subtotal + taxes.reduce((sum, t) => sum + t.amount, 0)) }
}

/** A number from what people type: "1,200.50", "$40", "3.5", " 2 ". Null when there's none. */
export const parseAmount = (text: string): number | null => {
	const cleaned = text.replace(/[^\d.,-]/g, "")
	if (cleaned === "" || cleaned === "-") return null
	// a comma followed by exactly two digits at the end is a decimal comma: "12,50"
	const normal = /,\d{1,2}$/.test(cleaned) && !cleaned.includes(".") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned.replace(/,/g, "")
	const n = Number(normal)
	return Number.isFinite(n) ? n : null
}

export const LineItemsProps = /* @__PURE__ */ Schema.Struct({
	/** What the lines belong to: "Invoice INV-2041". */
	label: Schema.String,
	/** The lines; the app keeps them and hears each change. */
	value: Schema.Array(LineItemInput),
	/** ISO 4217 code; "USD" by default. */
	currency: Schema.optional(Schema.String),
	/** Tax rates a line can take, as fractions. Without them there's no tax column. */
	taxRates: Schema.optional(Schema.Array(Schema.Number)),
	/** The rate a new line starts with; the first of `taxRates` by default. */
	defaultTaxRate: Schema.optional(Schema.Number),
	/** Starts the ids inside it, unique on the page; "lines" by default. */
	id: Schema.optional(Schema.String),
	/** For amounts and percents; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type LineItemsProps = typeof LineItemsProps.Type

export const LineItemsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The lines changed: every line with a description or an amount, in order, and the total. */
	RequestedChange: { value: Schema.Array(LineItem), total: Schema.Number },
})

/** A line as typed: its fields' text, and its tax rate. */
interface Row {
	readonly description: string
	readonly quantity: string
	readonly price: string
	readonly tax: number | null
}

/** A line with nothing in it yet: not in the app's value, kept here at its place in the list. */
const Draft = /* @__PURE__ */ Schema.Struct({ at: Schema.Number, description: Schema.String, quantity: Schema.String, price: Schema.String, tax: Schema.NullOr(Schema.Number) })
type Draft = typeof Draft.Type

type Field = "description" | "quantity" | "price"

// rows are by place in the list: the app's lines, with the empty drafts at their places
const LineItemsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedField: { row: Schema.Number, field: Schema.Literals(["description", "quantity", "price"]), text: Schema.String },
	PickedTax: { row: Schema.Number, rate: Schema.String },
	PressedEnter: { row: Schema.Number },
	ClickedMove: { row: Schema.Number, by: Schema.Number },
	ClickedRemove: { row: Schema.Number },
	ClickedAdd: {},
})

const Description = /* @__PURE__ */ Html.ref("LineItems.description", "input")
const silent = () => Component.noop

const blank = (tax: number | null): Row => ({ description: "", quantity: "1", price: "", tax })

const lineOf = (row: Row): LineItem => ({
	description: row.description.trim(),
	quantity: parseAmount(row.quantity) ?? 0,
	unitPrice: parseAmount(row.price) ?? 0,
	...(row.tax === null ? {} : { taxRate: row.tax }),
})

const filled = (row: Row) => row.description.trim() !== "" || (parseAmount(row.price) ?? 0) !== 0

const changed = (rows: ReadonlyArray<Row>) => {
	const value = rows.filter(filled).map(lineOf)
	return LineItemsEvents.RequestedChange({ value, total: lineTotals(value).total })
}

const textKey = (row: number, field: Field) => `${row}|${field}`

/** A line from the app, written the way it was typed while that still reads as the line. */
const toRow = (line: typeof LineItemInput.Type, row: number, texts: { readonly [key: string]: string }, locale: string | undefined): Row => {
	const typed = (field: Field, same: (text: string) => boolean) => {
		const text = texts[textKey(row, field)]
		return text !== undefined && same(text) ? text : undefined
	}
	return {
		description: typed("description", (text) => text.trim() === line.description) ?? line.description,
		quantity: typed("quantity", (text) => (parseAmount(text) ?? 0) === line.quantity) ?? String(line.quantity),
		// prices are written the way they'll be read back, with their cents
		price: typed("price", (text) => (parseAmount(text) ?? 0) === line.unitPrice) ?? line.unitPrice.toLocaleString(locale ?? "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: false }),
		tax: line.taxRate ?? null,
	}
}

/** The list as shown: the app's lines with the drafts at their places; an empty list has one line to type in. */
const rowsOf = (props: LineItemsProps, model: { readonly drafts: ReadonlyArray<Draft>; readonly texts: { readonly [key: string]: string } }): ReadonlyArray<Row> => {
	const rows: Array<Row> = []
	const waiting = [...model.drafts].sort((a, b) => a.at - b.at)
	let v = 0
	while (v < props.value.length || waiting.length > 0) {
		if (waiting.length > 0 && (waiting[0]!.at <= rows.length || v >= props.value.length)) {
			const { at: _, ...d } = waiting.shift()!
			rows.push(d)
		} else rows.push(toRow(props.value[v++]!, rows.length, model.texts, props.locale))
	}
	return rows.length === 0 ? [blank(props.defaultTaxRate ?? props.taxRates?.[0] ?? null)] : rows
}

/** The rows split back: the filled ones are the app's, the rest stay drafts. */
const draftsOf = (rows: ReadonlyArray<Row>): ReadonlyArray<Draft> => rows.flatMap((r, at) => (filled(r) ? [] : [{ at, ...r }]))

const rowIn = stylex.keyframes({ from: { opacity: 0, transform: "translateY(-4px)" } })

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.md, minInlineSize: 0, containerType: "inline-size", inlineSize: "100%" },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	grid: { display: "grid", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	head: { fontSize: font.xs, fontWeight: weight.medium, color: color.muted, display: { default: "grid", "@container (max-width: 700px)": "none" } },
	row: {
		display: "grid",
		gridTemplateColumns: {
			default: `minmax(0, 1fr) 5rem 7rem 0 7rem calc(3 * ${density.control})`,
			"@container (max-width: 700px)": `minmax(0, 1fr) minmax(0, 1fr) 0 calc(3 * ${density.control})`,
		},
		alignItems: "center",
		columnGap: space.sm,
		rowGap: space.xs,
		paddingBlock: { default: 0, "@container (max-width: 700px)": space.sm },
		borderBlockEndWidth: { default: 0, "@container (max-width: 700px)": stroke.hairline },
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
	},
	rowIn: {
		animationName: { default: rowIn, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
	},
	withTax: {
		gridTemplateColumns: {
			default: `minmax(0, 1fr) 5rem 7rem 6rem 7rem calc(3 * ${density.control})`,
			"@container (max-width: 700px)": `minmax(0, 0.8fr) minmax(0, 1.2fr) minmax(0, 1fr) calc(3 * ${density.control})`,
		},
	},
	// on a narrow screen the description takes the whole first line of a row
	description: { gridColumnStart: { default: null, "@container (max-width: 700px)": "1" }, gridColumnEnd: { default: null, "@container (max-width: 700px)": "-1" } },
	number: { textAlign: "end", fontVariantNumeric: "tabular-nums" },
	numberToEnd: { textAlign: "end", fontVariantNumeric: "tabular-nums", gridColumnEnd: { default: null, "@container (max-width: 700px)": "-1" } },
	amount: {
		fontSize: font.sm,
		fontVariantNumeric: "tabular-nums",
		textAlign: "end",
		whiteSpace: "nowrap",
		color: color.fg,
		gridColumnStart: { default: null, "@container (max-width: 700px)": "1" },
		gridColumnEnd: { default: null, "@container (max-width: 700px)": "-2" },
	},
	// on a narrow screen the row's last field also takes the buttons' column, which waits for the amount's line
	toEndNarrow: { gridColumnStart: { default: null, "@container (max-width: 700px)": "3" }, gridColumnEnd: { default: null, "@container (max-width: 700px)": "-1" } },
	hideNarrow: { display: { default: null, "@container (max-width: 700px)": "none" } },
	headEnd: { textAlign: "end" },
	actions: { display: "flex", justifyContent: "flex-end", gap: 0 },
	icon: {
		position: "relative",
		display: "inline-grid",
		placeItems: "center",
		inlineSize: density.control,
		blockSize: density.control,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	add: {
		position: "relative",
		justifySelf: "start",
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minBlockSize: density.control,
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.lineStrong,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
	},
	totals: {
		display: "grid",
		gridTemplateColumns: "auto auto",
		justifyContent: "end",
		columnGap: space.xl,
		rowGap: space.xs,
		margin: 0,
		paddingBlockStart: space.md,
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
		fontSize: font.sm,
		fontVariantNumeric: "tabular-nums",
	},
	pair: { display: "contents" },
	term: { color: color.muted, textAlign: "end" },
	figure: { margin: 0, textAlign: "end", color: color.fg },
	grand: { fontSize: font.base, fontWeight: weight.semibold, color: color.fg, paddingBlockStart: space.xs },
	hint: { margin: 0, fontSize: font.xs, color: color.muted },
})

const svg = <M>(h: Html.H<M>, d: ReadonlyArray<string>) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "16", height: "16", fill: "none", "aria-hidden": "true" }).children(
		...d.map((path) => h.path.attrs({ d: path, stroke: "currentColor", "stroke-width": "1.4", "stroke-linecap": "round", "stroke-linejoin": "round" })),
	)

/** Invoice or quote lines typed in place, with each line's amount and the totals under them. */
export const LineItems = /* @__PURE__ */ Html.component({
	name: "LineItems",
	props: LineItemsProps,
	model: Schema.Struct({ drafts: Schema.Array(Draft), texts: Schema.Record(Schema.String, Schema.String) }),
	message: LineItemsMessage,
	events: LineItemsEvents,
	reads: { locale: localeSource },
}).make({
	// the lines are the app's: drawn from `value`, changed only by asking. The model keeps lines with
	// nothing in them yet, and each field's text as typed while it still reads as the app's line
	init: () => ({ drafts: [], texts: {} }),
	update: {
		UpdatedField: ($, { row, field, text }) => {
			const typed = (r: Row): Row => (field === "description" ? { ...r, description: text } : field === "quantity" ? { ...r, quantity: text } : { ...r, price: text })
			const rows = rowsOf($.props, $.model).map((r, i) => (i === row ? typed(r) : r))
			return $.evolve({ drafts: draftsOf(rows), texts: { ...$.model.texts, [textKey(row, field)]: text } }).emit(changed(rows))
		},
		PickedTax: ($, { row, rate }) => {
			const rows = rowsOf($.props, $.model).map((r, i) => (i === row ? { ...r, tax: rate === "" ? null : Number(rate) } : r))
			return $.evolve({ drafts: draftsOf(rows) }).emit(changed(rows))
		},
		PressedEnter: ($, { row }) => {
			const rows = rowsOf($.props, $.model)
			// Enter on the last line starts a new one, unless that line is still empty; elsewhere it goes down a line
			if (row < rows.length - 1) return $.evolve({}).run(HtmlCommand.focus(Description.at(String(row + 1)), silent))
			if (!filled(rows[row]!)) return $.model
			return $.evolve({ drafts: [...draftsOf(rows), { at: rows.length, ...blank(rows[row]!.tax) }] }).run(HtmlCommand.focus(Description.at(String(rows.length)), silent))
		},
		ClickedMove: ($, { row, by }) => {
			const rows = [...rowsOf($.props, $.model)]
			const to = row + by
			if (row < 0 || row >= rows.length || to < 0 || to >= rows.length) return $.model
			const [moved] = rows.splice(row, 1)
			rows.splice(to, 0, moved!)
			return $.evolve({ drafts: draftsOf(rows), texts: {} }).emit(changed(rows))
		},
		ClickedRemove: ($, { row }) => {
			const rows = rowsOf($.props, $.model).filter((_, i) => i !== row)
			// focus goes to the line that took its place, so removing several in a row needs no hunting
			const focus = Math.max(0, Math.min(row, rows.length - 1))
			return $.evolve({ drafts: draftsOf(rows), texts: {} }).emit(changed(rows)).run(HtmlCommand.focus(Description.at(String(focus)), silent))
		},
		ClickedAdd: ($) => {
			const rows = rowsOf($.props, $.model)
			const tax = rows.at(-1)?.tax ?? $.props.defaultTaxRate ?? $.props.taxRates?.[0] ?? null
			return $.evolve({ drafts: [...draftsOf(rows), { at: rows.length, ...blank(tax) }] }).run(HtmlCommand.focus(Description.at(String(rows.length)), silent))
		},
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "lines"
		const currency = currencyOf(h, props.currency) ?? "USD"
		const money = (n: number) => formatMoney(n, currency, {}, localeOf(h, props.locale))
		const rates = props.taxRates ?? []
		const taxed = rates.length > 0
		const rows = rowsOf(props, model)
		const lines = rows.filter(filled).map(lineOf)
		const totals = lineTotals(lines)
		const pct = (rate: number) => formatPercent(rate, 2, { maximumFractionDigits: 2 }, localeOf(h, props.locale))
		const enter = (row: number) => ({ key }: { readonly key: string }) => (key === "Enter" ? LineItemsMessage.PressedEnter({ row }) : undefined)
		return h.div.attrs(sx(styles.root)).children(
			h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
			h.div.attrs({ "aria-hidden": "true", ...sx(styles.row, styles.head, taxed && styles.withTax) }).children(
				h.span.children(t(h, "lineItems.description")),
				h.span.attrs(sx(styles.headEnd)).children(t(h, "lineItems.qty")),
				h.span.attrs(sx(styles.headEnd)).children(t(h, "lineItems.unitPrice")),
				taxed ? h.span.children(t(h, "lineItems.tax")) : h.span,
				h.span.attrs(sx(styles.headEnd)).children(t(h, "lineItems.amount")),
				h.span,
			),
			h.ol.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.grid) }).onMount(EnterNew({ key: "" })).children(
				rows.map((row, i) => {
					const n = i + 1
					const name = row.description.trim() === "" ? `line ${n}` : `line ${n}, ${row.description.trim()}`
					const qty = parseAmount(row.quantity)
					const price = parseAmount(row.price)
					const qtyBad = row.quantity.trim() !== "" && qty === null
					const priceBad = row.price.trim() !== "" && price === null
					// keyed by place, so a line keeps its fields (and focus) as it fills and empties
					return h.li.key(String(i)).attrs(sx(styles.row, styles.rowIn, taxed && styles.withTax)).children(
						Input(h, { size: "sm", style: styles.description })
							.ref(Description.at(String(i)))
							.attrs({ "aria-label": t(h, "lineItems.descriptionLineN", { n }), placeholder: t(h, "lineItems.whatItSFor"), autocomplete: "off", enterkeyhint: "next" })
							.value(row.description)
							.on("input", ({ value }) => LineItemsMessage.UpdatedField({ row: i, field: "description", text: value }))
							.on("keydown", enter(i)),
						Input(h, { size: "sm", invalid: qtyBad, style: styles.number })
							.attrs({ "aria-label": t(h, "lineItems.quantityName", { name }), inputmode: "decimal", autocomplete: "off", enterkeyhint: "next" })
							.value(row.quantity)
							.on("input", ({ value }) => LineItemsMessage.UpdatedField({ row: i, field: "quantity", text: value }))
							.on("keydown", enter(i)),
						Input(h, { size: "sm", invalid: priceBad, style: taxed ? styles.number : styles.numberToEnd })
							.attrs({ "aria-label": t(h, "lineItems.unitPriceInCurrency", { currency, name }), inputmode: "decimal", placeholder: "0.00", autocomplete: "off", enterkeyhint: "next" })
							.value(row.price)
							.on("input", ({ value }) => LineItemsMessage.UpdatedField({ row: i, field: "price", text: value }))
							.on("keydown", enter(i)),
						taxed
							? Select(h, { size: "sm", style: styles.toEndNarrow })
								.attrs({ "aria-label": t(h, "lineItems.taxName", { name }) })
								.value(row.tax === null ? "" : String(row.tax))
								.on("change", ({ value }) => LineItemsMessage.PickedTax({ row: i, rate: value }))
								.children(
									rates.includes(0) ? null : h.option.attrs({ value: "" }).children(t(h, "lineItems.noTax")),
									rates.map((rate) => h.option.key(String(rate)).attrs({ value: String(rate) }).children(rate === 0 ? t(h, "lineItems.noTax") : pct(rate))),
								)
							: h.span.attrs(sx(styles.hideNarrow)),
						h.output.attrs({ "aria-label": t(h, "lineItems.amountName", { name }), ...sx(styles.amount) }).children(money(lineAmount({ quantity: qty ?? 0, unitPrice: price ?? 0 }))),
						h.div.attrs(sx(styles.actions)).children(
							h.button
								.attrs({ type: "button", "aria-label": t(h, "lineItems.moveNameUp", { name }), title: t(h, "lineItems.moveUp"), ...sx(styles.icon) })
								.disabled(i === 0)
								.on("click", LineItemsMessage.ClickedMove({ row: i, by: -1 }))
								.children(svg(h, ["M8 13V3M4 7l4-4 4 4"])),
							h.button
								.attrs({ type: "button", "aria-label": t(h, "lineItems.moveNameDown", { name }), title: t(h, "lineItems.moveDown"), ...sx(styles.icon) })
								.disabled(i === rows.length - 1)
								.on("click", LineItemsMessage.ClickedMove({ row: i, by: 1 }))
								.children(svg(h, ["M8 3v10M4 9l4 4 4-4"])),
							h.button
								.attrs({ type: "button", "aria-label": t(h, "lineItems.removeName", { name }), title: t(h, "lineItems.remove"), ...sx(styles.icon) })
								.on("click", LineItemsMessage.ClickedRemove({ row: i }))
								.children(svg(h, ["M4 4l8 8M12 4l-8 8"])),
						),
					)
				}),
			),
			h.button.attrs({ type: "button", ...sx(styles.add) }).on("click", LineItemsMessage.ClickedAdd()).children(svg(h, ["M8 3v10M3 8h10"]), t(h, "lineItems.addLine")),
			h.dl.attrs({ "aria-label": t(h, "lineItems.totalsFormatcount", { formatCount: countLabel(h, lines.length, "line", localeOf(h, props.locale)) }), ...sx(styles.totals) }).children(
				h.div.key("subtotal").attrs(sx(styles.pair)).children(
					h.dt.attrs(sx(styles.term)).children(t(h, "lineItems.subtotal")),
					h.dd.attrs(sx(styles.figure)).children(money(totals.subtotal)),
				),
				...totals.taxes.map((tax) =>
					h.div.key(`tax${tax.rate}`).attrs(sx(styles.pair)).children(
						h.dt.attrs(sx(styles.term)).children(t(h, "lineItems.taxPctOnMoney", { pct: pct(tax.rate), money: money(tax.base) })),
						h.dd.attrs(sx(styles.figure)).children(money(tax.amount)),
					)),
				h.div.key("total").attrs(sx(styles.pair)).children(
					h.dt.attrs(sx(styles.term, styles.grand)).children(t(h, "lineItems.total")),
					h.dd.attrs(sx(styles.figure, styles.grand)).children(h.span.attrs({ role: "status" }).children(money(totals.total))),
				),
			),
			h.p.attrs(sx(styles.hint)).children(t(h, "lineItems.enterOnTheLast")),
		)
	},
})
