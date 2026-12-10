import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Option, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { FormField, Input } from "../../../../src/FormControls.ts"
import { addRow, fieldId, focusField, make, moveRow, removeRow } from "../../../../src/forms/Form.ts"
import { FormActions } from "../../../../src/forms/FormLayout.ts"
import { RepeatingFields, rowLabel } from "../../../../src/forms/RepeatingFields.ts"
import { sx, liveRegion } from "../../../../src/Sx.ts"
import { color, font, space, density, tracking } from "../../../../src/tokens.stylex.ts"

// An invoice's line items: a description, a quantity and a unit price each, with the amount per line
// and the totals worked out as you type. Quantities and prices are typed as text and decoded to
// numbers by the Schema, so "1,5" or "ten" get a plain sentence instead of NaN.

const Line = Schema.Struct({
	id: Schema.String,
	description: Schema.Trim.check(Schema.isNonEmpty({ message: "Describe the item" })).annotate({ title: "Description" }),
	quantity: Schema.FiniteFromString.check(
		Schema.isInt({ message: "Enter a whole number" }),
		Schema.isBetween({ minimum: 1, maximum: 9999 }, { message: "Enter 1 to 9,999" }),
	).annotate({ title: "Quantity" }),
	price: Schema.FiniteFromString.check(Schema.isGreaterThanOrEqualTo(0, { message: "Enter a price of 0 or more" }))
		.annotate({ title: "Unit price" })
		// an empty price would decode as 0; the key says what to do instead
		.annotateKey({ messageMissingKey: "Enter a price" }),
})

const Invoice = make(Schema.Struct({ lines: Schema.Array(Line).check(Schema.isMaxLength(25)) }))

const TAX = 0.08875
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 3 })

/** What a line comes to, while its numbers read as numbers. */
const amountOf = (line: { readonly quantity: string; readonly price: string }) => {
	const quantity = Number(line.quantity)
	const price = Number(line.price.replaceAll(",", ""))
	return line.quantity.trim() === "" || line.price.trim() === "" || !Number.isFinite(quantity) || !Number.isFinite(price) ? null : quantity * price
}

const Message = UiSchema.TaggedEnum({
	UpdatedLine: { id: Schema.String, field: Schema.Literals(["description", "quantity", "price"]), value: Schema.String },
	BlurredLine: { id: Schema.String, field: Schema.String },
	ClickedAdd: {},
	ClickedRemove: { id: Schema.String },
	MovedLine: { id: Schema.String, to: Schema.Number },
	Submitted: {},
})

const styles = stylex.create({
	form: { display: "grid", gap: space.xl, inlineSize: "min(100%, 44rem)" },
	head: { display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: tracking.title },
	meta: { margin: 0, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	// on a narrow card the amount reads as one line under the fields: "Amount   $4,800.00"
	amount: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, minInlineSize: 0 },
	amountLabel: { fontSize: font.sm, fontWeight: 500, color: color.fg },
	amountValue: {
		display: "flex",
		alignItems: "center",
		justifyContent: "flex-end",
		marginInlineStart: "auto",
		minBlockSize: { default: 36, "@media (pointer: coarse)": density.control },
		fontVariantNumeric: "tabular-nums",
		fontSize: font.base,
		color: color.fg,
		whiteSpace: "nowrap",
	},
	pending: { color: color.faint },
	numeric: { textAlign: "end", fontVariantNumeric: "tabular-nums" },
	totals: { display: "grid", gridTemplateColumns: "auto auto", justifyContent: "end", columnGap: space.xxl, rowGap: space.xs, margin: 0, fontVariantNumeric: "tabular-nums" },
	term: { fontSize: font.sm, color: color.muted, textAlign: "end" },
	value: { margin: 0, fontSize: font.sm, color: color.fg, textAlign: "end" },
	total: { fontSize: font.base, fontWeight: 600, color: color.fg },
	saved: { margin: 0, fontSize: font.sm, color: color.success },
})

const FORM = "invoice"
const blank = (id: string) => ({ id, description: "", quantity: "1", price: "" })

export const InvoiceLines = Html.component({
	name: "InvoiceLines",
	model: Schema.Struct({ form: Invoice.State, nextId: Schema.Number, saved: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({
		form: Invoice.init({
			lines: [
				{ id: "l1", description: "Brand workshop, two days", quantity: "1", price: "4800" },
				{ id: "l2", description: "Logo and type system", quantity: "1", price: "6500" },
				{ id: "l3", description: "Illustration, per piece", quantity: "12", price: "180" },
			],
		}),
		nextId: 4,
		saved: false,
	}),
	update: {
		UpdatedLine: ($, { id, field, value }) => $.evolve({ form: (form) => Invoice.change(form, `lines.${id}.${field}`, value), saved: false }),
		BlurredLine: ($, { id, field }) => $.evolve({ form: (form) => Invoice.blur(form, `lines.${id}.${field}`) }),
		ClickedAdd: ($) => $.evolve({ form: (form) => addRow(form, "lines", blank(`l${$.model.nextId}`)), nextId: (n) => n + 1, saved: false }),
		ClickedRemove: ($, { id }) => $.evolve({ form: (form) => removeRow(form, "lines", id), saved: false }),
		MovedLine: ($, { id, to }) => $.evolve({ form: (form) => moveRow(form, "lines", id, to), saved: false }),
		Submitted: ($) => {
			const form = Invoice.submit($.model.form)
			const checked = Invoice.validate(form)
			return Option.match(checked.value, {
				onNone: () => {
					const first = checked.firstError()
					return first === undefined ? $.evolve({ form }) : $.evolve({ form }).run(focusField(FORM, first))
				},
				onSome: () => $.evolve({ form: Invoice.saved(form), saved: true }),
			})
		},
	},
	view: (h, model) => {
		const checked = Invoice.validate(model.form)
		const lines = model.form.values.lines
		const subtotal = lines.reduce((sum, line) => sum + (amountOf(line) ?? 0), 0)
		const tax = Math.round(subtotal * TAX * 100) / 100
		const field = (id: string, index: number, name: "description" | "quantity" | "price", label: string, extra: { readonly inputMode?: string; readonly numeric?: boolean } = {}) => {
			const state = checked.field(`lines.${id}.${name}`)
			const line = lines[index]!
			return FormField(h, { id: fieldId(FORM, `lines.${id}.${name}`), label, labelStyle: rowLabel, ...(state.error === undefined ? {} : { error: state.error }) }, (attrs) =>
				Input(h, { invalid: state.error !== undefined, ...(extra.numeric === true ? { style: styles.numeric } : {}) })
					.attrs({ ...attrs, inputmode: extra.inputMode, autocomplete: "off", "aria-label": `${label}, line ${index + 1}` })
					.value(line[name])
					.on("input", ({ value }) => Message.UpdatedLine({ id, field: name, value }))
					.on("blur", Message.BlurredLine({ id, field: name })))
		}
		return h.form
			.attrs({ id: FORM, novalidate: "", "aria-labelledby": `${FORM}-title`, ...sx(styles.form) })
			.on("submit", Message.Submitted())
			.children(
				h.div.attrs(sx(styles.head)).children(
					h.h3.attrs({ id: `${FORM}-title`, ...sx(styles.title) }).children("Invoice INV-2048"),
					h.p.attrs(sx(styles.meta)).children("Harbor & Pine Studio · due Jan 4, 2027"),
				),
				RepeatingFields(h, {
					id: `${FORM}-lines`,
					legend: "Line items",
					rows: lines,
					noun: "line",
					min: 1,
					max: 25,
					columns: "minmax(0, 1fr) 5rem 7rem 7rem",
					headings: ["Description", "Qty", "Unit price", "Amount"],
					onAdd: Message.ClickedAdd(),
					onRemove: (id) => Message.ClickedRemove({ id }),
					onMove: (id, to) => Message.MovedLine({ id, to }),
					row: (line, index) => {
						const amount = amountOf(line)
						return [
							field(line.id, index, "description", "Description"),
							field(line.id, index, "quantity", "Qty", { inputMode: "numeric", numeric: true }),
							field(line.id, index, "price", "Unit price", { inputMode: "decimal", numeric: true }),
							h.div.attrs(sx(styles.amount)).children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.amountLabel, rowLabel) }).children("Amount"),
								h.output.attrs({ "aria-label": `Amount, line ${index + 1}`, ...sx(styles.amountValue, amount === null && styles.pending) }).children(amount === null ? "—" : money.format(amount)),
							),
						]
					},
				}),
				h.dl.attrs(sx(styles.totals)).children(
					h.dt.attrs(sx(styles.term)).children("Subtotal"),
					h.dd.attrs(sx(styles.value)).children(money.format(subtotal)),
					h.dt.attrs(sx(styles.term)).children(`Sales tax (${percent.format(TAX)})`),
					h.dd.attrs(sx(styles.value)).children(money.format(tax)),
					h.dt.attrs(sx(styles.term, styles.total)).children("Total"),
					h.dd.attrs(sx(styles.value, styles.total)).children(money.format(subtotal + tax)),
				),
				FormActions(h, [
					h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.saved) }).children(model.saved ? "Saved as a draft" : null),
					Button(h, { tone: "primary", type: "submit" }).children("Save draft"),
				]),
			)
	},
})

export const example = {
	title: "Invoice line items",
	description: "Amounts and totals follow each keystroke. Type “ten” as a quantity, or leave a price empty and save.",
	order: 2,
	uses: "form input form-layout",
}
