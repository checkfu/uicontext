import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Chart } from "../../../../charts/Chart.ts"
import type { ChartFormat } from "../../../../charts/Data.ts"
import { Stat } from "../../../../charts/Stat.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { sx } from "../../../../Sx.ts"
import { tint } from "../../../../tints.stylex.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { admin } from "../../components/admin.ts"
import { linkButton } from "../../components/Bits.ts"
import { ProductArt } from "../../components/ProductArt.ts"
import { count, moneyExact } from "../../domain/Shop.ts"
import type { Dashboard } from "../../domain/Store.ts"
import { changeOf, type Figure, isPeriod, periods, salesPeriod } from "../../domain/Sales.ts"
import { GetDashboard } from "../../queries/GetDashboard.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { href, ordersHref, productEditorHref, SIDEBAR, StoreRoute } from "../../routes.ts"
import { StoreLive } from "../../services/Store.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/admin`: how the shop is doing. Sales, orders, conversion and the average order over the last 7,
// 14 or 30 days, each against the days before; the same three as charts; then what needs doing
// (orders to fulfill, variants running low) and what sells.

export const DashboardPageMessage = UiSchema.TaggedEnum({ PickedRange: { days: Schema.String }, ClickedRetry: {} })

const styles = stylex.create({
	stats: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: space.lg },
	charts: { display: "grid", gridTemplateColumns: { default: "minmax(0, 2fr) minmax(0, 1fr)", "@container (max-width: 900px)": "minmax(0, 1fr)" }, gap: space.lg },
	lists: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (max-width: 900px)": "minmax(0, 1fr)" }, gap: space.lg },
	todo: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.lg, flexWrap: "wrap", padding: space.lg, borderRadius: corner.card, backgroundColor: `color-mix(in srgb, ${color.warning} 9%, ${color.panel})`, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: tint.warningEdge },
	todoText: { margin: 0, fontWeight: weight.medium },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
	item: { position: "relative", display: "flex", alignItems: "center", gap: space.md, paddingBlock: space.md, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, fontSize: font.sm },
	itemMain: { display: "grid", minInlineSize: 0, flexGrow: 1 },
	itemTitle: { fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg, textDecoration: "none" },
	itemMeta: { color: color.muted, fontSize: font.xs },
	value: { fontVariantNumeric: "tabular-nums", fontWeight: weight.medium, whiteSpace: "nowrap" },
	low: { color: color.warning, fontVariantNumeric: "tabular-nums", fontWeight: weight.semibold, whiteSpace: "nowrap" },
	out: { color: color.danger },
})

const usd: ChartFormat = { style: "currency", currency: "USD", digits: 0 }
const noChart = { Highlighted: () => undefined, RequestedSelect: () => undefined, RequestedToggle: () => undefined, RequestedRetry: () => undefined }


export const DashboardPageNoDeps = Html.component({
	name: "DashboardPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ days: Schema.Literals(["7", "14", "30"]) }),
	message: DashboardPageMessage,
	reads: { locale: localeSource },
	queries: { dashboard: { query: GetDashboard, args: () => ({}) } },
}).make({
	init: () => ({ days: "14" as const }),
	update: {
		PickedRange: ($, { days }) => (isPeriod(days) ? $.evolve({ days }) : $.model),
		ClickedRetry: ($) => $.run(ReloadStore.make()),
	},
	view: (h, model) => {
		const result = h.queries.dashboard
		const data: Dashboard | undefined = AsyncResult.isSuccess(result) ? result.value : undefined
		const loading = data === undefined
		const n = Number(model.days)
		const { shown, sales, orders, conversion, average } = salesPeriod(data, n)
		const period = `vs the ${n} days before`
		const stat = (label: string, f: Figure, format?: ChartFormat, kind: "percent" | "absolute" = "percent") => {
			const c = changeOf(f, kind)
			return Stat(h, { label, value: f.now, loading, locale: localeOf(h, undefined) ?? "en-US", ...(format === undefined ? {} : { format }), ...(c === undefined ? {} : { change: { value: c, period, as: kind } }), trend: f.trend })
		}
		const status = loading ? "loading" as const : "ready" as const
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR,
				trail: [{ label: "Home" }],
				actions: SegmentedControl(h, { label: "Period", size: "sm", value: model.days, options: periods, onChange: (days) => DashboardPageMessage.PickedRange({ days }) }),
			}),
			h.div.attrs(sx(frame.scroll)).children(AsyncResult.isFailure(result) ? h.div.attrs(sx(admin.body)).children(QueryView(h, result, {
				label: "Loading the dashboard",
				fill: true,
				copy: { Unreachable: "Couldn’t load the dashboard." },
				retry: DashboardPageMessage.ClickedRetry(),
				ready: () => null,
			})) : h.div.attrs(sx(admin.body)).children(
				data !== undefined && data.toFulfill > 0 && h.div.attrs(sx(styles.todo)).children(
					h.p.attrs(sx(styles.todoText)).children(`${count(data.toFulfill, "order", "orders", localeOf(h, undefined) ?? "en-US")} to fulfill`),
					h.a.attrs({ href: ordersHref("unfulfilled"), ...linkButton({ size: "sm" }) }).children("Fulfill orders"),
				),
				h.div.attrs({ role: "group", "aria-label": "Key numbers", "aria-busy": loading ? "true" : undefined, ...sx(styles.stats) }).children(
					stat("Total sales", sales, usd),
					stat("Orders", orders),
					stat("Conversion rate", conversion, { style: "percent", digits: 2 }, "absolute"),
					stat("Average order", average, { style: "currency", currency: "USD" }),
				),
				h.div.attrs(sx(styles.charts)).children(
					h.section.attrs({ "aria-labelledby": "sales-chart", ...sx(admin.card) }).children(
						h.h2.attrs({ id: "sales-chart", ...sx(admin.cardTitle) }).children("Sales"),
						Chart(h, { key: `sales:${n}`, props: { type: "area", label: "Sales by day", series: [{ id: "sales", label: "Sales", points: shown.map((d) => ({ x: d.date, y: d.sales / 100 })) }], x: { kind: "time", unit: "day" }, format: usd, status, height: 260, legend: false, locale: localeOf(h, undefined) ?? "en-US", empty: "No sales in this period." }, onEmit: noChart }),
					),
					h.section.attrs({ "aria-labelledby": "orders-chart", ...sx(admin.card) }).children(
						h.h2.attrs({ id: "orders-chart", ...sx(admin.cardTitle) }).children("Orders"),
						Chart(h, { key: `orders:${n}`, props: { type: "bar", label: "Orders by day", series: [{ id: "orders", label: "Orders", points: shown.map((d) => ({ x: d.date, y: d.orders })) }], x: { kind: "time", unit: "day" }, status, height: 260, legend: false, locale: localeOf(h, undefined) ?? "en-US", empty: "No orders in this period." }, onEmit: noChart }),
					),
				),
				h.section.attrs({ "aria-labelledby": "conversion-chart", ...sx(admin.card) }).children(
					h.h2.attrs({ id: "conversion-chart", ...sx(admin.cardTitle) }).children("Conversion rate"),
					Chart(h, { key: `conversion:${n}`, props: { type: "line", label: "Orders per visit, by day", series: [{ id: "conversion", label: "Conversion", points: shown.map((d) => ({ x: d.date, y: d.sessions === 0 ? null : d.orders / d.sessions })) }], x: { kind: "time", unit: "day" }, format: { style: "percent", digits: 1 }, status, height: 200, legend: false, locale: localeOf(h, undefined) ?? "en-US", empty: "No visits in this period." }, onEmit: noChart }),
				),
				h.div.attrs(sx(styles.lists)).children(
					h.section.attrs({ "aria-labelledby": "top-products", ...sx(admin.card) }).children(
						h.h2.attrs({ id: "top-products", ...sx(admin.cardTitle) }).children("Best sellers, 30 days"),
						data === undefined || data.top.length === 0
							? h.p.attrs(sx(admin.muted)).children(loading ? "Loading…" : "Nothing sold yet.")
							: h.ol.attrs(sx(styles.list)).children(data.top.map((t) => h.li.key(t.product).attrs(sx(styles.item)).children(
									h.span.attrs(sx(admin.thumb)).children(ProductArt(h, { kind: t.kind, color: t.color })),
									h.span.attrs(sx(styles.itemMain)).children(
										h.a.attrs({ href: productEditorHref(t.product), ...sx(styles.itemTitle, admin.rowLink) }).children(t.title),
										h.span.attrs(sx(styles.itemMeta)).children(count(t.units, "unit", "units", localeOf(h, undefined) ?? "en-US")),
									),
									h.span.attrs(sx(styles.value)).children(moneyExact(t.sales, localeOf(h, undefined) ?? "en-US")),
								))),
					),
					h.section.attrs({ "aria-labelledby": "low-stock", ...sx(admin.card) }).children(
						h.h2.attrs({ id: "low-stock", ...sx(admin.cardTitle) }).children("Running low"),
						data === undefined || data.lowStock.length === 0
							? h.p.attrs(sx(admin.muted)).children(loading ? "Loading…" : "Everything has more than three left.")
							: h.ul.attrs(sx(styles.list)).children(data.lowStock.map((l) => h.li.key(l.variant).attrs(sx(styles.item)).children(
									h.span.attrs(sx(styles.itemMain)).children(h.a.attrs({ href: productEditorHref(l.product), ...sx(styles.itemTitle, admin.rowLink) }).children(l.title)),
									h.span.attrs(sx(styles.low, l.stock === 0 && styles.out)).children(l.stock === 0 ? "Sold out" : `${l.stock} left`),
								))),
						h.a.attrs({ href: href(StoreRoute.Products()), ...linkButton({ size: "sm", emphasis: "ghost" }) }).children("All products"),
					),
				),
			)),
		)
	},
})

export const DashboardPage = DashboardPageNoDeps.pipe(Component.provide(GetDashboard.layer.pipe(Layer.provide(StoreLive))))
