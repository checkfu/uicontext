import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { ChartFormat } from "../../../../charts/Data.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { Button } from "../../../../native/Button.ts"
import { Chart } from "../../../../native/Chart.ts"
import { layoutOf, layoutSource, pageWidth } from "../../../../native/Layout.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { StatTile } from "../../../../native/StatTile.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { TileRow } from "../../../../native/TileRow.ts"
import { changeOf, type Figure, isPeriod, type Period, periods, salesPeriod } from "../../domain/Sales.ts"
import { count, moneyExact } from "../../domain/Shop.ts"
import { GetDashboard } from "../../queries/GetDashboard.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { StoreRoute } from "../../routes.ts"
import { Tile } from "./Bits.ts"

// How the shop is doing, on a phone: the browser's four numbers against as many days before, sales,
// orders and conversion by day, then what needs doing and what sells. A tap on a product opens it.

const DashboardMessage = UiSchema.TaggedEnum({
	PickedPeriod: { days: Schema.String },
	PressedFulfill: {},
	PressedProduct: { id: Schema.String },
	PressedProducts: {},
	PressedRetry: {},
})
type DashboardMessage = typeof DashboardMessage.Type

const usd: ChartFormat = { style: "currency", currency: "USD", digits: 0 }

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	column: { padding: t.space.lg, gap: t.space.lg, paddingBottom: 0, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	// the large title sits right under the bar, with no padding over it
	under: { paddingTop: 0 },
	todo: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.warning, backgroundColor: t.color.panel },
	todoText: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	title: { ...t.type.cardTitle, color: t.color.fg },
	muted: { ...t.type.meta, color: t.color.muted },
	item: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingVertical: t.space.xs },
	itemPressed: { opacity: 0.6 },
	itemText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	itemTitle: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	value: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	low: { ...t.type.body, color: t.color.warning, fontWeight: t.weight.semibold, fontVariant: ["tabular-nums"] },
	out: { color: t.color.danger },
	more: { alignItems: "flex-start" },
} as const))

export const AdminDashboardScreen = Native.component({
	name: "AdminDashboardScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ days: Schema.Literals(["7", "14", "30"]) }),
	message: DashboardMessage,
	reads: { theme: themeSource, layout: layoutSource },
	queries: { dashboard: { query: GetDashboard, args: () => ({}) } },
}).make({
	init: () => ({ days: "14" as Period }),
	update: {
		PickedPeriod: ($, { days }) => (isPeriod(days) ? $.evolve({ days }) : $.model),
		PressedFulfill: ($) => $.run(Router.push(StoreRoute, StoreRoute.Orders({ search: { page: 1, status: "unfulfilled" } })).pipe(Command.asNoop)),
		PressedProduct: ($, { id }) => $.run(Router.push(StoreRoute, StoreRoute.ProductEditor({ params: { id } })).pipe(Command.asNoop)),
		PressedProducts: ($) => $.run(Router.push(StoreRoute, StoreRoute.Products()).pipe(Command.asNoop)),
		PressedRetry: ($) => $.run(ReloadStore.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = localeRead(h)?.locale ?? "en-US"
		const result = h.queries.dashboard
		const picker = SegmentedControl(h, { label: "Period", fullWidth: true, value: model.days, options: periods, onChange: (days) => DashboardMessage.PickedPeriod({ days }), testID: "dashboard-period" })
		const titled = h.props.page
		const page = (children: ReadonlyArray<Native.NoTextInput<DashboardMessage, unknown> | null | false>) =>
			h.view.style(s.screen).children(h.scroll.style(s.scroll).contentContainerStyle(s.content).prop("testID", "dashboard").pipe(pageScroll(h, titled)).children(
				LargeTitle(h, titled),
				h.view.style(drawsLargeTitle(h, titled) ? { ...s.column, ...s.under } : s.column).children(picker, ...children),
			))
		if (AsyncResult.isFailure(result)) return page([QueryView(h, result, { label: "Loading the dashboard", retry: DashboardMessage.PressedRetry(), ready: () => null })])
		const data = AsyncResult.isSuccess(result) ? result.value : undefined
		const loading = data === undefined
		const n = Number(model.days)
		const p = salesPeriod(data, n)
		const width = Math.min(pageWidth(layoutOf(h), theme.density.sidebar), theme.density.prose) - theme.space.lg * 2
		const chartWidth = width - theme.space.lg * 2 - 2
		const status = loading ? "loading" as const : "ready" as const
		const stat = (label: string, f: Figure, format?: ChartFormat, kind: "percent" | "absolute" = "percent") => {
			const c = changeOf(f, kind)
			return StatTile(h, { label, value: f.now, loading, locale, trend: f.trend, ...(format === undefined ? {} : { format }), ...(c === undefined ? {} : { change: { value: c, period: "", as: kind } }) })
		}
		const card = (key: string, title: string, ...body: ReadonlyArray<Native.NoTextInput<DashboardMessage, unknown> | false>) =>
			h.view.key(key).style(s.card).children(h.text.style(s.title).prop("role", "heading").children(title), ...body)
		const chart = (type: "area" | "bar" | "line", label: string, points: ReadonlyArray<{ x: string; y: number | null }>, empty: string, format?: ChartFormat) =>
			Chart(h, { type, label, series: [{ id: label, label, points }], x: { kind: "time", unit: "day" }, status, width: chartWidth, height: 180, legend: false, empty, locale, ...(format === undefined ? {} : { format }) })
		const product = (key: string, id: string, label: string, children: ReadonlyArray<Native.NoTextInput<DashboardMessage, unknown>>) =>
			Pressable(h, { onPress: DashboardMessage.PressedProduct({ id }), props: { ...pressFeedback(s.itemPressed) } })
				.key(key).style(s.item).prop("role", "link").prop("accessibilityLabel", label).children(...children)

		return page([
			data !== undefined && data.toFulfill > 0 && h.view.key("todo").style(s.todo).children(
				h.text.style(s.todoText).children(`${count(data.toFulfill, "order", "orders", locale)} to fulfill`),
				Button(h, { label: "Fulfill orders", size: "sm", tone: "primary", onPress: DashboardMessage.PressedFulfill(), testID: "dashboard-fulfill" }),
			),
			h.view.key("stats").children(TileRow(h, { label: "Key numbers", width, tiles: [
				stat("Total sales", p.sales, usd),
				stat("Orders", p.orders),
				stat("Conversion rate", p.conversion, { style: "percent", digits: 2 }, "absolute"),
				stat("Average order", p.average, { style: "currency", currency: "USD" }),
			] })),
			card("sales", "Sales", chart("area", "Sales by day", p.shown.map((d) => ({ x: d.date, y: d.sales / 100 })), "No sales in this period.", usd)),
			card("orders", "Orders", chart("bar", "Orders by day", p.shown.map((d) => ({ x: d.date, y: d.orders })), "No orders in this period.")),
			card("conversion", "Conversion rate", chart("line", "Orders per visit, by day", p.shown.map((d) => ({ x: d.date, y: d.sessions === 0 ? null : d.orders / d.sessions })), "No visits in this period.", { style: "percent", digits: 1 })),
			card("top", "Best sellers, 30 days",
				data === undefined || data.top.length === 0
					? h.text.style(s.muted).children(loading ? "Loading…" : "Nothing sold yet.")
					: h.view.children(...data.top.map((t) => {
							const units = count(t.units, "unit", "units", locale)
							return product(t.product, t.product, `${t.title}, ${units}, ${moneyExact(t.sales, locale)}`, [
								Tile(h, theme, t, 40),
								h.view.style(s.itemText).children(h.text.style(s.itemTitle).prop("numberOfLines", 1).children(t.title), h.text.style(s.muted).children(units)),
								h.text.style(s.value).children(moneyExact(t.sales, locale)),
							])
						})),
			),
			card("low", "Running low",
				data === undefined || data.lowStock.length === 0
					? h.text.style(s.muted).children(loading ? "Loading…" : "Everything has more than three left.")
					: h.view.children(...data.lowStock.map((l) => {
							const left = l.stock === 0 ? "Sold out" : `${l.stock} left`
							return product(l.variant, l.product, `${l.title}, ${left}`, [
								h.view.style(s.itemText).children(h.text.style(s.itemTitle).prop("numberOfLines", 1).children(l.title)),
								h.text.style(l.stock === 0 ? { ...s.low, ...s.out } : s.low).children(left),
							])
						})),
				h.view.style(s.more).children(Button(h, { label: "All products", size: "sm", emphasis: "ghost", onPress: DashboardMessage.PressedProducts() })),
			),
		])
	},
})
