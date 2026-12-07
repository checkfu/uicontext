import * as Native from "@effect/ui-native/Native"
import {
	aggregateFields,
	aggregateLabels,
	bucketLabels,
	ChartAggregate,
	chartFormatOf,
	chartGroupable,
	chartKindLabels,
	chartSeriesOf,
	chartSlicesOf,
	chartSortLabels,
	computeChart,
	DateBucket,
	RecordChartKind,
	RecordChartSort,
} from "../domain/RecordChart.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { recordChartLabels } from "../locale/en/recordChart.ts"
import { configOf, groupsDates, RecordChartLogic, RecordChartMessage } from "../RecordChart.core.ts"
import { Button } from "./Button.ts"
import { Chart } from "./Chart.ts"
import { Chip } from "./Chip.ts"
import { Icon } from "./Icon.ts"
import { PieChart } from "./PieChart.ts"
import { Sheet } from "./Sheet.ts"
import { StatTile } from "./StatTile.ts"
import { Switch } from "./Switch.ts"
import { themed, themeOf } from "./Theme.ts"

export { RecordChartEvents, RecordChartProps } from "../RecordChart.core.ts"

const { t } = labels(recordChartLabels)

// A record chart on a phone: the browser's chart (../RecordChart.core.ts) with its settings in a
// sheet, each a row of choices.
//
//   RecordChart(h, { key: "chart", props: { label: "Tasks by status", properties, items, config: view.chart },
//     onEmit: { RequestedConfig: ({ config }) => Msg.ChangedChart({ config }) } })

type Msg = typeof RecordChartMessage.Type

const styles = themed((t) => ({
	root: { gap: t.space.sm, alignSelf: "stretch" },
	bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md, minHeight: 32 },
	measure: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted, flexShrink: 1 },
	section: { gap: t.space.sm, paddingBottom: t.space.lg },
	heading: { ...t.type.control, color: t.color.fg },
	wrap: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	empty: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted, paddingVertical: t.space.lg },
} as const))

export const RecordChart = /* @__PURE__ */ Native.component(RecordChartLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const locale = localeRead(h)?.locale
		const config = configOf(props)
		const data = computeChart(config, props.items, props.properties, { locale, noValue: t(h, "recordChart.noValue"), checked: t(h, "recordChart.checked"), unchecked: t(h, "recordChart.unchecked") })
		const format = chartFormatOf(data, props.properties)
		const status = props.loading === true ? "loading" : "ready"
		const empty = props.empty ?? t(h, "recordChart.noRecords")
		const groupable = props.properties.filter(chartGroupable)
		const fields = aggregateFields(config.aggregate, props.properties)

		const choices = (heading: string, value: string, options: ReadonlyArray<{ readonly value: string; readonly label: string }>, picked: (value: string) => Msg) =>
			h.view.style(s.section).prop("role", "radiogroup").prop("accessibilityLabel", heading).children(
				h.text.style(s.heading).prop("role", "heading").children(heading),
				h.view.style(s.wrap).children(options.map((o) => Chip(h, { label: o.label, selected: o.value === value, onPress: picked(o.value) }).key(o.value))),
			)

		const settings = h.view.children(
			choices(t(h, "recordChart.chart"), config.kind, RecordChartKind.literals.map((k) => ({ value: k, label: chartKindLabels[k] })), (kind) => RecordChartMessage.PickedKind({ kind })),
			config.kind !== "number" &&
				choices(t(h, "recordChart.groupBy"), config.groupBy ?? "", groupable.map((p) => ({ value: p.key, label: p.label })), (key) => RecordChartMessage.PickedGroupBy({ key })),
			config.kind !== "number" &&
				groupsDates(props, config) &&
				choices(t(h, "recordChart.datesBy"), config.bucket ?? "month", DateBucket.literals.map((b) => ({ value: b, label: bucketLabels[b] })), (bucket) => RecordChartMessage.PickedBucket({ bucket })),
			config.kind !== "number" &&
				config.kind !== "donut" &&
				choices(
					t(h, "recordChart.stackBy"),
					config.stackBy ?? "",
					[{ value: "", label: t(h, "recordChart.none") }, ...groupable.filter((p) => p.key !== config.groupBy).map((p) => ({ value: p.key, label: p.label }))],
					(key) => RecordChartMessage.PickedStackBy({ key }),
				),
			choices(t(h, "recordChart.value"), config.aggregate, ChartAggregate.literals.map((a) => ({ value: a, label: aggregateLabels[a] })), (aggregate) => RecordChartMessage.PickedAggregate({ aggregate })),
			config.aggregate !== "count" &&
				fields.length > 0 &&
				choices(t(h, "recordChart.of"), config.field ?? "", fields.map((p) => ({ value: p.key, label: p.label })), (key) => RecordChartMessage.PickedField({ key })),
			config.kind !== "number" &&
				choices(t(h, "recordChart.sort"), config.sort ?? "natural", RecordChartSort.literals.map((v) => ({ value: v, label: chartSortLabels[v] })), (sort) => RecordChartMessage.PickedSort({ sort })),
			config.kind !== "number" &&
				Switch(h, { key: "hide-empty", label: t(h, "recordChart.hideNoValue"), checked: config.hideEmpty === true, onToggle: (hide) => RecordChartMessage.ToggledHideEmpty({ hide }) }),
		)

		const plot = () => {
			if (config.kind === "number") {
				return data.records === 0 && props.loading !== true
					? h.text.style(s.empty).children(empty)
					: StatTile(h, { label: data.measure, value: data.total, format, loading: props.loading === true, locale })
			}
			if (config.kind === "donut") return PieChart(h, { label: props.label, data: chartSlicesOf(data), format, center: data.measure, status, empty, locale })
			return Chart(h, {
				type: config.kind === "line" ? "line" : "bar",
				label: props.label,
				series: chartSeriesOf(data),
				x: { kind: "category", label: groupable.find((p) => p.key === config.groupBy)?.label ?? data.measure },
				format,
				horizontal: config.kind === "hbar",
				stacked: data.series.length > 1 && config.kind !== "line" ? "stacked" : "none",
				legend: data.series.length > 1,
				height: props.height ?? 200,
				status,
				empty,
				locale,
			})
		}

		return h.view.style(s.root).prop("testID", "record-chart").children(
			h.view.style(s.bar).children(
				h.text.style(s.measure).children(data.measure),
				props.editable !== false &&
					Button(h, {
						label: t(h, "recordChart.settings"),
						iconOnly: true,
						icon: Icon(h, "settings", 16),
						emphasis: "ghost",
						size: "sm",
						onPress: RecordChartMessage.ToggledSettings({ open: true }),
						testID: "record-chart-settings",
					}),
			),
			plot(),
			props.editable !== false &&
				Sheet(h, {
					key: "chart-settings",
					open: model.settings,
					title: t(h, "recordChart.settings"),
					onOpenChange: (open) => (open ? undefined : RecordChartMessage.ToggledSettings({ open: false })),
					children: settings,
				}),
		)
	},
})
