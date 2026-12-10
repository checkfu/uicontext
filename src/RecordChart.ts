import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Chart } from "./charts/Chart.ts"
import { PieChart } from "./charts/PieChart.ts"
import { Stat } from "./charts/Stat.ts"
import {
	aggregateFields,
	aggregateLabels,
	bucketLabels,
	chartFormatOf,
	chartGroupable,
	chartKindLabels,
	chartSeriesOf,
	chartSlicesOf,
	chartSortLabels,
	computeChart,
	ChartAggregate,
	DateBucket,
	RecordChartKind,
	RecordChartSort,
} from "./domain/RecordChart.ts"
import { Select } from "./FormControls.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeOf } from "./Locale.ts"
import { recordChartLabels } from "./locale/en/recordChart.ts"
import { Popover, PopoverTrigger } from "./Popover.ts"
import { configOf, groupsDates, RecordChartEvents, RecordChartLogic, RecordChartMessage, RecordChartProps } from "./RecordChart.core.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, space, stroke } from "./tokens.stylex.ts"

const { t } = labels(recordChartLabels)

// Record chart: a view's records as bars, a line, a donut or one number. The settings sit behind a
// button above the plot; each change asks the app to keep it on the view.
//
//   RecordChart(h, { props: { label: "Tasks by status", properties, items, config: view.chart },
//     onEmit: only({ RequestedConfig: ({ config }) => Msg.ChangedChart({ config }) }) })

export { RecordChartEvents, RecordChartProps }

type RecordChartMessage = typeof RecordChartMessage.Type

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, minWidth: 0 },
	bar: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: 28 },
	measure: { margin: 0, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	settings: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	panel: { display: "grid", gap: space.md, inlineSize: 260, padding: space.md },
	row: { display: "grid", gap: space.xs, fontSize: font.sm, color: color.muted },
	check: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.fg },
	stat: { maxInlineSize: 320 },
})

const icon = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({ viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", stroke: "currentColor", "stroke-width": "1.4", "stroke-linecap": "round", "aria-hidden": "true", ...sx(iconStroke.w140) })
		.children(h.path.attrs({ d: "M2.5 4.5h7M12 4.5h1.5M2.5 11.5h2M7 11.5h6.5M10.5 3v3M5.5 10v3" }))

export const RecordChart = /* @__PURE__ */ Html.component(RecordChartLogic).make({
	view: (h, model) => {
		const props = h.props
		const locale = localeOf(h, undefined)
		const config = configOf(props)
		const data = computeChart(config, props.items, props.properties, { locale, noValue: t(h, "recordChart.noValue"), checked: t(h, "recordChart.checked"), unchecked: t(h, "recordChart.unchecked") })
		const format = chartFormatOf(data, props.properties)
		const status = props.loading === true ? "loading" : "ready"
		const empty = props.empty ?? t(h, "recordChart.noRecords")
		const height = props.height ?? 240
		const groupable = props.properties.filter(chartGroupable)
		const menuId = h.id("record-chart-settings")

		const select = (label: string, value: string, options: ReadonlyArray<{ readonly value: string; readonly label: string }>, picked: (value: string) => RecordChartMessage) =>
			h.label.attrs(sx(styles.row)).children(
				label,
				Select(h, { size: "sm" })
					.value(value)
					.on("change", ({ value }) => picked(value))
					.children(...options.map((o) => h.option.key(o.value).attrs({ value: o.value }).children(o.label))),
			)
		const none = { value: "", label: t(h, "recordChart.none") }
		const fields = aggregateFields(config.aggregate, props.properties)

		const settings =
			props.editable !== false &&
			h.div.children(
				PopoverTrigger(h, { target: menuId, style: styles.settings })
					.attrs({ "aria-label": t(h, "recordChart.settings"), "aria-haspopup": "dialog", "aria-expanded": `${model.settings}` })
					.children(icon(h), t(h, "recordChart.chart")),
				Popover(h, {
					id: menuId,
					open: model.settings,
					onOpenChange: (open) => RecordChartMessage.ToggledSettings({ open }),
					side: "bottom", align: "end",
					label: t(h, "recordChart.settings"),
					children: h.div.attrs(sx(styles.panel)).children(
						select(t(h, "recordChart.chart"), config.kind, RecordChartKind.literals.map((k) => ({ value: k, label: chartKindLabels[k] })), (kind) => RecordChartMessage.PickedKind({ kind })),
						config.kind !== "number" &&
							select(t(h, "recordChart.groupBy"), config.groupBy ?? "", groupable.map((p) => ({ value: p.key, label: p.label })), (key) => RecordChartMessage.PickedGroupBy({ key })),
						config.kind !== "number" &&
							groupsDates(props, config) &&
							select(t(h, "recordChart.datesBy"), config.bucket ?? "month", DateBucket.literals.map((b) => ({ value: b, label: bucketLabels[b] })), (bucket) => RecordChartMessage.PickedBucket({ bucket })),
						config.kind !== "number" &&
							config.kind !== "donut" &&
							select(
								t(h, "recordChart.stackBy"),
								config.stackBy ?? "",
								[none, ...groupable.filter((p) => p.key !== config.groupBy).map((p) => ({ value: p.key, label: p.label }))],
								(key) => RecordChartMessage.PickedStackBy({ key }),
							),
						select(t(h, "recordChart.value"), config.aggregate, ChartAggregate.literals.map((a) => ({ value: a, label: aggregateLabels[a] })), (aggregate) => RecordChartMessage.PickedAggregate({ aggregate })),
						config.aggregate !== "count" &&
							fields.length > 0 &&
							select(t(h, "recordChart.of"), config.field ?? "", fields.map((p) => ({ value: p.key, label: p.label })), (key) => RecordChartMessage.PickedField({ key })),
						config.kind !== "number" &&
							select(t(h, "recordChart.sort"), config.sort ?? "natural", RecordChartSort.literals.map((s) => ({ value: s, label: chartSortLabels[s] })), (sort) => RecordChartMessage.PickedSort({ sort })),
						config.kind !== "number" &&
							h.label.attrs(sx(styles.check)).children(
								h.input
									.attrs({ type: "checkbox" })
									.checked(config.hideEmpty === true)
									.on("change", ({ checked }) => RecordChartMessage.ToggledHideEmpty({ hide: checked })),
								t(h, "recordChart.hideNoValue"),
							),
					),
				}),
			)

		const plot = () => {
			if (config.kind === "number") {
				return h.div.attrs(sx(styles.stat)).children(Stat(h, { label: data.measure, value: data.total, format, loading: props.loading === true, ...(locale === undefined ? {} : { locale }) }))
			}
			if (config.kind === "donut") {
				return PieChart(h, {
					key: "donut",
					props: { label: props.label, data: chartSlicesOf(data), format, center: data.measure, status, empty, ...(locale === undefined ? {} : { locale }) },
				})
			}
			return Chart(h, {
				key: config.kind,
				props: {
					type: config.kind === "line" ? "line" : "bar",
					label: props.label,
					series: chartSeriesOf(data),
					x: { kind: "category", label: groupable.find((p) => p.key === config.groupBy)?.label ?? data.measure },
					format,
					horizontal: config.kind === "hbar",
					stacked: data.series.length > 1 && config.kind !== "line" ? "stacked" : "none",
					legend: data.series.length > 1,
					height,
					status,
					empty,
					...(locale === undefined ? {} : { locale }),
				},
			})
		}

		return h.div.attrs({ "aria-label": props.label, role: "group", ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.bar)).children(h.p.attrs(sx(styles.measure)).children(data.measure), settings),
			data.records === 0 && props.loading !== true && config.kind === "number" ? h.p.attrs(sx(styles.measure)).children(empty) : plot(),
		)
	},
})
