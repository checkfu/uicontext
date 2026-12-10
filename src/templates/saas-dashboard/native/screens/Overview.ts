import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { ChartFormat } from "../../../../charts/Data.ts"
import { formatValue } from "../../../../charts/Format.ts"
import { DateRange } from "../../../../dates/DateMath.ts"
import { DateRangePicker } from "../../../../native/DateRangePicker.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { Button } from "../../../../native/Button.ts"
import { Chart } from "../../../../native/Chart.ts"
import { Sparkline } from "../../../../native/Sparkline.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { PullToRefresh } from "../../../../native/PullToRefresh.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { TileRow } from "../../../../native/TileRow.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { count, money, perMonth } from "../../components/format.ts"
import { type Customer, CustomersTag, NoticesTag, retentionTrend } from "../../domain/Dashboard.ts"
import { GetOverview } from "../../queries/GetOverview.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { DashboardRoute } from "../../routes.ts"
import { ReloadDashboard } from "../../queries/ReloadDashboard.ts"
import { RetryPayments } from "../../writes.ts"

// The overview on a phone, for the period picked at the top: four numbers against the period before,
// each with its trend; revenue by day, where pressing a day reads it; new and lost revenue; payments
// that failed, with Retry; and the largest accounts, each opening its own screen.

const OverviewMessage = UiSchema.TaggedEnum({
	ReadMrr: { x: Schema.Union([Schema.String, Schema.Number]) },
	ReadFlow: { x: Schema.Union([Schema.String, Schema.Number]) },
	PressedCustomer: { id: Schema.String },
	PressedRetry: {},
	PressedReload: {},
	/** pulled the screen down: every number again */
	Pulled: {},
	Refreshed: {},
	Retried: { recovered: Schema.Number, failed: Schema.Array(Schema.String) },
	PickedRange: { range: DateRange },
})

/** Every account and notification again: the screen pulled down. The spinner stays until they're back. */
export class SyncOverview extends Command.Service<SyncOverview>()("dashboard/native/SyncOverview", {
	success: OverviewMessage,
	mode: "switch",
	invalidates: () => [CustomersTag, NoticesTag],
}) {
	static readonly layer = this.toLayer(() => Effect.succeed(OverviewMessage.Refreshed()))
}

const X = Schema.NullOr(Schema.Union([Schema.String, Schema.Number]))

const usd: ChartFormat = { style: "currency", currency: "USD", digits: 0 }

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	column: { padding: t.space.xl, gap: t.space.lg, paddingBottom: 0 },
	// the large title sits right under the bar, with no padding over it
	under: { paddingTop: 0 },
	// TileRow sets its width
	stat: { gap: t.space.xs, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	statLabel: { ...t.type.meta, color: t.color.muted },
	statValue: { ...t.type.pageTitle, fontSize: t.font.xl, color: t.color.fg, fontVariant: ["tabular-nums"] },
	statFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.sm },
	up: { ...t.type.meta, color: t.color.success, fontVariant: ["tabular-nums"] },
	down: { ...t.type.meta, color: t.color.danger, fontVariant: ["tabular-nums"] },
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	cardTitle: { ...t.type.control, fontWeight: t.weight.semibold, color: t.color.fg },
	failed: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.danger, backgroundColor: t.color.panel },
	hint: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.sm },
	rowPressed: { opacity: t.state.pressed },
	rowName: { ...t.type.body, flex: 1, color: t.color.fg },
	rowValue: { ...t.type.body, color: t.color.muted, fontVariant: ["tabular-nums"] },
} as const))

/** The change from the period before, in words a screen reader says the same way: "+4.2%". */
const signed = (value: number, format: ChartFormat) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatValue(Math.abs(value), format)}`

export const Overview = Native.component({
	name: "Overview",
	props: Schema.Struct({ range: DateRange, now: Schema.String, width: Schema.Number, page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		mrr: X,
		flow: X,
		retrying: Schema.Boolean,
		refreshing: Schema.Boolean,
		/** the period picked here; until then the one the app passes */
		range: Schema.NullOr(DateRange),
	}),
	message: OverviewMessage,
	reads: { theme: themeSource },
	queries: {
		overview: { query: GetOverview, args: ({ props, model }) => ({ range: model.range ?? props.range }) },
		customers: { query: ListCustomers, args: () => ({}) },
	},
}).make({
	init: () => ({ mrr: null, flow: null, retrying: false, refreshing: false, range: null }),
	update: {
		// a new period's days aren't the old one's: the read day goes
		PickedRange: ($, { range }) => $.evolve({ range, mrr: null, flow: null }),
		ReadMrr: ($, { x }) => $.evolve({ mrr: x }),
		ReadFlow: ($, { x }) => $.evolve({ flow: x }),
		PressedCustomer: ($, { id }) => $.run(Router.push(DashboardRoute, DashboardRoute.Customer({ params: { id } })).pipe(Command.asNoop)),
		PressedReload: ($) => $.run(ReloadDashboard.make()),
		Pulled: ($) => ($.model.refreshing ? $.model : $.evolve({ refreshing: true }).run(SyncOverview.make().pipe(Command.afterRefetch("3 seconds")))),
		Refreshed: ($) => $.evolve({ refreshing: false }),
		PressedRetry: ($) => {
			if ($.model.retrying || !AsyncResult.isSuccess($.queries.overview)) return $.model
			const ids = $.queries.overview.value.failed.map((f) => f.id)
			return ids.length === 0 ? $.model : $.evolve({ retrying: true }).run(RetryPayments.make({ ids }).pipe(Command.map((r) => OverviewMessage.Retried({ recovered: r.recovered.length, failed: r.failed.map((f) => f.reason) }))))
		},
		Retried: ($, { recovered, failed }) =>
			$.evolve({ retrying: false }).send(ToastProvider, showToast({
				id: `retried:${recovered}:${failed.length}`,
				title: recovered === 0 ? "No payments went through" : `Recovered ${count(recovered, "payment")}`,
				variant: failed.length === 0 ? "success" : recovered === 0 ? "danger" : "neutral",
				...(failed.length === 0 ? {} : { description: failed.join(" ") }),
			})),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		// a failure says so, where the placeholders would otherwise stay
		if (AsyncResult.isFailure(h.queries.overview)) {
			return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, h.queries.overview, { label: "Loading the overview", fill: true, retry: OverviewMessage.PressedReload(), ready: () => null }))
		}
		const data = AsyncResult.isSuccess(h.queries.overview) ? h.queries.overview.value : undefined
		const customers = AsyncResult.getOrElse(h.queries.customers, () => [] as ReadonlyArray<Customer>)
		const width = h.props.width - 2 * 16 - 2 * 12
		const status = data === undefined ? "loading" as const : "ready" as const

		const stat = (label: string, value: string, change: string | undefined, good: boolean, trend: ReadonlyArray<number | null>) =>
			h.view.key(label).style(s.stat).prop("accessible", true).prop("accessibilityLabel", `${label}: ${value}${change === undefined ? "" : `, ${change} vs previous period`}`).children(
				h.text.style(s.statLabel).prop("numberOfLines", 1).children(label),
				h.text.style(s.statValue).prop("numberOfLines", 1).prop("adjustsFontSizeToFit", true).children(value),
				h.view.style(s.statFoot).children(
					change === undefined ? h.view : h.text.style(good ? s.up : s.down).children(change),
					Sparkline(h, { label, values: trend, width: 56, height: 20 }),
				),
			)
		const stats = () => {
			if (data === undefined) return [0, 1, 2, 3].map((i) => h.view.key(`s${i}`).style(s.stat).children(Skeleton(h, { shape: "rect", height: 56 })))
			const last = data.days.at(-1)
			const before = data.previous.at(-1)
			const mrrChange = last === undefined || before === undefined || before.mrr === 0 ? undefined : (last.mrr - before.mrr) / before.mrr
			const accounts = last === undefined || before === undefined ? undefined : last.customers - before.customers
			const churn = data.churn - data.churnBefore
			const nrr = data.retention - data.retentionBefore
			return [
				stat("MRR", money(last?.mrr ?? 0), mrrChange === undefined ? undefined : signed(mrrChange, { style: "percent", digits: 1 }), (mrrChange ?? 0) >= 0, data.days.map((d) => d.mrr)),
				stat("Paying accounts", String(last?.customers ?? 0), accounts === undefined ? undefined : signed(accounts, { style: "number" }), (accounts ?? 0) >= 0, data.days.map((d) => d.customers)),
				stat("Revenue churn", formatValue(data.churn, { style: "percent", digits: 1 }), signed(churn, { style: "percent", digits: 1 }), churn <= 0, data.days.map((d) => d.churnedMrr)),
				stat("Net retention", formatValue(data.retention, { style: "percent", digits: 0 }), signed(nrr, { style: "percent", digits: 0 }), nrr >= 0, retentionTrend(data.days)),
			]
		}

		const failed = data?.failed ?? []
		const largest = [...customers].sort((a, b) => b.mrr - a.mrr).slice(0, 5)
		const page = h.props.page
		return h.view.style(s.screen).children(
			h.scroll.style({ flex: 1 }).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(
				PullToRefresh(h, { refreshing: model.refreshing, onRefresh: OverviewMessage.Pulled() }),
				LargeTitle(h, page),
				h.view.key("column").style(drawsLargeTitle(h, page) ? { ...s.column, ...s.under } : s.column).children(
					DateRangePicker(h, {
						key: "period",
						props: { label: "Period", hideLabel: true, value: model.range ?? h.props.range, today: h.props.range.end, max: h.props.range.end,
							presets: ["last-7", "last-30", "this-month", "last-month", "this-quarter"] },
						onEmit: { RequestedChange: ({ value }) => OverviewMessage.PickedRange({ range: value }) },
					}),
					TileRow(h, { label: "Key numbers", width: h.props.width - themeOf(h).space.xl * 2, tiles: stats() }),
					h.view.style(s.card).children(
						h.text.style(s.cardTitle).prop("role", "heading").children("Monthly recurring revenue"),
						Chart(h, {
							type: "line", label: "Monthly recurring revenue by day", x: { kind: "time", unit: "day" }, format: usd, zero: false, status, width, height: 200,
							series: data === undefined ? [] : [
								{ id: "mrr", label: "This period", points: data.days.map((d) => ({ x: d.date, y: d.mrr })) },
								{ id: "before", label: "Period before", color: "quiet", line: "dashed", points: data.previous.map((d, i) => ({ x: data.days[i]?.date ?? d.date, y: d.mrr })) },
							],
							active: model.mrr,
							onSelect: (x) => OverviewMessage.ReadMrr({ x }),
							testID: "mrr-chart",
						}),
					),
					h.view.style(s.card).children(
						h.text.style(s.cardTitle).prop("role", "heading").children("New and lost revenue"),
						Chart(h, {
							type: "bar", label: "New and lost monthly revenue by day", x: { kind: "time", unit: "day" }, format: usd, status, width, height: 180,
							series: data === undefined ? [] : [
								{ id: "new", label: "New", color: 3, points: data.days.map((d) => ({ x: d.date, y: d.newMrr })) },
								{ id: "lost", label: "Lost", color: 5, points: data.days.map((d) => ({ x: d.date, y: d.churnedMrr })) },
							],
							active: model.flow,
							onSelect: (x) => OverviewMessage.ReadFlow({ x }),
						}),
					),
					failed.length === 0
						? null
						: h.view.style(s.failed).prop("accessibilityLiveRegion", "polite").children(
							h.text.style(s.cardTitle).prop("role", "heading").children(`${count(failed.length, "payment")} failed · ${money(failed.reduce((sum, f) => sum + f.amount, 0))} a month at stake`),
							h.text.style(s.hint).children(`${failed.map((f) => f.name).join(", ")}. Cards are retried on their own in 3 days, or now.`),
							Button(h, { label: failed.length === 1 ? "Retry payment" : "Retry all", tone: "primary", size: "sm", busy: model.retrying, busyLabel: "Retrying…", onPress: OverviewMessage.PressedRetry() }),
						),
					h.view.style(s.card).children(
						h.text.style(s.cardTitle).prop("role", "heading").children("Largest accounts"),
						...largest.map((c, i) =>
							Pressable(h, { onPress: OverviewMessage.PressedCustomer({ id: c.id }), props: { ...pressFeedback(s.rowPressed) } })
								.key(c.id)
								.style(s.row)
								.prop("role", "button")
								.prop("accessibilityLabel", `${c.name}, ${perMonth(c.mrr)}, health ${c.health}`)
								.prop("testID", `largest-${c.id}`)
								.children(
									Avatar(h, { id: c.id, name: c.name, size: "xs", decorative: true }),
									h.text.style(s.rowName).prop("numberOfLines", 1).children(c.name),
									h.text.style(s.rowValue).children(c.status === "trial" ? "Trial" : money(c.mrr)),
									i < largest.length - 1 && RowSeparator(h, { inset: 20 + themeOf(h).space.md }),
								)),
					),
				),
			),
		)
	},
})
