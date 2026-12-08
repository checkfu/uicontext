import { Component, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { BarList } from "../../../../BarList.ts"
import { Stat } from "../../../../charts/Stat.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { CycleProgress } from "../../components/CycleProgress.ts"
import { teamOrFirst, TeamTabs } from "../../components/TeamTabs.ts"
import { insightsOf, teamIssues } from "../../domain/Insights.ts"
import { cycleName, type Workspace, emptyWorkspace, activeTeams, startingTeams } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"

// `/insights?team=`: how a team is doing. Points closed this week against the weeks before, how long
// work takes from started to done, the current cycle's burn-up over the team's issues, and the open
// work on each person. Every number comes from the issues; nothing is stored for it.

export const InsightsPageMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

const narrow = "@container (max-width: 760px)"
const styles = stylex.create({
	body: { display: "grid", gap: space.lg, width: "100%", maxWidth: 1080, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg } },
	content: { display: "grid", gap: space.lg, minWidth: 0 },
	stats: { display: "grid", gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", [narrow]: "minmax(0, 1fr)" }, gap: space.md },
	grid: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", [narrow]: "minmax(0, 1fr)" }, gap: space.md },
	card: { display: "grid", gap: space.md, alignContent: "start", minWidth: 0, padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	// beside the two shorter cards, on a wide page
	tall: { gridRow: { default: "span 2", [narrow]: "auto" }, alignSelf: "start" },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
})

const days = { style: "unit", unit: "day", digits: 1 } as const
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`

const Card = <M>(h: Html.H<M>, id: string, title: string, hint: string, body: View.Content<M>, tall = false) =>
	h.section.attrs({ "aria-labelledby": id, ...sx(styles.card, tall && styles.tall) }).children(
		h.h2.attrs({ id, ...sx(styles.title) }).children(title),
		h.p.attrs(sx(styles.hint)).children(hint),
		body,
	)

export const InsightsPageNoDeps = Html.component({
	name: "InsightsPage",
	props: Schema.Struct({ team: Schema.NullOr(Schema.String), now: Schema.String }),
	model: Schema.Struct({}),
	message: InsightsPageMessage,
	reads: { locale: localeSource },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: { ClickedRetry: ($) => $.run(ReloadIssues.make()) },
	view: (h) => {
		const { now } = h.props
		const locale = localeOf(h, undefined) ?? "en-US"
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const teams = activeTeams(workspace)
		const team = teamOrFirst(teams, h.props.team) ?? startingTeams[0]!
		const ready = () => {
			const it = insightsOf(issues, team.id, workspace, now, locale)
			const thisWeek = it.weeks.at(-1)!
			const lastWeek = it.weeks.at(-2)!
			const recentCycle = it.cycleTimes.reduce((n, b) => n + b.value, 0)
			return h.div.attrs(sx(styles.content)).children(
				h.div.attrs(sx(styles.stats)).children(
					Stat(h, {
						label: "Points closed, last 7 days",
						value: thisWeek.points,
						change: { value: thisWeek.points - lastWeek.points, period: "vs the 7 days before", as: "absolute" },
						trend: it.weeks.map((w) => w.points),
						locale,
					}),
					Stat(h, {
						label: "Median cycle time",
						value: it.cycleTime,
						format: days,
						good: "down",
						...(it.cycleTime === null || it.cycleTimeBefore === null ? {} : { change: { value: it.cycleTime - it.cycleTimeBefore, period: `vs the ${it.weeks.length} weeks before`, as: "absolute" as const } }),
						locale,
					}),
					Stat(h, { label: "Open issues", value: it.open, locale }),
				),
				it.cycle !== null && Card(h, "insights-cycle", cycleName(it.cycle), `${team.name}'s issues in the current cycle: scope, started and done, day by day.`,
					CycleProgress(h, { cycle: it.cycle, issues: teamIssues(issues, team.id), states: workspace.states, now, height: 220 })),
				h.div.attrs(sx(styles.grid)).children(
					Card(h, "insights-load", "Workload", "Open points on each person, with how many issues they hold.",
						BarList(h, {
							label: "Open points by person",
							items: it.workload.map((l) => ({ id: l.id, label: l.label, value: l.value, columns: [String(l.issues)] })),
							headings: ["Person", "Points", "Issues"],
							locale,
						}), true),
					Card(h, "insights-cycle-time", "Cycle time", recentCycle === 0 ? `Nothing closed in the last ${it.weeks.length} weeks.` : `From started to done, over the ${plural(recentCycle, "issue")} closed in the last ${it.weeks.length} weeks.`,
						BarList(h, { label: "Issues by cycle time", items: it.cycleTimes, sorted: false, locale })),
					Card(h, "insights-weeks", "Closed per week", "Points closed in each 7 days, the latest last.",
						BarList(h, {
							label: "Points closed per week",
							items: it.weeks.map((w) => ({ id: w.start, label: w.label, value: w.points, columns: [String(w.issues)] })),
							headings: ["Week", "Points", "Issues"],
							sorted: false,
							locale,
						})),
				),
			)
		}
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Insights" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				TeamTabs(h, teams, team, (id) => IssueTrackerRoute.print(IssueTrackerRoute.Insights({ search: { team: id } }))),
				QueryView(h, AsyncResult.all({ issues: h.queries.issues, workspace: h.queries.workspace }), {
					label: "Loading insights",
					loading: () => SkeletonList(h, { label: "Loading insights", shape: "rows", count: 4 }),
					copy: { Unreachable: "Couldn’t load the insights." },
					retry: InsightsPageMessage.ClickedRetry(),
					ready,
				}),
			)),
		)
	},
})

export const InsightsPage = InsightsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, GetWorkspace.layer).pipe(Layer.provide(IssuesLive)),
))
