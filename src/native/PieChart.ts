import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { ChartDatum, ChartFormat, ChartStatus } from "../charts/Data.ts"
import { formatShort, formatValue } from "../charts/Format.ts"
import { arc, pieSlices, seriesColor, sliceAngles } from "../charts/Shapes.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { frameLabels } from "../locale/en/frame.ts"
import { pieChartLabels } from "../locale/en/pieChart.ts"
import { Button } from "./Button.ts"
import { swatchStyle } from "./Chart.ts"
import { Drawing, Shape } from "./Icon.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

const { t } = labels({ ...pieChartLabels, ...frameLabels })

// Donut Chart on a phone: shares of one total, the total in the middle. The slices are listed under
// it with their shares; with `onSelect` each row is a button, and the middle reads the one chosen.
// Past eight slices the smallest fold into "Other", as in the browser.
//
//   PieChart(h, { label: "Customers by plan", data, center: "customers", active: model.plan,
//     onSelect: (id) => Message.Picked({ id }) })

export interface PieChartOptions<M> {
	readonly label: string
	readonly data: ReadonlyArray<ChartDatum>
	readonly format?: ChartFormat | undefined
	/** what the total counts, under it in the middle: "customers" */
	readonly center?: string | undefined
	/** false draws a full pie, without a hole or the total */
	readonly donut?: boolean | undefined
	/** the chart's size in points; 180 by default */
	readonly size?: number | undefined
	/** slice ids to hide */
	readonly hidden?: ReadonlyArray<string> | undefined
	readonly status?: ChartStatus | undefined
	readonly error?: string | undefined
	readonly empty?: string | undefined
	readonly locale?: string | undefined
	/** the slice read in the middle; the total when none */
	readonly active?: string | null | undefined
	/** makes each slice's row a button that reads it */
	readonly onSelect?: ((id: string) => M) | undefined
	/** shows Retry when the chart couldn't load */
	readonly onRetry?: M | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.lg, alignSelf: "stretch", alignItems: "center" },
	figure: { position: "relative", alignItems: "center", justifyContent: "center" },
	middle: { position: "absolute", top: 0, bottom: 0, start: 0, end: 0, alignItems: "center", justifyContent: "center", paddingHorizontal: t.space.xl },
	value: { ...t.type.pageTitle, color: t.color.fg, fontVariant: ["tabular-nums"] },
	caption: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted, textAlign: "center" },
	list: { alignSelf: "stretch" },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, paddingHorizontal: t.space.xs, borderRadius: t.corner.control },
	rowActive: { backgroundColor: t.color.selected },
	rowPressed: { backgroundColor: t.color.hover },
	rowOff: { opacity: 0.45 },
	rowLabel: { ...t.type.body, flex: 1, color: t.color.fg },
	rowValue: { ...t.type.body, color: t.color.muted, fontVariant: ["tabular-nums"] },
	state: { alignItems: "center", justifyContent: "center", gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card },
	stateText: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted, textAlign: "center" },
	stateDanger: { ...t.type.control, color: t.color.danger, textAlign: "center" },
} as const))

/** Shares of one total as a donut, the total in the middle and the slices listed under it. */
export const PieChart = <M>(h: Native.H<M>, options: PieChartOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const size = options.size ?? 180
	const locale = options.locale ?? localeRead(h)?.locale
	const status = options.status ?? "ready"
	const root = h.view.style(s.root).prop("testID", options.testID)
	const placeholder = { ...s.state, width: size, height: size, backgroundColor: theme.color.raised }
	if (status === "loading") return root.children(h.view.style({ ...placeholder, borderRadius: size / 2 }).prop("role", "progressbar").prop("accessible", true).prop("accessibilityLabel", t(h, "frame.loadingChart")))
	if (status === "error") {
		return root.children(
			h.view.style({ ...placeholder, width: "100%" }).prop("accessibilityLiveRegion", "polite").children(
				h.text.style(s.stateDanger).children(t(h, "frame.couldnTLoadThis")),
				options.error === undefined ? null : h.text.style(s.stateText).children(options.error),
				options.onRetry === undefined ? null : Button(h, { label: t(h, "frame.retry"), onPress: options.onRetry, size: "sm" }),
			),
		)
	}
	const hidden = options.hidden ?? []
	const slices = pieSlices(options.data)
	const shown = slices.filter((d) => !hidden.includes(d.id) && d.value > 0)
	const total = shown.reduce((sum, d) => sum + d.value, 0)
	if (slices.every((d) => d.value <= 0)) return root.children(h.view.style({ ...placeholder, width: "100%" }).children(h.text.style(s.stateText).children(options.empty ?? t(h, "pieChart.nothingToShowYet"))))
	const share = (v: number) => formatValue(total === 0 ? 0 : v / total, { style: "percent", digits: total > 0 && v / total < 0.01 ? 1 : 0 }, locale)
	const active = shown.find((d) => d.id === options.active)
	const donut = options.donut !== false
	const r = size / 2
	const inner = donut ? r * 0.64 : 0
	const angles = sliceAngles(shown.map((d) => d.value))
	const paths = shown.map((d, k) => {
		const [a0, a1] = angles[k] ?? [0, 0]
		if (a1 - a0 <= 0) return null
		const lifted = active?.id === d.id
		return Shape(h, {
			key: d.id,
			d: arc(r, r, lifted ? r : r - 3, inner, a0, a1),
			fill: seriesColor(d.color, d.index, theme.scheme, theme.color.accent),
			fillOpacity: active === undefined || lifted ? 1 : 0.4,
			stroke: theme.color.panel,
			strokeWidth: 2,
		})
	})
	const middle = !donut
		? null
		: h.view.style(s.middle).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
			h.text.style(s.value).prop("numberOfLines", 1).prop("adjustsFontSizeToFit", true).children(formatShort(active?.value ?? total, options.format, locale)),
			h.text.style(s.caption).prop("numberOfLines", 2).children(active === undefined ? (options.center ?? t(h, "pieChart.total")) : `${active.label} · ${share(active.value)}`),
		)
	const figure = h.view
		.style({ ...s.figure, width: size, height: size })
		.prop("accessible", true)
		.prop("role", "img")
		.prop("accessibilityLabel", `${options.label}. ${t(h, "frame.total")} ${formatValue(total, options.format, locale)}.`)
		.children(Drawing(h, { width: size, height: size }, paths), middle)
	const onSelect = options.onSelect
	const rows = slices.map((d) => {
		const off = hidden.includes(d.id)
		const value = off ? "" : `${formatValue(d.value, options.format, locale)} · ${share(d.value)}`
		const inner = [
			h.view.style(swatchStyle(theme, seriesColor(d.color, d.index, theme.scheme, theme.color.accent), "box")),
			h.text.style(s.rowLabel).prop("numberOfLines", 1).children(d.label),
			h.text.style(s.rowValue).children(value),
		]
		const style = { ...s.row, ...(active?.id === d.id ? s.rowActive : {}), ...(off ? s.rowOff : {}) }
		if (onSelect === undefined || off) return h.view.key(d.id).style(style).prop("accessible", true).prop("accessibilityLabel", `${d.label}, ${value}`).children(...inner)
		return Pressable(h, { onPress: onSelect(d.id), props: { ...pressFeedback(s.rowPressed) } })
			.key(d.id)
			.style(style)
			.prop("role", "button")
			.prop("accessibilityLabel", `${d.label}, ${value}`)
			.prop("accessibilityState", a11yState({ selected: active?.id === d.id }))
			.children(...inner)
	})
	return root.children(
		figure,
		h.view.style(s.list).prop("role", "list").prop("accessibilityLabel", t(h, "pieChart.labelSlices", { label: options.label })).children(...rows),
	)
}
