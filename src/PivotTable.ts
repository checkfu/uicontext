import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { formatNumber } from "./domain/Format.ts"
import { Select } from "./FormControls.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { color, font, space, stroke, corner, weight } from "./tokens.stylex.ts"
import { currencyOf, labels, localeOf, localeSource } from "./Locale.ts"
import { pivotTableLabels } from "./locale/en/pivotTable.ts"

const { t } = labels(pivotTableLabels)

// PivotTable: records summed up two ways at once: revenue by region and quarter, tickets by team
// and priority, hours by person and project. Pick what goes down the side, what goes across, and
// what's added up (a sum, an average or a count); the table fills in with totals for each row,
// each column and the whole. Cells are tinted by size so the large ones show at a glance, and a
// column's header sorts the rows by it.
//
//   PivotTable(h, { props: { label: "Revenue", records: deals, fields: [
//     { key: "region", label: "Region" }, { key: "quarter", label: "Quarter" },
//     { key: "amount", label: "Amount", measure: true, format: "currency" } ],
//     rows: "region", columns: "quarter", value: "amount" } })
//
// `pivot` does the arithmetic on its own, for an export or a chart from the same numbers.

export const PivotField = /* @__PURE__ */ Schema.Struct({
	key: Schema.String,
	label: Schema.String,
	/** A number to add up, rather than a value to group by. */
	measure: Schema.optional(Schema.Boolean),
	/** How a measure is written: plain, as money in `currency`, or as a percent. */
	format: Schema.optional(Schema.Literals(["number", "currency", "percent"])),
	/** The order its values go in, when it isn't alphabetical: ["Q1", "Q2", "Q3", "Q4"]. */
	order: Schema.optional(Schema.Array(Schema.String)),
})
export type PivotField = typeof PivotField.Type

export const Aggregate = /* @__PURE__ */ Schema.Literals(["sum", "average", "count"])
export type Aggregate = typeof Aggregate.Type

/** One record: a field's key to its value. */
export const PivotRecord = /* @__PURE__ */ Schema.Record(Schema.String, Schema.NullOr(Schema.Union([Schema.String, Schema.Number])))
export type PivotRecord = typeof PivotRecord.Type

export interface Pivot {
	readonly rowKeys: ReadonlyArray<string>
	readonly columnKeys: ReadonlyArray<string>
	/** a cell's value by `${row}\u0000${column}`; missing when no record falls there */
	readonly cells: ReadonlyMap<string, number>
	readonly rowTotals: ReadonlyMap<string, number>
	readonly columnTotals: ReadonlyMap<string, number>
	readonly total: number
}

export const cellKey = (row: string, column: string) => `${row}\u0000${column}`

const ordered = (values: Iterable<string>, order: ReadonlyArray<string> | undefined): ReadonlyArray<string> => {
	const all = [...new Set(values)]
	const rank = (v: string) => {
		const at = order?.indexOf(v) ?? -1
		return at === -1 ? Number.MAX_SAFE_INTEGER : at
	}
	return all.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, undefined, { numeric: true }))
}

/** Records grouped by `rows` and `columns`, with `value` summed, averaged or counted in each group and in every total. */
export const pivot = (
	records: ReadonlyArray<PivotRecord>,
	options: { readonly rows: PivotField; readonly columns: PivotField | null; readonly value: PivotField | null; readonly aggregate: Aggregate },
): Pivot => {
	const label = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? "(none)" : String(v))
	type Acc = { sum: number; n: number }
	const cells = new Map<string, Acc>()
	const rowAcc = new Map<string, Acc>()
	const colAcc = new Map<string, Acc>()
	const all: Acc = { sum: 0, n: 0 }
	const add = (map: Map<string, Acc>, key: string, x: number) => {
		const acc = map.get(key) ?? { sum: 0, n: 0 }
		acc.sum += x
		acc.n += 1
		map.set(key, acc)
	}
	for (const record of records) {
		const raw = options.value === null ? 1 : record[options.value.key]
		// Number(null) and Number("") are 0, so a missing value would count as a zero
		const missing = raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "")
		const x = missing ? Number.NaN : typeof raw === "number" ? raw : Number(raw)
		if (options.aggregate !== "count" && !Number.isFinite(x)) continue
		const r = label(record[options.rows.key])
		const c = options.columns === null ? "" : label(record[options.columns.key])
		add(cells, cellKey(r, c), x)
		add(rowAcc, r, x)
		add(colAcc, c, x)
		all.sum += x
		all.n += 1
	}
	const finish = (acc: Acc) => (options.aggregate === "count" ? acc.n : options.aggregate === "average" ? acc.sum / acc.n : acc.sum)
	const settle = (map: Map<string, Acc>) => new Map([...map].map(([k, acc]) => [k, finish(acc)] as const))
	return {
		rowKeys: ordered(rowAcc.keys(), options.rows.order),
		columnKeys: options.columns === null ? [""] : ordered(colAcc.keys(), options.columns.order),
		cells: settle(cells),
		rowTotals: settle(rowAcc),
		columnTotals: settle(colAcc),
		total: all.n === 0 ? 0 : finish(all),
	}
}

export const PivotTableProps = /* @__PURE__ */ Schema.Struct({
	/** What the table is, for its caption: "Revenue by region". */
	label: Schema.String,
	records: Schema.Array(PivotRecord),
	/** The fields records have: dimensions to group by, and measures to add up. */
	fields: Schema.Array(PivotField),
	/** The field down the side to start with. */
	rows: Schema.String,
	/** The field across the top to start with; none for a single column. */
	columns: Schema.optional(Schema.NullOr(Schema.String)),
	/** The measure to add up to start with; without one, records are counted. */
	value: Schema.optional(Schema.NullOr(Schema.String)),
	/** How the value is added up to start with; "sum" by default. */
	aggregate: Schema.optional(Aggregate),
	/** The currency for `format: "currency"`; "USD" by default. */
	currency: Schema.optional(Schema.String),
	/** Hide the pickers: the table shows one fixed view. */
	fixed: Schema.optional(Schema.Boolean),
	/** Starts the ids inside it, unique on the page; "pivot" by default. */
	id: Schema.optional(Schema.String),
	/** For the numbers; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type PivotTableProps = typeof PivotTableProps.Type

const PivotTableMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedRows: { key: Schema.String },
	PickedColumns: { key: Schema.String },
	PickedValue: { key: Schema.String },
	PickedAggregate: { aggregate: Aggregate },
	ClickedSort: { column: Schema.String },
})

const NONE = "\u0000none"

const values = stylex.create({ tint: (tint: string) => ({ backgroundColor: tint }) })

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.md, minInlineSize: 0 },
	controls: { display: "flex", flexWrap: "wrap", alignItems: "end", gap: space.md },
	control: { display: "grid", gap: space.xs, minInlineSize: "9rem", fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
	frame: { overflowX: "auto", overscrollBehavior: "contain", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control, backgroundColor: color.panel },
	table: { inlineSize: "100%", borderCollapse: "collapse", fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	corner: { paddingBlock: space.sm, paddingInline: space.md, textAlign: "start", fontSize: font.xs, fontWeight: weight.medium, color: color.muted, backgroundColor: color.app, whiteSpace: "nowrap", borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	colHead: { padding: 0, textAlign: "end", backgroundColor: color.app, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, whiteSpace: "nowrap" },
	sort: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "flex-end",
		gap: space.xs,
		inlineSize: "100%",
		minBlockSize: { default: 32, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: 0,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.semibold,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	arrow: { color: color.muted, inlineSize: 10 },
	rowHead: { paddingBlock: space.sm, paddingInline: space.md, textAlign: "start", fontWeight: weight.medium, whiteSpace: "nowrap", borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	cell: { position: "relative", paddingBlock: space.sm, paddingInline: space.md, textAlign: "end", whiteSpace: "nowrap", borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	empty: { color: color.faint },
	totalCol: { fontWeight: weight.semibold, borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line },
	totalRow: { fontWeight: weight.semibold, backgroundColor: color.app, borderBlockStartWidth: stroke.control, borderBlockStartColor: color.lineStrong },
})

/** Records summed two ways: one field down the side, another across, totals on both edges. */
export const PivotTable = /* @__PURE__ */ Html.component({
	name: "PivotTable",
	props: PivotTableProps,
	model: Schema.Struct({
		rows: Schema.NullOr(Schema.String),
		columns: Schema.NullOr(Schema.String),
		value: Schema.NullOr(Schema.String),
		aggregate: Schema.NullOr(Aggregate),
		sort: Schema.NullOr(Schema.Struct({ column: Schema.String, descending: Schema.Boolean })),
	}),
	message: PivotTableMessage,
	reads: { locale: localeSource },
}).make({
	// null until changed: the props decide until then
	init: () => ({ rows: null, columns: null, value: null, aggregate: null, sort: null }),
	update: {
		PickedRows: ($, { key }) => $.evolve({ rows: key, sort: null }),
		PickedColumns: ($, { key }) => $.evolve({ columns: key, sort: null }),
		PickedValue: ($, { key }) => $.evolve({ value: key }),
		PickedAggregate: ($, { aggregate }) => $.evolve({ aggregate }),
		ClickedSort: ($, { column }) => {
			const sort = $.model.sort
			// a first press sorts largest first, a second smallest first, a third back to the field's order
			const next = sort?.column !== column ? { column, descending: true } : sort.descending ? { column, descending: false } : null
			return $.evolve({ sort: next })
		},
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "pivot"
		const byKey = new Map(props.fields.map((f) => [f.key, f]))
		const dimensions = props.fields.filter((f) => f.measure !== true)
		const measures = props.fields.filter((f) => f.measure === true)
		const rowField = byKey.get(model.rows ?? props.rows) ?? dimensions[0]!
		const columnKey = model.columns ?? props.columns ?? NONE
		const columnField = columnKey === NONE ? null : (byKey.get(columnKey) ?? null)
		const valueKey = model.value ?? props.value ?? NONE
		const valueField = valueKey === NONE ? null : (byKey.get(valueKey) ?? null)
		const aggregate: Aggregate = valueField === null ? "count" : (model.aggregate ?? props.aggregate ?? "sum")
		const result = pivot(props.records, { rows: rowField, columns: columnField === rowField ? null : columnField, value: valueField, aggregate })
		const format = (n: number) =>
			aggregate === "count" || valueField === null
				? formatNumber(n, localeOf(h, props.locale))
				: valueField.format === "currency"
				? formatNumber(n, localeOf(h, props.locale), { style: "currency", currency: currencyOf(h, props.currency) ?? "USD", maximumFractionDigits: 0 })
				: valueField.format === "percent"
				? formatNumber(n, localeOf(h, props.locale), { style: "percent", maximumFractionDigits: 1 })
				: formatNumber(n, localeOf(h, props.locale), { maximumFractionDigits: 2 })
		const sort = model.sort
		const valueOf = (row: string) => (sort === null ? 0 : sort.column === "\u0000total" ? (result.rowTotals.get(row) ?? 0) : (result.cells.get(cellKey(row, sort.column)) ?? -Infinity))
		const rowKeys = sort === null ? result.rowKeys : [...result.rowKeys].sort((a, b) => (sort.descending ? valueOf(b) - valueOf(a) : valueOf(a) - valueOf(b)))
		const max = Math.max(0, ...result.cells.values())
		const hasColumns = columnField !== null && columnField !== rowField
		const measureWord = valueField === null ? "Count" : aggregate === "average" ? `Average ${valueField.label.toLowerCase()}` : aggregate === "count" ? "Count" : valueField.label
		const sortLabel = (column: string) => (sort?.column !== column ? "none" : sort.descending ? "descending" : "ascending")
		const sortButton = (column: string, text: string) =>
			h.button.attrs({ type: "button", ...sx(styles.sort) }).on("click", PivotTableMessage.ClickedSort({ column })).children(
				text,
				h.svg.attrs({ viewBox: "0 0 10 10", width: "10", height: "10", fill: "none", "aria-hidden": "true", ...sx(styles.arrow) }).children(
					h.path.attrs({ d: sort?.column !== column ? "M3 4l2-2 2 2M3 6l2 2 2-2" : sort.descending ? "M3 4l2 2.5L7 4" : "M3 6l2-2.5L7 6", stroke: "currentColor", "stroke-width": "1.3", "stroke-linecap": "round", "stroke-linejoin": "round" }),
				),
			)
		const picker = (id: string, label: string, value: string, options: ReadonlyArray<{ readonly value: string; readonly label: string }>, onPick: (v: string) => typeof PivotTableMessage.Type) =>
			h.label.attrs({ for: `${base}-${id}`, ...sx(styles.control) }).children(
				label,
				Select(h, { size: "sm" }).attrs({ id: `${base}-${id}` }).value(value).on("change", ({ value: v }) => onPick(v)).children(
					options.map((o) => h.option.key(o.value).attrs({ value: o.value }).children(o.label)),
				),
			)
		return h.div.attrs(sx(styles.root)).children(
			props.fixed === true
				? null
				: h.div.attrs({ role: "group", "aria-label": t(h, "pivotTable.labelHowItS", { label: props.label }), ...sx(styles.controls) }).children(
					picker("rows", "Rows", rowField.key, dimensions.map((f) => ({ value: f.key, label: f.label })), (key) => PivotTableMessage.PickedRows({ key })),
					picker("columns", "Columns", hasColumns ? columnField.key : NONE, [{ value: NONE, label: t(h, "pivotTable.none") }, ...dimensions.filter((f) => f.key !== rowField.key).map((f) => ({ value: f.key, label: f.label }))], (key) => PivotTableMessage.PickedColumns({ key })),
					picker("value", "Values", valueField?.key ?? NONE, [{ value: NONE, label: t(h, "pivotTable.countOfRecords") }, ...measures.map((f) => ({ value: f.key, label: f.label }))], (key) => PivotTableMessage.PickedValue({ key })),
					valueField === null
						? null
						: picker("aggregate", "Summed as", aggregate, [{ value: "sum", label: t(h, "pivotTable.sum") }, { value: "average", label: t(h, "pivotTable.average") }, { value: "count", label: t(h, "pivotTable.count") }], (v) => PivotTableMessage.PickedAggregate({ aggregate: v === "average" ? "average" : v === "count" ? "count" : "sum" })),
				),
			h.div.attrs({ tabindex: "0", role: "region", "aria-labelledby": `${base}-caption`, ...sx(styles.frame) }).children(
				h.table.attrs(sx(styles.table)).children(
					h.caption.attrs({ id: `${base}-caption`, ...sx(visuallyHidden) }).children(t(h, "pivotTable.labelMeasurewordByLabel", { label: props.label, measureWord, label2: rowField.label.toLowerCase(), value: (hasColumns ? t(h, "pivotTable.andLabel", { label: columnField.label.toLowerCase() }) : "") })),
					h.thead.children(h.tr.children(
						h.th.attrs({ scope: "col", ...sx(styles.corner) }).children(hasColumns ? `${rowField.label} / ${columnField.label}` : rowField.label),
						...(hasColumns
							? result.columnKeys.map((c) => h.th.key(c).attrs({ scope: "col", "aria-sort": sortLabel(c), ...sx(styles.colHead) }).children(sortButton(c, c)))
							: []),
						h.th.key("total").attrs({ scope: "col", "aria-sort": sortLabel("\u0000total"), ...sx(styles.colHead, hasColumns && styles.totalCol) }).children(sortButton("\u0000total", hasColumns ? "Total" : measureWord)),
					)),
					h.tbody.children(
						rowKeys.map((r) =>
							h.tr.key(r).children(
								h.th.attrs({ scope: "row", ...sx(styles.rowHead) }).children(r),
								...(hasColumns
									? result.columnKeys.map((c) => {
										const v = result.cells.get(cellKey(r, c))
										// the tint grows with the cell's share of the largest, so the big ones show
										const tint = v === undefined || max <= 0 ? 0 : Math.round((Math.max(0, v) / max) * 22)
										return h.td.key(c).attrs(sx(styles.cell, v === undefined && styles.empty, tint > 0 && values.tint(`color-mix(in srgb, ${color.accent} ${tint}%, transparent)`))).children(v === undefined ? "—" : format(v))
									})
									: []),
								h.td.key("total").attrs(sx(styles.cell, hasColumns && styles.totalCol)).children(format(result.rowTotals.get(r) ?? 0)),
							)),
					),
					h.tfoot.children(h.tr.children(
						h.th.attrs({ scope: "row", ...sx(styles.rowHead, styles.totalRow) }).children(t(h, "pivotTable.total")),
						...(hasColumns ? result.columnKeys.map((c) => h.td.key(c).attrs(sx(styles.cell, styles.totalRow)).children(format(result.columnTotals.get(c) ?? 0))) : []),
						h.td.key("total").attrs(sx(styles.cell, styles.totalRow, hasColumns && styles.totalCol)).children(format(result.total)),
					)),
				),
			),
		)
	},
})
