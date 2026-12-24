import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Chart } from "../charts/Chart.ts"
import { ChartDatum, ChartFormat, ChartSeries, ChartStatus } from "../charts/Data.ts"
import { PieChart } from "../charts/PieChart.ts"
import { Stat } from "../charts/Stat.ts"
import { SegmentedControl } from "../SegmentedControl.ts"
import { sx } from "../Sx.ts"
import { color, corner, font, space, stroke, tracking, weight, typography, family } from "../tokens.stylex.ts"
import { only } from "../Emit.ts"
import { localeOf, localeSource } from "../Locale.ts"

// A business overview: key numbers, recurring revenue by source, customers by plan and support load.
// One range control above everything scopes every card, so the numbers always agree. The app owns
// the range and the data; while new data loads, each card keeps the last one, dimmed.

export const DashboardRange = /* @__PURE__ */ Schema.Literals(["quarter", "half", "year"])
export type DashboardRange = typeof DashboardRange.Type

export const DashboardKpi = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	value: Schema.NullOr(Schema.Number),
	format: Schema.optional(ChartFormat),
	/** the change as a fraction, against `period` */
	change: Schema.optional(Schema.Number),
	period: Schema.optional(Schema.String),
	good: Schema.optional(Schema.Literals(["up", "down", "neither"])),
	trend: Schema.optional(Schema.Array(Schema.NullOr(Schema.Number))),
})
export type DashboardKpi = typeof DashboardKpi.Type

export const DashboardProps = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	range: DashboardRange,
	kpis: Schema.Array(DashboardKpi),
	revenue: Schema.Array(ChartSeries),
	plans: Schema.Array(ChartDatum),
	tickets: Schema.Array(ChartSeries),
	status: Schema.optional(ChartStatus),
	locale: Schema.optional(Schema.String),
})
export type DashboardProps = typeof DashboardProps.Type

const DashboardMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedRange: { range: DashboardRange },
	RetriedChart: {},
	SelectedRevenueMonth: { x: Schema.Union([Schema.String, Schema.Number]) },
	SelectedPlan: { id: Schema.String },
})

export const DashboardEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedRange: { range: DashboardRange },
	RequestedRetry: {},
	/** a month on the revenue chart was clicked: open its report */
	RequestedSelectMonth: { x: Schema.Union([Schema.String, Schema.Number]) },
	/** a plan on the donut was clicked: filter customers by it */
	RequestedSelectPlan: { id: Schema.String },
})
export type DashboardEvents = typeof DashboardEvents.Type

const ranges: ReadonlyArray<{ readonly value: DashboardRange; readonly label: string }> = [
	{ value: "quarter", label: "Quarter" },
	{ value: "half", label: "Half year" },
	{ value: "year", label: "Year" },
]

const styles = stylex.create({
	root: {
		containerType: "inline-size",
		display: "grid",
		gap: space.lg,
		inlineSize: "100%",
		boxSizing: "border-box",
		minWidth: 0,
		padding: { default: space.lg, "@container (min-width: 720px)": space.xxl },
		color: color.fg,
		fontFamily: family.sans,
	},
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: tracking.display },
	// the whole row on a phone, so no range name is cut short
	range: { flexGrow: { default: 1, "@container (min-width: 560px)": 0 }, flexBasis: { default: "100%", "@container (min-width: 560px)": "20rem" } },
	// four across, or two, never three and one left over
	kpis: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 400px) and (max-width: 819.98px)": "repeat(2, minmax(0, 1fr))", "@container (min-width: 820px)": "repeat(4, minmax(0, 1fr))" },
		gap: space.lg,
	},
	grid: {
		display: "grid",
		gap: space.lg,
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 900px)": "minmax(0, 2fr) minmax(0, 1fr)" },
	},
	card: {
		display: "grid",
		alignContent: "start",
		gap: space.lg,
		minWidth: 0,
		padding: space.xl,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	wide: { gridColumn: { default: "auto", "@container (min-width: 900px)": "1 / -1" } },
	cardHead: { display: "grid", gap: space.xxs },
	cardTitle: { margin: 0, fontSize: font.base, fontFamily: typography.cardTitleFamily, fontWeight: typography.cardTitleWeight, letterSpacing: typography.cardTitleTracking },
	cardNote: { margin: 0, fontSize: font.sm, color: color.muted },
})

/** A titled card; its builder takes the chart as children. */
const Card = <M>(h: Html.H<M>, id: string, title: string, note: string, wide = false) =>
	h.section.attrs({ "aria-labelledby": id, ...sx(styles.card, wide && styles.wide) }).children(
		h.header.attrs(sx(styles.cardHead)).children(h.h2.attrs({ id, ...sx(styles.cardTitle) }).children(title), h.p.attrs(sx(styles.cardNote)).children(note)),
	)

const rangeText: Record<DashboardRange, string> = { quarter: "Last 3 months", half: "Last 6 months", year: "Last 12 months" }

export const Dashboard = /* @__PURE__ */ Html.component({
	name: "Dashboard",
	props: DashboardProps,
	model: Schema.Null,
	message: DashboardMessage,
	events: DashboardEvents,
	reads: { locale: localeSource },
}).make({
	init: () => null,
	update: {
		PickedRange: ($, { range }) => (range === $.props.range ? $.model : $.emit(DashboardEvents.RequestedRange({ range }))),
		RetriedChart: ($) => $.emit(DashboardEvents.RequestedRetry()),
		SelectedRevenueMonth: ($, { x }) => $.emit(DashboardEvents.RequestedSelectMonth({ x })),
		SelectedPlan: ($, { id }) => $.emit(DashboardEvents.RequestedSelectPlan({ id })),
	},
	view: (h) => {
		const props = h.props
		const status = props.status ?? "ready"
		const locale = localeOf(h, props.locale)
		const span = rangeText[props.range]
		const usd = { style: "currency", currency: "USD", digits: 0 } as const
		return h.div.attrs(sx(styles.root)).children(
			h.header.attrs(sx(styles.head)).children(
				h.h1.attrs(sx(styles.title)).children(props.title),
				SegmentedControl(h, {
					label: "Range",
					value: props.range,
					options: ranges,
					fullWidth: true,
					style: styles.range,
					onChange: (value) => DashboardMessage.PickedRange({ range: Schema.is(DashboardRange)(value) ? value : "quarter" }),
				}),
			),
			h.div.attrs(sx(styles.kpis)).children(
				...props.kpis.map((kpi) =>
					h.div.key(kpi.id).children(
						Stat(h, {
							label: kpi.label,
							value: kpi.value,
							format: kpi.format,
							change: kpi.change === undefined ? undefined : { value: kpi.change, period: kpi.period ?? "" },
							good: kpi.good,
							trend: kpi.trend,
							loading: status === "loading",
							locale,
						}),
					),
				),
			),
			h.div.attrs(sx(styles.grid)).children(
				Card(h, "dashboard-revenue", "Recurring revenue", `By source · ${span}`).children(
					Chart(h, {
						key: "revenue",
						props: { type: "area", stacked: "stacked", label: `Recurring revenue by source, ${span.toLowerCase()}`, series: props.revenue, x: { kind: "time", unit: "month" }, format: usd, status, locale, height: 240 },
						onEmit: only({
							RequestedSelect: ({ x }) => DashboardMessage.SelectedRevenueMonth({ x }),
							RequestedRetry: () => DashboardMessage.RetriedChart(),
						}),
					}),
				),
				Card(h, "dashboard-plans", "Customers by plan", "Active today").children(
					PieChart(h, {
						props: { label: "Active customers by plan", data: props.plans, center: "customers", size: 168, status, locale },
						onEmit: only({
							RequestedSelect: ({ id }) => DashboardMessage.SelectedPlan({ id }),
							RequestedRetry: () => DashboardMessage.RetriedChart(),
						}),
					}),
				),
				Card(h, "dashboard-tickets", "Support tickets", "By status, last 7 days", true).children(
					Chart(h, {
						key: "tickets",
						props: { type: "bar", stacked: "stacked", label: "Support tickets by status, last 7 days", series: props.tickets, status, locale, height: 200 },
						onEmit: only({ RequestedRetry: () => DashboardMessage.RetriedChart() }),
					}),
				),
			),
		)
	},
})
