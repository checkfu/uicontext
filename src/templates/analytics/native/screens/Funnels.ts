import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { funnelRates } from "../../../../charts/Shapes.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { Chart } from "../../../../native/Chart.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themeOf, themeSource } from "../../../../native/Theme.ts"
import { count, day, localDate, percent, signedPercent } from "../../components/format.ts"
import type { Funnels } from "../../domain/Analytics.ts"
import { GetFunnels } from "../../queries/GetFunnels.ts"
import { ReloadReports } from "../../queries/ReloadReports.ts"
import { Card, changeColor, chartWidth, Row, styles } from "../parts.ts"
import { reportSource } from "../report.ts"

// Funnels on a phone: signup to paid as sideways bars, each step's share of the first and of the
// one before, and weekly retention as a row per week's signups. Press a step to read it.

const FunnelsMessage = UiSchema.TaggedEnum({
	ReadStep: { x: Schema.Union([Schema.String, Schema.Number]) },
	PressedRetry: {},
})

export const FunnelsScreen = Native.component({
	name: "AnalyticsFunnels",
	props: Schema.Struct({}),
	model: Schema.Struct({ step: Schema.NullOr(Schema.String) }),
	message: FunnelsMessage,
	reads: { theme: themeSource, report: reportSource },
	queries: { funnels: { query: GetFunnels, args: ({ reads }) => ({ range: reads.report.range, segment: reads.report.segment }) } },
}).make({
	init: () => ({ step: null }),
	update: {
		ReadStep: ($, { x }) => $.evolve({ step: String(x) }),
		PressedRetry: ($) => $.run(ReloadReports.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = localeRead(h)?.locale ?? "en-US"
		const result = h.queries.funnels
		if (AsyncResult.isFailure(result)) {
			return h.view.style(s.screen).children(h.view.style(s.content).children(
				Callout(h, { tone: "danger", title: "Couldn't load the funnel." }, Button(h, { label: "Try again", onPress: FunnelsMessage.PressedRetry() })),
			))
		}
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(h.view.style(s.loading).prop("role", "progressbar").prop("accessibilityLabel", "Loading the funnel").children(
				...[0, 1].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 220 }))),
			))
		}
		const { steps, previous, cohorts }: Funnels = result.value
		if (steps[0] === undefined || steps[0].users === 0) {
			return h.view.style(s.screen).children(EmptyState(h, { title: "No visits in this period", hint: "Pick a longer period, or clear the segment." }))
		}
		const overall = (list: typeof steps) => (list[0] === undefined || list[0].users === 0 ? 0 : (list.at(-1)?.users ?? 0) / list[0].users)
		const now = overall(steps)
		const before = previous[0] === undefined || previous[0].users === 0 ? null : overall(previous)
		const change = h.reads.report.compare && before !== null && before > 0 ? (now - before) / before : null
		const rates = funnelRates(steps.map((st) => ({ id: st.id, label: st.label, value: st.users })))
		const picked = rates.find((r) => r.label === model.step) ?? rates.at(-1)
		const today = localDate(h.reads.report.now)
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).contentContainerStyle(s.content).prop("testID", "funnels").children(
				Card(h, "Signup to paid", [
					h.text.style(s.statValue).children(`${percent(now, 2, locale)} upgrade`),
					change === null ? null : h.text.style({ ...s.change, color: changeColor(theme, change) }).children(`${signedPercent(change, locale)} vs the period before`),
					Chart(h, {
						type: "bar",
						horizontal: true,
						label: "Signup to paid funnel",
						series: [{ id: "users", label: "People", points: steps.map((st) => ({ x: st.label, y: st.users })) }],
						width: chartWidth(theme, h.reads.report.width),
						height: 44 * steps.length + 30,
						active: model.step,
						onSelect: (x) => FunnelsMessage.ReadStep({ x }),
						locale,
						testID: "funnel-chart",
					}),
					picked === undefined
						? null
						: h.text.style(s.hint).prop("accessibilityLiveRegion", "polite").children(
							`${count(steps.find((st) => st.id === picked.id)?.users ?? 0, "person", "people", locale)} reached ${picked.label}: ${percent(picked.ofFirst, 1, locale)} of the first step, ${percent(picked.fromBefore, 1, locale)} of the one before.`,
						),
				], "funnel"),
				Card(h, "Weekly retention", [
					h.text.style(s.hint).children("Each week's signups, and the share still active one and four weeks later."),
					...cohorts.map((c, i) => Row(h, {
						key: c.week,
						first: i === 0,
						title: `Week of ${day(c.week, today, locale)}`,
						meta: count(c.users, "signup", "signups", locale),
						value: [c.retained[1], c.retained[4]].map((r) => (r === null || r === undefined ? "—" : percent(r, 0, locale))).join(" · "),
						label: `Week of ${day(c.week, today, locale)}, ${count(c.users, "signup", "signups", locale)}. Week 1 ${c.retained[1] === null || c.retained[1] === undefined ? "not yet" : percent(c.retained[1], 0, locale)}, week 4 ${c.retained[4] === null || c.retained[4] === undefined ? "not yet" : percent(c.retained[4], 0, locale)}.`,
					})),
				], "retention"),
			),
		)
	},
})
