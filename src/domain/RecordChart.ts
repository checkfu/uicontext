import type { ChartDatum, ChartFormat, ChartSeries } from "../charts/Data.ts"
import type { Item, Property, Value } from "./Record.ts"
import { isEmpty, readValue, valueKind } from "./RecordQuery.ts"
import type { ChartAggregate, DateBucket, RecordChartConfig, RecordChartKind, RecordChartSort } from "./RecordChartConfig.ts"

export * from "./RecordChartConfig.ts"

// A chart of a view's records, on any host: group the records by a property, fold each group to a
// number, and draw the numbers as bars, a line, a donut or one figure. It never changes a record.
// The settings live on the view (`View.chart`), and the numbers come from the records the view's
// filter lets through, so the chart counts what the table shows.

export const chartKindLabels: Record<RecordChartKind, string> = {
	bar: "Vertical bar",
	hbar: "Horizontal bar",
	line: "Line",
	donut: "Donut",
	number: "Number",
}

export const aggregateLabels: Record<ChartAggregate, string> = {
	count: "Count",
	count_values: "Count values",
	count_unique: "Count unique",
	sum: "Sum",
	average: "Average",
	median: "Median",
	min: "Min",
	max: "Max",
	range: "Range",
}

export const bucketLabels: Record<DateBucket, string> = { day: "Day", week: "Week", month: "Month", year: "Year" }

export const chartSortLabels: Record<RecordChartSort, string> = {
	natural: "Property order",
	reversed: "Reversed",
	"value-desc": "Value, high to low",
	"value-asc": "Value, low to high",
}

/** Aggregates that read numbers; the rest count, so they fit any property. */
export const numericAggregates: ReadonlyArray<ChartAggregate> = ["sum", "average", "median", "min", "max", "range"]

const isNumeric = (property: Property) => ["number", "rating"].includes(valueKind(property))

/** Properties a chart can group or stack by: all but files and long text. */
export const chartGroupable = (property: Property) => !["attachment", "text", "url", "email", "phone"].includes(valueKind(property))

/** Properties an aggregate can read: numbers for sums and averages, anything for counts. */
export const aggregateFields = (aggregate: ChartAggregate, properties: ReadonlyArray<Property>) =>
	aggregate === "count" ? [] : numericAggregates.includes(aggregate) ? properties.filter(isNumeric) : properties

/** A new chart: a bar per choice of the first select-like property, else the first date, counting records. */
export const defaultChart = (properties: ReadonlyArray<Property>): RecordChartConfig => {
	const usable = properties.filter(chartGroupable)
	const first =
		usable.find((p) => valueKind(p) === "select") ??
		usable.find((p) => ["multiSelect", "person"].includes(valueKind(p))) ??
		usable.find((p) => valueKind(p) === "date") ??
		usable[0]
	return { kind: "bar", groupBy: first?.key ?? null, aggregate: "count" }
}

/** The settings made safe for these properties: a property that's gone is dropped, a sum with nothing to add counts. */
export const settleChart = (config: RecordChartConfig, properties: ReadonlyArray<Property>): RecordChartConfig => {
	const groupable = (key: string | null | undefined) => key !== null && key !== undefined && properties.some((p) => p.key === key && chartGroupable(p))
	const groupBy = groupable(config.groupBy) ? config.groupBy : defaultChart(properties).groupBy
	const stackBy = groupable(config.stackBy) && config.stackBy !== groupBy ? config.stackBy : null
	const fields = aggregateFields(config.aggregate, properties)
	const field = fields.some((p) => p.key === config.field) ? config.field : (fields[0]?.key ?? null)
	const aggregate = config.aggregate !== "count" && field === null ? "count" : config.aggregate
	return { ...config, groupBy, stackBy, aggregate, field: aggregate === "count" ? null : field }
}

// ---- computing ---------------------------------------------------------------------------------

export interface RecordChartCategory {
	/** the group's value ("" for no value) or date bucket */
	readonly id: string
	readonly label: string
	/** the aggregate over the group's records; null when there's nothing to say (an average of nothing) */
	readonly value: number | null
	readonly records: number
}

export interface RecordChartSeries {
	readonly id: string
	readonly label: string
	/** one value per category, in the categories' order */
	readonly values: ReadonlyArray<number | null>
}

export interface RecordChartData {
	readonly config: RecordChartConfig
	readonly categories: ReadonlyArray<RecordChartCategory>
	/** one series, or one per stack value */
	readonly series: ReadonlyArray<RecordChartSeries>
	/** the aggregate over every record given: the number chart's figure */
	readonly total: number | null
	readonly records: number
	/** what the values are: "Count", "Sum of ARR" */
	readonly measure: string
}

export interface ChartWords {
	readonly locale?: string | undefined
	/** the group of records with no value; a property's own `empty` words win */
	readonly noValue?: string | undefined
	readonly checked?: string | undefined
	readonly unchecked?: string | undefined
}

const MOST_SERIES = 8
/** Past this many buckets, a date axis shows only the buckets that hold records. */
const MOST_FILLED = 400
const DAY = 86_400_000

const pad = (n: number) => String(n).padStart(2, "0")
const dayId = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`

/** The id a date's bucket sorts by: "2026", "2026-03", or the day (a week's Monday). */
export const bucketId = (iso: string, bucket: DateBucket): string | null => {
	const m = /^(\d{4})-(\d{2})-(\d{2})/u.exec(iso)
	if (m === null) return null
	const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
	if (Number.isNaN(date.getTime())) return null
	if (bucket === "year") return String(date.getUTCFullYear())
	if (bucket === "month") return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`
	if (bucket === "week") return dayId(new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY))
	return dayId(date)
}

/** How a bucket reads, in the locale: "2026", "Mar 2026", "Mar 2", "Mar 2, 2026". */
export const bucketLabel = (id: string, bucket: DateBucket, locale?: string): string => {
	if (bucket === "year") return id
	const date = new Date(`${id.length === 7 ? `${id}-01` : id}T00:00:00Z`)
	if (Number.isNaN(date.getTime())) return id
	const options: Intl.DateTimeFormatOptions =
		bucket === "month" ? { month: "short", year: "numeric" } : { month: "short", day: "numeric", year: "numeric" }
	return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(date)
}

const nextBucket = (id: string, bucket: DateBucket): string => {
	if (bucket === "year") return String(Number(id) + 1)
	if (bucket === "month") {
		const [y, m] = id.split("-").map(Number) as [number, number]
		return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`
	}
	return dayId(new Date(new Date(`${id}T00:00:00Z`).getTime() + (bucket === "week" ? 7 : 1) * DAY))
}

interface Group {
	readonly id: string
	readonly label: string
	readonly order: number
}

const NONE_ORDER = Number.MAX_SAFE_INTEGER

/** The groups a record falls in: one for most properties, each choice of a multi-select, "no value" for none. */
const groupsOf = (item: Item, property: Property, bucket: DateBucket, words: ChartWords): ReadonlyArray<Group> => {
	const raw = readValue(item, property.key)
	const kind = valueKind(property)
	if (kind === "checkbox") {
		return raw === true ? [{ id: "true", label: words.checked ?? "Checked", order: 0 }] : [{ id: "false", label: words.unchecked ?? "Unchecked", order: 1 }]
	}
	if (isEmpty(raw)) return [{ id: "", label: property.empty ?? words.noValue ?? "No value", order: NONE_ORDER }]
	const option = (value: string): Group => {
		const at = property.options?.findIndex((o) => o.value === value) ?? -1
		return { id: value, label: at < 0 ? value : property.options![at]!.label, order: at < 0 ? 10_000 : at }
	}
	if (kind === "date") {
		const id = typeof raw === "string" ? bucketId(raw, bucket) : null
		return id === null ? [{ id: "", label: words.noValue ?? "No value", order: NONE_ORDER }] : [{ id, label: bucketLabel(id, bucket, words.locale), order: 0 }]
	}
	if (Array.isArray(raw)) return raw.map(option)
	return [option(String(raw))]
}

const numberOf = (v: Value): number | null => {
	if (typeof v === "number" && Number.isFinite(v)) return v
	if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v)
	return null
}

/** An aggregate over some records: null when it has nothing to say (an average of no numbers). */
export const aggregateOf = (aggregate: ChartAggregate, property: Property | undefined, items: ReadonlyArray<Item>): number | null => {
	if (aggregate === "count") return items.length
	if (property === undefined) return null
	const values = items.map((i) => readValue(i, property.key))
	const filled = values.filter((v) => !isEmpty(v) && v !== false)
	if (aggregate === "count_values") return filled.length
	if (aggregate === "count_unique") return new Set(filled.flatMap((v) => (Array.isArray(v) ? v : [String(v)]))).size
	const numbers = values.flatMap((v) => {
		const n = numberOf(v)
		return n === null ? [] : [n]
	})
	if (numbers.length === 0) return aggregate === "sum" ? 0 : null
	switch (aggregate) {
		case "sum":
			return numbers.reduce((a, b) => a + b, 0)
		case "average":
			return numbers.reduce((a, b) => a + b, 0) / numbers.length
		case "median": {
			const sorted = [...numbers].sort((a, b) => a - b)
			const mid = Math.floor(sorted.length / 2)
			return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!
		}
		case "min":
			return Math.min(...numbers)
		case "max":
			return Math.max(...numbers)
		case "range":
			return Math.max(...numbers) - Math.min(...numbers)
	}
}

/** What the values are: "Count", "Sum of ARR". */
export const measureOf = (config: RecordChartConfig, property: Property | undefined) =>
	config.aggregate === "count" || property === undefined ? aggregateLabels[config.aggregate] : `${aggregateLabels[config.aggregate]} of ${property.label}`

/** What a chart draws for these records (the ones the view's filter lets through). */
export const computeChart = (
	input: RecordChartConfig,
	items: ReadonlyArray<Item>,
	properties: ReadonlyArray<Property>,
	words: ChartWords = {},
): RecordChartData => {
	const config = settleChart(input, properties)
	const bucket = config.bucket ?? "month"
	const field = properties.find((p) => p.key === config.field)
	const total = aggregateOf(config.aggregate, field, items)
	const measure = measureOf(config, field)
	const by = properties.find((p) => p.key === config.groupBy)
	if (config.kind === "number" || by === undefined) {
		return { config, categories: [{ id: "all", label: measure, value: total, records: items.length }], series: [{ id: "value", label: measure, values: [total] }], total, records: items.length, measure }
	}
	const kind = valueKind(by)
	const cells = new Map<string, { group: Group; items: Array<Item> }>()
	for (const item of items) {
		for (const g of groupsOf(item, by, bucket, words)) {
			const cell = cells.get(g.id)
			if (cell === undefined) cells.set(g.id, { group: g, items: [item] })
			else cell.items.push(item)
		}
	}
	// choices read in their own order, dates and numbers ascending, the rest by name; no value last
	const compare = (a: Group, b: Group) => {
		if (a.order === NONE_ORDER || b.order === NONE_ORDER) return a.order - b.order
		if (kind === "date") return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
		if (kind === "number" || kind === "rating") return Number(a.id) - Number(b.id)
		return a.order - b.order || a.label.localeCompare(b.label, words.locale)
	}
	let ordered = [...cells.values()].map((c) => c.group)
	// every choice shows, even with no records, so a pipeline reads left to right
	if (kind === "select" || kind === "multiSelect") {
		const have = new Set(ordered.map((g) => g.id))
		ordered = [...ordered, ...(by.options ?? []).flatMap((o, order) => (have.has(o.value) ? [] : [{ id: o.value, label: o.label, order }]))]
	}
	ordered.sort(compare)
	// a date axis fills the buckets between the first and the last, so gaps read as zero
	if (kind === "date") {
		const dated = ordered.filter((g) => g.order !== NONE_ORDER)
		const first = dated[0]
		const last = dated.at(-1)
		if (first !== undefined && last !== undefined) {
			const filled: Array<Group> = []
			for (let at = first.id, n = 0; at <= last.id && n <= MOST_FILLED; at = nextBucket(at, bucket), n++) {
				filled.push({ id: at, label: bucketLabel(at, bucket, words.locale), order: 0 })
			}
			if (filled.length <= MOST_FILLED) ordered = [...filled, ...ordered.filter((g) => g.order === NONE_ORDER)]
		}
	}
	if (config.hideEmpty === true) ordered = ordered.filter((g) => g.order !== NONE_ORDER)
	const rowsOf = (g: Group) => cells.get(g.id)?.items ?? []
	let pairs = ordered.map((g) => ({ g, c: { id: g.id, label: g.label, value: aggregateOf(config.aggregate, field, rowsOf(g)), records: rowsOf(g).length } }))
	const sort = config.sort ?? "natural"
	if (sort !== "natural") {
		const none = pairs.filter((p) => p.g.order === NONE_ORDER)
		const rest = pairs.filter((p) => p.g.order !== NONE_ORDER)
		if (sort === "reversed") rest.reverse()
		else {
			const dir = sort === "value-asc" ? 1 : -1
			rest.sort((a, b) => dir * ((a.c.value ?? -Infinity) - (b.c.value ?? -Infinity)))
		}
		pairs = [...rest, ...none]
	}
	const categories = pairs.map((p) => p.c)
	const stack = config.kind === "donut" ? undefined : properties.find((p) => p.key === config.stackBy)
	if (stack === undefined) {
		return { config, categories, series: [{ id: "value", label: measure, values: categories.map((c) => c.value) }], total, records: items.length, measure }
	}
	// one series per stack value, in that property's order; past eight, colors can't be told apart
	const subs = new Map<string, Group>()
	for (const { g } of pairs) for (const item of rowsOf(g)) for (const s of groupsOf(item, stack, bucket, words)) subs.set(s.id, s)
	const sub = [...subs.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, words.locale)).slice(0, MOST_SERIES)
	const counts = config.aggregate === "count" || config.aggregate === "sum" || config.aggregate === "count_values" || config.aggregate === "count_unique"
	return {
		config,
		categories,
		series: sub.map((s) => ({
			id: s.id === "" ? "none" : s.id,
			label: s.label,
			values: pairs.map(({ g }) => {
				const rows = rowsOf(g).filter((i) => groupsOf(i, stack, bucket, words).some((x) => x.id === s.id))
				// an empty segment is zero for counts and sums, nothing for the rest
				return rows.length === 0 && !counts ? null : aggregateOf(config.aggregate, field, rows)
			}),
		})),
		total,
		records: items.length,
		measure,
	}
}

// ---- for the chart components ------------------------------------------------------------------

/** The data as a bar or line chart's series, a category per point. */
export const chartSeriesOf = (data: RecordChartData): ReadonlyArray<ChartSeries> =>
	data.series.map((s) => ({ id: s.id, label: s.label, points: data.categories.map((c, i) => ({ x: c.label, y: s.values[i] ?? null })) }))

/** The data as a donut's slices: categories with a value above zero. */
export const chartSlicesOf = (data: RecordChartData): ReadonlyArray<ChartDatum> =>
	data.categories.flatMap((c) => (c.value === null || c.value <= 0 ? [] : [{ id: c.id === "" ? "none" : c.id, label: c.label, value: c.value }]))

/** How the values read: the aggregated property's currency or percent; counts are plain numbers. */
export const chartFormatOf = (data: RecordChartData, properties: ReadonlyArray<Property>): ChartFormat => {
	if (data.config.aggregate === "count" || data.config.aggregate.startsWith("count_")) return { style: "number", digits: 0 }
	const format = properties.find((p) => p.key === data.config.field)?.format
	if (format?.style === "currency") return { style: "currency", currency: format.currency ?? "USD", ...(format.decimals === undefined ? {} : { digits: format.decimals }) }
	if (format?.style === "percent") return { style: "percent" }
	return { style: "number", ...(format?.decimals === undefined ? {} : { digits: format.decimals }) }
}
