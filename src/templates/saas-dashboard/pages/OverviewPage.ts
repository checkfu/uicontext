import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../agent/Agent.ts"
import { Avatar } from "../../../Avatar.ts"
import { Badge } from "../../../Badge.ts"
import { Button } from "../../../Button.ts"
import { Chart } from "../../../charts/Chart.ts"
import type { ChartFormat } from "../../../charts/Data.ts"
import { Stat } from "../../../charts/Stat.ts"
import { DateRange, formatRange } from "../../../dates/DateMath.ts"
import { DateRangePicker } from "../../../DateRangePicker.ts"
import { QueryView } from "../../../QueryView.ts"
import { EmptyState } from "../../../States.ts"
import { Spoken } from "../../../Spoken.ts"
import { sx } from "../../../Sx.ts"
import { showToast, ToastProvider } from "../../../Toast.ts"
import { color, corner, font, motion, space, stroke } from "../../../tokens.stylex.ts"
import { since } from "../../shared/clock.ts"
import { frame, FrameIcon } from "../../../AppFrame.ts"
import { count, money, percent, perMonth } from "../components/format.ts"
import { atRisk, type Customer, CustomersTag, statusLabel } from "../domain/Dashboard.ts"
import { GetOverview } from "../queries/GetOverview.ts"
import { ListCustomers } from "../queries/ListCustomers.ts"
import { ReloadDashboard } from "../queries/ReloadDashboard.ts"
import { DashboardRoute } from "../routes.ts"
import { Dashboard, DashboardLive } from "../services/Dashboard.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// `/`, the Overview tab: how revenue and accounts moved in the period. Four numbers against the
// period before, revenue by day, new and lost revenue, three accounts worth a look, payments that
// failed with a way to retry them, and the largest accounts. Picking an account anywhere here opens
// it in the side panel.

/** Revenue kept from the period's first day, day by day: what's there less most of what was added. */
const retentionTrend = (days: ReadonlyArray<{ readonly mrr: number; readonly newMrr: number }>) => {
	const start = days[0]?.mrr ?? 0
	let added = 0
	return days.map((day) => {
		added += day.newMrr
		return start === 0 ? null : (day.mrr - added * 0.6) / start
	})
}

export const OverviewPageEvents = UiSchema.TaggedEnum({
	/** show this account in the side panel */
	RequestedSelect: { id: Schema.String },
	/** report on another period */
	RequestedPickRange: { range: DateRange },
})

const SortKey = Schema.Literals(["name", "plan", "mrr", "health", "lastActive"])
type SortKey = typeof SortKey.Type

const OverviewPageMessage = UiSchema.TaggedEnum({
	ClickedCustomer: { id: Schema.String },
	ClickedSort: { key: SortKey },
	ClickedRetryAll: {},
	CompletedRetryPayments: { recovered: Schema.Number, failed: Schema.Array(Schema.String) },
	PickedRange: { range: DateRange },
	ClickedRetry: {},
})

/** Charges every failed payment again, and says how many went through. */
export class RetryPayments extends Command.Service<RetryPayments>()("dashboard/RetryPayments", {
	args: { ids: Schema.Array(Schema.String) },
	success: OverviewPageMessage,
	mode: "switch",
	invalidates: () => [CustomersTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ ids }) =>
		Effect.map(dashboard.retryPayments(ids), (result) => OverviewPageMessage.CompletedRetryPayments({ recovered: result.recovered.length, failed: result.failed.map((f) => f.reason) }))))
}

const OverviewAgent = Agent.contract({
	component: "OverviewPage",
	message: OverviewPageMessage,
	id: () => "dashboard-overview",
	label: () => "Overview",
	snapshot: { schema: Schema.Struct({ sort: SortKey, retrying: Schema.Boolean }), from: (model: OverviewModel) => ({ sort: model.sort, retrying: model.retrying }) },
	actions: {
		ClickedCustomer: { description: "Show an account in the side panel, by id" },
		ClickedSort: { description: "Sort the accounts table by name, plan, mrr, health or lastActive" },
		ClickedRetryAll: { description: "Charge every failed payment again" },
	},
})

const OverviewModel = Schema.Struct({ sort: SortKey, descending: Schema.Boolean, retrying: Schema.Boolean })
type OverviewModel = typeof OverviewModel.Type

const narrow = "@container (max-width: 640px)"
const hover = "@media (hover: hover) and (pointer: fine)"
const styles = stylex.create({
	// the ready content, without a box of its own: the body's grid lays out what's inside
	contents: { display: "contents" },
	body: { display: "grid", gap: space.xl, alignContent: "start", width: "100%", maxWidth: 1280, marginInline: "auto", boxSizing: "border-box",
		paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg } },
	intro: { display: "flex", flexWrap: "wrap", alignItems: "end", justifyContent: "space-between", gap: space.md },
	introText: { display: "grid", gap: space.xs, minWidth: 0 },
	stats: { display: "grid", gap: space.md, gridTemplateColumns: { default: "repeat(4, minmax(0, 1fr))", "@container (max-width: 1000px)": "repeat(2, minmax(0, 1fr))" } },
	charts: { display: "grid", gap: space.lg, gridTemplateColumns: { default: "minmax(0, 3fr) minmax(0, 2fr)", "@container (max-width: 980px)": "minmax(0, 1fr)" } },
	featured: { display: "grid", gap: space.lg, gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", "@container (max-width: 900px)": "minmax(0, 1fr)" } },
	card: { display: "grid", gap: space.md, alignContent: "start", minWidth: 0, padding: { default: space.xl, [narrow]: space.lg }, borderWidth: stroke.hairline, borderStyle: "solid",
		borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	cardHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	cardTitle: { margin: 0, fontSize: font.base, fontWeight: 600 },
	kicker: { margin: 0, fontSize: font.xs, fontWeight: 500, color: color.muted, textTransform: "uppercase", letterSpacing: "0.04em" },
	feature: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	featureText: { display: "grid", gap: 2, minWidth: 0 },
	featureName: { margin: 0, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	featureFact: { margin: 0, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	up: { color: color.success },
	down: { color: color.danger },
	callout: { display: "flex", alignItems: "center", gap: space.lg, flexWrap: { default: "nowrap", [narrow]: "wrap" }, padding: { default: space.xl, [narrow]: space.lg },
		borderWidth: stroke.hairline, borderStyle: "solid", borderRadius: corner.popover,
		borderColor: `color-mix(in srgb, ${color.danger} 30%, ${color.line})`, backgroundColor: `color-mix(in srgb, ${color.danger} 5%, ${color.panel})` },
	calloutCalm: { borderColor: color.line, backgroundColor: color.raised },
	calloutIcon: { display: "grid", placeItems: "center", flexShrink: 0, width: 40, height: 40, borderRadius: corner.pill, color: color.danger,
		backgroundColor: `color-mix(in srgb, ${color.danger} 12%, transparent)` },
	calloutIconCalm: { color: color.success, backgroundColor: `color-mix(in srgb, ${color.success} 12%, transparent)` },
	calloutText: { display: "grid", gap: space.xs, flexGrow: 1, minWidth: 0 },
	calloutTitle: { margin: 0, fontWeight: 600 },
	calloutHint: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	// a narrow card keeps the account and its numbers whole, and lets the plan and last seen go
	optional: { display: { default: "table-cell", "@container (max-width: 620px)": "none" } },
	tableWrap: { overflowX: "auto", marginInline: { default: `calc(-1 * ${space.xl})`, [narrow]: `calc(-1 * ${space.lg})` } },
	table: { width: "100%", minWidth: 560, borderCollapse: "collapse", fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	th: { textAlign: "start", fontWeight: 500, color: color.muted, fontSize: font.xs, paddingBlock: space.sm, paddingInline: space.xl,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, whiteSpace: "nowrap" },
	end: { textAlign: "end" },
	sort: { display: "inline-flex", alignItems: "center", gap: space.xs, padding: 0, borderWidth: 0, backgroundColor: "transparent", color: "inherit",
		fontFamily: "inherit", fontSize: "inherit", fontWeight: "inherit", cursor: "pointer", borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	td: { paddingBlock: space.sm, paddingInline: space.xl, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, whiteSpace: "nowrap" },
	row: { backgroundColor: { default: "transparent", [hover]: { default: "transparent", ":hover": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut },
	rowCurrent: { backgroundColor: { default: color.selected, [hover]: { default: color.selected, ":hover": color.selected } } },
	nameButton: { display: "flex", alignItems: "center", gap: space.md, maxWidth: 280, padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.fg,
		fontFamily: "inherit", fontSize: "inherit", fontWeight: 500, textAlign: "start", cursor: "pointer", borderRadius: `calc(${corner.control} - 2px)`,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, "::after": { content: "''", position: "absolute", inset: 0 } },
	nameCell: { position: "relative" },
	name: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" },
	health: { display: "inline-block", width: 8, height: 8, marginInlineEnd: space.sm, borderRadius: corner.pill },
	good: { backgroundColor: color.success },
	fair: { backgroundColor: color.warning },
	poor: { backgroundColor: color.danger },
	more: { fontSize: font.sm },
	pressable: { transform: { default: "none", ":active": `scale(${motion.press})` }, transitionProperty: "transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut },
})

const usd: ChartFormat = { style: "currency", currency: "USD", digits: 0 }
const healthTone = (h: number) => (h >= 70 ? styles.good : h >= 50 ? styles.fair : styles.poor)
const planRank = { Starter: 0, Growth: 1, Enterprise: 2 } as const

const sortBy = (list: ReadonlyArray<Customer>, key: SortKey, descending: boolean) => {
	const value = (c: Customer): string | number =>
		key === "name" ? c.name.toLowerCase() : key === "plan" ? planRank[c.plan] : key === "mrr" ? c.mrr : key === "health" ? c.health : c.lastActive
	const sign = descending ? -1 : 1
	return [...list].sort((a, b) => {
		const x = value(a)
		const y = value(b)
		return (x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name)) * sign
	})
}

export const OverviewPageNoDeps = Html.component({
	name: "OverviewPage",
	props: Schema.Struct({ range: DateRange, today: Schema.String, now: Schema.String, selected: Schema.NullOr(Schema.String) }),
	model: OverviewModel,
	message: OverviewPageMessage,
	events: OverviewPageEvents,
	queries: {
		overview: { query: GetOverview, args: ({ props }) => ({ range: props.range }) },
		customers: { query: ListCustomers, args: () => ({}) },
	},
	reads: { locale: localeSource, toast: { owner: ToastProvider, optional: true } },
	restore: (model) => ({ ...model, retrying: false }),
}).make({
	init: () => ({ sort: "mrr", descending: true, retrying: false }),
	subscriptions: ($) => [OverviewAgent($)],
	update: {
		ClickedCustomer: ($, { id }) => $.emit(OverviewPageEvents.RequestedSelect({ id })),
		ClickedSort: ($, { key }) => $.evolve({ sort: key, descending: $.model.sort === key ? !$.model.descending : key !== "name" && key !== "plan" }),
		ClickedRetryAll: ($) => {
			if ($.model.retrying || !AsyncResult.isSuccess($.queries.overview)) return $.model
			const ids = $.queries.overview.value.failed.map((f) => f.id)
			return ids.length === 0 ? $.model : $.evolve({ retrying: true }).run(RetryPayments.make({ ids }))
		},
		CompletedRetryPayments: ($, { recovered, failed }) =>
			$.evolve({ retrying: false }).send(ToastProvider, showToast({
				id: `retried:${recovered}:${failed.length}`,
				title: recovered === 0 ? "No payments went through" : `Recovered ${count(recovered, "payment")}`,
				variant: failed.length === 0 ? "success" : recovered === 0 ? "danger" : "neutral",
				...(failed.length === 0 ? {} : { description: failed.join(" ") }),
			})),
		PickedRange: ($, { range }) => $.emit(OverviewPageEvents.RequestedPickRange({ range })),
		ClickedRetry: ($) => $.run(ReloadDashboard.make()),
	},
	view: (h, model) => {
		const { range, today, now, selected } = h.props
		const result = h.queries.overview
		const loading = !AsyncResult.isSuccess(result)
		const refreshing = AsyncResult.isSuccess(result) && result.waiting
		const data = AsyncResult.isSuccess(result) ? result.value : undefined
		const customers = AsyncResult.getOrElse(h.queries.customers, () => [] as ReadonlyArray<Customer>)
		const period = "vs previous period"
		const last = data?.days.at(-1)
		const lastBefore = data?.previous.at(-1)
		const changeOf = (now: number | undefined, before: number | undefined) => (now === undefined || before === undefined || before === 0 ? undefined : { value: (now - before) / before, period })
		const status = loading ? "loading" as const : refreshing ? "refreshing" as const : "ready" as const
		const pick = (id: string) => OverviewPageMessage.ClickedCustomer({ id })
		const paying = customers.filter((c) => c.status !== "trial")
		const expansion = [...paying].sort((a, b) => (b.mrr - b.mrrBefore) - (a.mrr - a.mrrBefore))[0]
		const risk = [...paying].filter(atRisk).sort((a, b) => b.mrr * (100 - b.health) - a.mrr * (100 - a.health))[0]
		const trial = [...customers].filter((c) => c.status === "trial").sort((a, b) => b.signedUp.localeCompare(a.signedUp))[0]
		const featured = (kicker: string, c: Customer | undefined, fact: (c: Customer) => string, tone?: "up" | "down") =>
			h.section.attrs({ "aria-label": kicker, ...sx(styles.card) }).children(
				h.p.attrs(sx(styles.kicker)).children(kicker),
				c === undefined
					? h.p.attrs(sx(styles.featureFact)).children("Nothing to show yet.")
					: [
						h.div.key("who").attrs(sx(styles.feature)).children(
							Avatar(h, { id: c.id, name: c.name, size: "lg", decorative: true }),
							h.div.attrs(sx(styles.featureText)).children(
								h.p.attrs({ title: c.name, ...sx(styles.featureName) }).children(c.name),
								h.p.attrs(sx(styles.featureFact, tone === "up" && styles.up, tone === "down" && styles.down)).children(fact(c)),
							),
						),
						Button(h, { size: "sm", style: styles.pressable }).key("view").on("click", pick(c.id)).children(...Spoken(h, `View account, ${c.name}`, "View account")),
					],
			)
		const failed = data?.failed ?? []
		const atStake = failed.reduce((s, f) => s + f.amount, 0)
		const sorted = sortBy(customers, model.sort, model.descending).slice(0, 10)
		const header = (key: SortKey, label: string, end = false, optional = false) =>
			h.th.attrs({ scope: "col", "aria-sort": model.sort === key ? (model.descending ? "descending" : "ascending") : undefined, ...sx(styles.th, end && styles.end, optional && styles.optional) }).children(
				h.button.attrs({ type: "button", ...sx(styles.sort) }).on("click", OverviewPageMessage.ClickedSort({ key })).children(
					label, model.sort === key && h.span.attrs({ "aria-hidden": "true" }).children(model.descending ? "↓" : "↑"),
				),
			)
		const content = () => h.div.attrs(sx(styles.contents)).children(
		h.div.attrs({ role: "group", "aria-label": "Key numbers", "aria-busy": loading || refreshing ? "true" : undefined, ...sx(styles.stats) }).children(
			Stat(h, { label: "Monthly recurring revenue", value: last?.mrr ?? null, format: usd, loading, locale: localeOf(h, undefined) ?? "en-US", ...(changeOf(last?.mrr, lastBefore?.mrr) === undefined ? {} : { change: changeOf(last?.mrr, lastBefore?.mrr)! }),
				...(data === undefined ? {} : { trend: data.days.map((d) => d.mrr) }) }),
			Stat(h, { label: "Paying accounts", value: last?.customers ?? null, loading, locale: localeOf(h, undefined) ?? "en-US",
				...(last === undefined || lastBefore === undefined ? {} : { change: { value: last.customers - lastBefore.customers, period, as: "absolute" as const } }),
				...(data === undefined ? {} : { trend: data.days.map((d) => d.customers) }) }),
			Stat(h, { label: "Revenue churn, monthly", value: data?.churn ?? null, format: { style: "percent", digits: 1 }, good: "down", loading, locale: localeOf(h, undefined) ?? "en-US",
				...(data === undefined ? {} : { trend: data.days.map((d) => d.churnedMrr) }),
				...(data === undefined ? {} : { change: { value: data.churn - data.churnBefore, period, as: "absolute" as const } }) }),
			Stat(h, { label: "Net revenue retention", value: data?.retention ?? null, format: { style: "percent", digits: 0 }, loading, locale: localeOf(h, undefined) ?? "en-US",
				...(data === undefined ? {} : { change: { value: data.retention - data.retentionBefore, period, as: "absolute" as const }, trend: retentionTrend(data.days) }) }),
		),
		h.div.attrs(sx(styles.charts)).children(
			h.section.attrs({ "aria-labelledby": "mrr-chart", ...sx(styles.card) }).children(
				h.h2.attrs({ id: "mrr-chart", ...sx(styles.cardTitle) }).children("Monthly recurring revenue"),
				Chart(h, { key: "mrr", props: { type: "line", label: "Monthly recurring revenue by day", x: { kind: "time", unit: "day" }, format: usd, status, height: 260, zero: false, locale: localeOf(h, undefined) ?? "en-US",
					series: data === undefined ? [] : [
						{ id: "mrr", label: formatRange(range, localeOf(h, undefined) ?? "en-US"), points: data.days.map((d) => ({ x: d.date, y: d.mrr })) },
						{ id: "before", label: "Period before", color: "quiet", line: "dashed", points: data.previous.map((d, i) => ({ x: data.days[i]?.date ?? d.date, y: d.mrr })) },
					] } }),
			),
			h.section.attrs({ "aria-labelledby": "flow-chart", ...sx(styles.card) }).children(
				h.h2.attrs({ id: "flow-chart", ...sx(styles.cardTitle) }).children("New and lost revenue"),
				Chart(h, { key: "flow", props: { type: "bar", label: "New and lost monthly revenue by day", x: { kind: "time", unit: "day" }, format: usd, status, height: 260, locale: localeOf(h, undefined) ?? "en-US",
					series: data === undefined ? [] : [
						{ id: "new", label: "New", color: 3, points: data.days.map((d) => ({ x: d.date, y: d.newMrr })) },
						{ id: "lost", label: "Lost", color: 5, points: data.days.map((d) => ({ x: d.date, y: d.churnedMrr })) },
					] } }),
			),
		),
		h.div.attrs(sx(styles.featured)).children(
			featured("Biggest expansion", expansion, (c) => `${perMonth(c.mrr)}, up ${money(c.mrr - c.mrrBefore)} in 30 days`, "up"),
			featured("Most at risk", risk, (c) => `Health ${c.health} of 100 · ${statusLabel[c.status]} · ${perMonth(c.mrr)}`, "down"),
			featured("Newest trial", trial, (c) => `Started ${since(c.signedUp, now)}${c.trialEnds === undefined ? "" : `, ends ${since(c.trialEnds, now)}`}`),
		),
		!loading && (failed.length > 0
			? h.section.attrs({ "aria-labelledby": "failed-title", ...sx(styles.callout) }).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.calloutIcon) }).children(FrameIcon(h, "flag", 18)),
				h.div.attrs(sx(styles.calloutText)).children(
					h.h2.attrs({ id: "failed-title", ...sx(styles.calloutTitle, styles.cardTitle) }).children(`${count(failed.length, "payment")} failed · ${money(atStake)} a month at stake`),
					h.p.attrs(sx(styles.calloutHint)).children(failed.map((f) => f.name).join(", "), ". Cards are retried on their own in 3 days, or now."),
				),
				Button(h, { tone: "primary", size: "sm", style: styles.pressable }).attrs({ "aria-busy": model.retrying ? "true" : undefined, disabled: model.retrying ? "" : undefined })
					.on("click", OverviewPageMessage.ClickedRetryAll()).children(model.retrying ? "Retrying…" : failed.length === 1 ? "Retry payment" : "Retry all"),
			)
			: h.section.attrs({ "aria-labelledby": "failed-title", ...sx(styles.callout, styles.calloutCalm) }).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.calloutIcon, styles.calloutIconCalm) }).children(FrameIcon(h, "check", 18)),
				h.div.attrs(sx(styles.calloutText)).children(
					h.h2.attrs({ id: "failed-title", ...sx(styles.calloutTitle, styles.cardTitle) }).children("Every payment went through"),
					h.p.attrs(sx(styles.calloutHint)).children("Failed charges show here, with a way to retry them."),
				),
				h.a.attrs({ href: DashboardRoute.print(DashboardRoute.Billing()) }).children("Open billing"),
			)),
		h.section.attrs({ "aria-labelledby": "accounts-title", ...sx(styles.card) }).children(
			h.div.attrs(sx(styles.cardHead)).children(
				h.h2.attrs({ id: "accounts-title", ...sx(styles.cardTitle) }).children("Largest accounts"),
				h.a.attrs({ href: DashboardRoute.print(DashboardRoute.Customers()), ...sx(styles.more) }).children(`All ${count(customers.length, "account")}`),
			),
			customers.length === 0 && !AsyncResult.isSuccess(h.queries.customers)
				? EmptyState(h, { title: "Loading accounts…" })
				: h.div.attrs(sx(styles.tableWrap)).children(h.table.attrs(sx(styles.table)).children(
					h.thead.children(h.tr.children(header("name", "Account"), header("plan", "Plan", false, true), header("mrr", "MRR", true), header("health", "Health", true), header("lastActive", "Last active", true, true))),
					h.tbody.children(sorted.map((c) => h.tr.key(c.id).attrs(sx(styles.row, c.id === selected && styles.rowCurrent)).children(
						h.td.attrs(sx(styles.td, styles.nameCell)).children(
							h.button.attrs({ type: "button", "aria-current": c.id === selected ? "true" : undefined, ...sx(styles.nameButton) }).on("click", pick(c.id)).children(
								Avatar(h, { id: c.id, name: c.name, size: "xs", decorative: true }),
								h.span.attrs({ title: c.name, ...sx(styles.name) }).children(c.name),
							),
						),
						h.td.attrs(sx(styles.td, styles.optional)).children(Badge(h, { size: "sm", tone: c.plan === "Enterprise" ? "accent" : "neutral" }).children(c.plan)),
						h.td.attrs(sx(styles.td, styles.end)).children(c.status === "trial" ? "Trial" : money(c.mrr)),
						h.td.attrs(sx(styles.td, styles.end)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.health, healthTone(c.health)) }), String(c.health)),
						h.td.attrs(sx(styles.td, styles.end, styles.optional)).children(since(c.lastActive, now)),
					))),
				)),
			h.p.attrs(sx(frame.hint)).children(`Pick an account to see it in the side panel. ${percent(customers.filter(atRisk).length / Math.max(1, customers.length), 0)} of accounts are at risk.`),
		),
		)
		return h.div.attrs(sx(frame.page)).children(
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.intro)).children(
					h.div.attrs(sx(styles.introText)).children(
						h.h1.attrs(sx(frame.title)).children("Overview"),
						h.p.attrs(sx(frame.hint)).children(`How revenue and accounts moved, ${formatRange(range, localeOf(h, undefined) ?? "en-US")}.`),
					),
					DateRangePicker(h, {
						key: "period",
						props: { label: "Period", hideLabel: true, value: range, today, max: today, locale: localeOf(h, undefined) ?? "en-US",
							presets: ["last-7", "last-30", "this-month", "last-month", "this-quarter"] },
						onEmit: { RequestedChange: ({ value }) => OverviewPageMessage.PickedRange({ range: value }) },
					}),
				),
				QueryView(h, AsyncResult.all({ overview: result, customers: h.queries.customers }), {
					label: "Loading the overview",
					fill: true,
					loading: () => content(),
					copy: { Unreachable: "Couldn’t load the overview." },
					retry: OverviewPageMessage.ClickedRetry(),
					ready: () => content(),
				}),
			)),
		)
	},
})

export const OverviewPage = OverviewPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetOverview.layer, ListCustomers.layer, RetryPayments.layer).pipe(Layer.provide(DashboardLive))))
