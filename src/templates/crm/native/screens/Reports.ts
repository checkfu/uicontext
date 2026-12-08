import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { ChartSeries } from "../../../../charts/Data.ts"
import { addMonths, type DateRange, previousPeriod, startOfMonth } from "../../../../dates/DateMath.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { Chart } from "../../../../native/Chart.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { TileRow } from "../../../../native/TileRow.ts"
import { count, daysBetween, localDate, money, moneyShort, percentOf } from "../../components/format.ts"
import { type Deal, isOpen, stages, team, weighted } from "../../domain/Crm.ts"
import { ReloadCrm } from "../../queries/ReloadCrm.ts"
import { ListDeals } from "../../queries/ListDeals.ts"

// How sales is doing, on a phone: won, deals won, win rate and days to win over the last 3, 6 or 12
// months against the months before, then won and lost by month, the open pipeline by stage, and
// each teammate's numbers. Everything comes from the deals, as on the web.

const Months = Schema.Literals(["3", "6", "12"])
const Measure = Schema.Literals(["amount", "count"])

const ReportsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedMonths: { months: Schema.String },
	PickedMeasure: { measure: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.lg, gap: t.space.lg, paddingBottom: t.space.xxl },
	// TileRow sets its width
	stat: { padding: t.space.md, gap: t.space.xxs, borderRadius: t.corner.card, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	statLabel: { ...t.type.meta, color: t.color.muted },
	statValue: { ...t.type.section, color: t.color.fg, fontVariant: ["tabular-nums"] },
	statChange: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	good: { color: t.color.success },
	bad: { color: t.color.danger },
	card: { padding: t.space.lg, gap: t.space.md, borderRadius: t.corner.card, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	cardTitle: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	cardHint: { ...t.type.meta, color: t.color.muted },
	person: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingVertical: t.space.sm },
	personText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	personName: { ...t.type.body, color: t.color.fg },
	personMeta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	personWon: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg, fontVariant: ["tabular-nums"] },
} as const))

const monthsOf = (range: DateRange) => {
	const out: Array<string> = []
	for (let m = startOfMonth(range.start); m <= range.end; m = addMonths(m, 1)) out.push(m.slice(0, 7))
	return out
}
const monthLabel = (ym: string) => formatTime(`${ym}-15T12:00:00Z`, { locale: "en-US" }, { month: "short", timeZone: "UTC" })

/** Won and lost deals that closed in `range`, and the numbers every card reads. */
const summarize = (deals: ReadonlyArray<Deal>, range: DateRange) => {
	const closed = deals.filter((d) => !isOpen(d.stage) && d.closeDate >= range.start && d.closeDate <= range.end)
	const won = closed.filter((d) => d.stage === "won")
	const lost = closed.filter((d) => d.stage === "lost")
	const cycles = won.map((d) => daysBetween(d.createdAt, d.closedAt ?? d.createdAt)).filter((n) => n >= 0)
	return {
		won, lost,
		wonAmount: won.reduce((n, d) => n + (d.amount ?? 0), 0),
		winRate: closed.length === 0 ? null : won.length / closed.length,
		cycle: cycles.length === 0 ? null : Math.round(cycles.reduce((n, c) => n + c, 0) / cycles.length),
	}
}

const change = (now: number | null, before: number | null) => (now === null || before === null || before === 0 ? undefined : (now - before) / before)

export const ReportsScreen = Native.component({
	name: "ReportsScreen",
	props: Schema.Struct({ now: Schema.String, width: Schema.Number, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ months: Months, measure: Measure }),
	message: ReportsMessage,
	reads: { theme: themeSource },
	queries: { deals: { query: ListDeals, args: () => ({}) } },
}).make({
	init: () => ({ months: "6", measure: "amount" }),
	update: {
		PressedRetry: ($) => $.run(ReloadCrm.make()),
		PickedMonths: ($, { months }) => $.evolve({ months: Schema.is(Months)(months) ? months : "6" }),
		PickedMeasure: ($, { measure }) => $.evolve({ measure: Schema.is(Measure)(measure) ? measure : "amount" }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const today = localDate(h.props.now)
		const result = h.queries.deals
		// the card's inside: the screen's width less the screen's and the card's padding and borders
		const width = Math.max(280, (h.props.width || 390) - theme.space.lg * 4 - 2)
		const range: DateRange = { start: startOfMonth(addMonths(today, -(Number(model.months) - 1))), end: today }
		const head = h.view.style({ gap: theme.space.md }).children(
			SegmentedControl(h, {
				key: "period",
				label: "Period",
				value: model.months,
				fullWidth: true,
				options: [{ value: "3", label: "3 months" }, { value: "6", label: "6 months" }, { value: "12", label: "12 months" }],
				onChange: (months) => ReportsMessage.PickedMonths({ months }),
			}),
		)
		const page = h.props.page
		if (!AsyncResult.isSuccess(result)) {
			return h.scroll.style(s.screen).pipe(pageScroll(h, page)).children(LargeTitle(h, page), h.view.key("report").style(s.content).children(head, QueryView(h, result, { label: "Loading the report", retry: ReportsMessage.PressedRetry(), ready: () => null })))
		}
		const deals = result.value
		if (deals.length === 0) {
			return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "Nothing to report yet", hint: "Reports fill in as deals are won and lost." }))
		}
		const now = summarize(deals, range)
		const before = summarize(deals, previousPeriod(range))
		const value = (list: ReadonlyArray<Deal>) => (model.measure === "amount" ? list.reduce((n, d) => n + (d.amount ?? 0), 0) : list.length)
		const byMonth = monthsOf(range)
		const outcomes: ReadonlyArray<ChartSeries> = [
			{ id: "won", label: "Won", color: 3, points: byMonth.map((m) => ({ x: monthLabel(m), y: value(now.won.filter((d) => d.closeDate.startsWith(m))) })) },
			{ id: "lost", label: "Lost", color: 8, points: byMonth.map((m) => ({ x: monthLabel(m), y: value(now.lost.filter((d) => d.closeDate.startsWith(m))) })) },
		]
		const open = deals.filter((d) => isOpen(d.stage))
		const byStage: ReadonlyArray<ChartSeries> = [
			{ id: "amount", label: "Amount", color: 1, points: stages.filter((st) => st.open).map((st) => ({ x: st.label, y: open.filter((d) => d.stage === st.value).reduce((n, d) => n + (d.amount ?? 0), 0) })) },
			{ id: "weighted", label: "Weighted", color: "quiet", points: stages.filter((st) => st.open).map((st) => ({ x: st.label, y: Math.round(open.filter((d) => d.stage === st.value).reduce((n, d) => n + weighted(d), 0)) })) },
		]
		const money0 = { style: "currency", currency: "USD", digits: 0 } as const

		const stat = (label: string, shown: string, delta: number | undefined, good: "up" | "down" = "up", absolute = false) => {
			const better = delta === undefined || delta === 0 ? null : (delta > 0) === (good === "up")
			const said = delta === undefined ? "" : `${delta > 0 ? "+" : ""}${absolute ? `${Math.round(delta * 100)} pts` : percentOf(delta)}`
			return h.view.key(label).style(s.stat).prop("accessible", true).prop("accessibilityLabel", `${label}: ${shown}${said === "" ? "" : `, ${said} on the months before`}`).children(
				h.text.style(s.statLabel).children(label),
				h.text.style(s.statValue).children(shown),
				said !== "" && h.text.style({ ...s.statChange, ...(better === null ? {} : better ? s.good : s.bad) }).children(`${said} vs before`),
			)
		}
		const people = team.map((t) => ({ t, sum: summarize(deals.filter((d) => d.owner === t.id), range), pipe: open.filter((d) => d.owner === t.id).reduce((n, d) => n + (d.amount ?? 0), 0) }))
			.sort((a, b) => b.sum.wonAmount - a.sum.wonAmount)

		return h.scroll.style(s.screen).prop("testID", "crm-reports").pipe(pageScroll(h, page)).children(LargeTitle(h, page), h.view.key("report").style(s.content).children(
			head,
			TileRow(h, { label: "Summary", width: (h.props.width || 390) - theme.space.lg * 2, tiles: [
				stat("Won", moneyShort(now.wonAmount), change(now.wonAmount, before.wonAmount)),
				stat("Deals won", String(now.won.length), change(now.won.length, before.won.length)),
				stat("Win rate", now.winRate === null ? "—" : percentOf(now.winRate), now.winRate === null || before.winRate === null ? undefined : now.winRate - before.winRate, "up", true),
				stat("Days to win", now.cycle === null ? "—" : `${now.cycle} days`, change(now.cycle, before.cycle), "down"),
			] }),
			h.view.key("won-lost").style(s.card).children(
				h.text.style(s.cardTitle).prop("role", "heading").children("Won and lost by month"),
				SegmentedControl(h, {
					key: "measure",
					label: "Measure",
					size: "sm",
					value: model.measure,
					fullWidth: true,
					options: [{ value: "amount", label: "Amount" }, { value: "count", label: "Deals" }],
					onChange: (measure) => ReportsMessage.PickedMeasure({ measure }),
				}),
				Chart(h, {
					type: "bar",
					label: "Won and lost by month",
					series: outcomes,
					...(model.measure === "amount" ? { format: money0 } : {}),
					width,
					height: 220,
					empty: "No deals closed in this period.",
					testID: "won-lost-chart",
				}),
			),
			h.view.key("by-stage").style(s.card).children(
				h.text.style(s.cardTitle).prop("role", "heading").children("Open pipeline by stage"),
				h.text.style(s.cardHint).children(count(open.length, "open deal", "open deals")),
				Chart(h, { type: "bar", horizontal: true, label: "Open pipeline by stage", series: byStage, format: money0, width, height: 240, empty: "No open deals." }),
			),
			h.view.key("by-owner").style(s.card).children(
				h.text.style(s.cardTitle).prop("role", "heading").children("By teammate"),
				...people.map(({ t, sum, pipe }, i) =>
					h.view.key(t.id).style(s.person).prop("accessible", true)
						.prop("accessibilityLabel", `${t.name}: won ${money(sum.wonAmount)}, ${count(sum.won.length, "deal")}, ${money(pipe)} open`)
						.children(
							Avatar(h, { id: t.id, name: t.name, size: "md", decorative: true }),
							h.view.style(s.personText).children(
								h.text.style(s.personName).prop("numberOfLines", 1).children(t.name),
								h.text.style(s.personMeta).children(`${count(sum.won.length, "deal")} won · ${sum.winRate === null ? "no win rate" : `${percentOf(sum.winRate)} win rate`} · ${moneyShort(pipe)} open`),
							),
							h.text.style(s.personWon).children(moneyShort(sum.wonAmount)),
							i < people.length - 1 && RowSeparator(h, { inset: 32 + themeOf(h).space.md }),
						)),
			),
		))
	},
})
