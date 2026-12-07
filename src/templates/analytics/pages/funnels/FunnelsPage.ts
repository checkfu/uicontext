import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { CohortTable } from "../../../../CohortTable.ts"
import { Funnel, funnelRates } from "../../../../charts/Funnel.ts"
import { DateRange } from "../../../../dates/DateMath.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame } from "../../../../AppFrame.ts"
import { count, day, localDate, percent, signedPercent } from "../../components/format.ts"
import { type Funnels, Segment } from "../../domain/Analytics.ts"
import { GetFunnels } from "../../queries/GetFunnels.ts"
import { ReloadReports } from "../../queries/ReloadReports.ts"
import { AnalyticsLive } from "../../services/Analytics.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/funnels`: where people drop off between visiting and paying, against the period before, and
// how many of each week's signups are still around in the weeks after. Pick a step to see its
// conversion from the one before.

const FunnelsPageMessage = UiSchema.TaggedEnum({ PickedStep: { id: Schema.String }, ClickedRetry: {} })

const narrow = "@container (max-width: 640px)"
const styles = stylex.create({
	body: { display: "grid", gap: space.lg, alignContent: "start", width: "100%", maxWidth: 1180, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, [narrow]: space.lg } },
	card: { display: "grid", gap: space.md, alignContent: "start", minWidth: 0, padding: { default: space.xl, [narrow]: space.lg }, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		borderRadius: corner.card, backgroundColor: color.panel },
	head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	sub: { margin: 0, color: color.muted, fontSize: font.sm, maxWidth: "65ch" },
	figure: { fontVariantNumeric: "tabular-nums", color: color.fg, fontWeight: weight.semibold },
	up: { color: color.success },
	down: { color: color.danger },
})


export const FunnelsPageNoDeps = Html.component({
	name: "FunnelsPage",
	props: Schema.Struct({ range: DateRange, compare: Schema.Boolean, segment: Segment, now: Schema.String }),
	model: Schema.Struct({ step: Schema.NullOr(Schema.String) }),
	message: FunnelsPageMessage,
	reads: { locale: localeSource },
	queries: { funnels: { query: GetFunnels, args: ({ props }) => ({ range: props.range, segment: props.segment }) } },
}).make({
	init: () => ({ step: null }),
	update: {
		PickedStep: ($, { id }) => $.evolve({ step: $.model.step === id ? null : id }),
		ClickedRetry: ($) => $.run(ReloadReports.make()),
	},
	view: (h, model) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const today = localDate(h.props.now)
		const result = h.queries.funnels
		const ready = ({ steps, previous, cohorts }: Funnels) => {
			const overall = (list: typeof steps) => (list[0]!.users === 0 ? 0 : list.at(-1)!.users / list[0]!.users)
			const now = overall(steps)
			const before = previous[0]?.users === 0 ? null : overall(previous)
			const rates = funnelRates(steps.map((s) => ({ id: s.id, label: s.label, value: s.users })))
			const picked = model.step === null ? undefined : rates.find((r) => r.id === model.step)
			return [
				h.section.key("funnel").attrs({ "aria-labelledby": "funnel", ...sx(styles.card) }).children(
					h.div.attrs(sx(styles.head)).children(
						h.h2.attrs({ id: "funnel", ...sx(styles.title) }).children("Signup to paid"),
						h.p.attrs(sx(styles.sub)).children(
							h.span.attrs(sx(styles.figure)).children(percent(now, 2, locale)), " of visitors upgrade",
							h.props.compare && before !== null && h.span.attrs(sx(now >= before ? styles.up : styles.down)).children(` (${signedPercent(before === 0 ? 0 : (now - before) / before, locale)} vs the period before)`),
						),
					),
					Funnel(h, {
						label: "Signup to paid funnel",
						steps: steps.map((s) => ({ id: s.id, label: s.label, value: s.users })),
						...(model.step === null ? {} : { selected: model.step }),
						select: (id) => FunnelsPageMessage.PickedStep({ id }),
						locale: localeOf(h, undefined) ?? "en-US",
					}),
					h.p.attrs({ "aria-live": "polite", ...sx(styles.sub) }).children(picked === undefined
						? "Pick a step to see how many made it from the one before."
						: `${count(steps.find((s) => s.id === picked.id)?.users ?? 0, "person", "people", locale)} reached “${picked.label}”.`),
				),
				h.section.key("retention").attrs({ "aria-label": "Weekly retention", ...sx(styles.card) }).children(
					CohortTable(h, {
						key: "retention",
						props: {
							id: "retention-table",
							label: "Weekly retention",
							period: "Week",
							cohorts: cohorts.map((c) => ({
								id: c.week,
								label: `Week of ${day(c.week, today, locale)}`,
								size: c.users,
								values: c.retained.filter((share) => share !== null).map((share) => Math.round(share * c.users)),
							})),
							locale: localeOf(h, undefined) ?? "en-US",
						},
					}),
					h.p.attrs(sx(styles.sub)).children("Each row is a week’s signups; each cell, the share of them active that many weeks later."),
				),
			]
		}
		return h.div.attrs({ "aria-busy": AsyncResult.isSuccess(result) && result.waiting ? "true" : undefined, ...sx(frame.scroll) }).children(h.div.attrs(sx(styles.body)).children(QueryView(h, result, {
			label: "Loading the funnel",
			fill: true,
			loading: () => [
				h.div.key("funnel").attrs(sx(styles.card)).children(SkeletonList(h, { label: "Loading the funnel", shape: "block" })),
				h.div.key("retention").attrs(sx(styles.card)).children(SkeletonList(h, { label: "Loading retention", shape: "rows", count: 8 })),
			],
			isEmpty: ({ steps }) => steps[0]?.users === 0,
			empty: () => EmptyState(h, { headingLevel: 2, title: "No visits in this period", hint: "Pick a longer period, or clear the segment." }),
			copy: { Unreachable: "Couldn’t load the funnel." },
			retry: FunnelsPageMessage.ClickedRetry(),
			ready,
		})))
	},
})

export const FunnelsPage = FunnelsPageNoDeps.pipe(Component.provide(GetFunnels.layer.pipe(Layer.provide(AnalyticsLive))))
