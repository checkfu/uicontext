import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { BarList } from "../../../../native/BarList.ts"
import { layoutOf, layoutSource, pageWidth } from "../../../../native/Layout.ts"
import { localeSource } from "../../../../locale/key.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { Meter } from "../../../../native/Meter.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { StatTile } from "../../../../native/StatTile.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { TileRow } from "../../../../native/TileRow.ts"
import { insightsOf, teamIssues } from "../../domain/Insights.ts"
import { cycleName, cycleTotals, cycleWhen, type Workspace, emptyWorkspace, activeTeams, startingTeams } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"

// A team's numbers on a phone, from the same insights as the web page: points closed this week and
// the weeks before, median cycle time, the current cycle's progress, and the open work on each person.

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { gap: t.space.lg, padding: t.space.lg, paddingBottom: t.space.xxl },
	section: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	heading: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	hint: { ...t.type.meta, color: t.color.muted },
} as const))

const InsightsMessage = UiSchema.TaggedEnum({ PickedTeam: { team: Schema.String }, PressedRetry: {} })

const days = { style: "unit", unit: "day", digits: 1 } as const
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`

export const InsightsScreen = Native.component({
	name: "TrackerInsights",
	props: Schema.Struct({ team: Schema.NullOr(Schema.String), now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ team: Schema.NullOr(Schema.String) }),
	message: InsightsMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: ($) => ({ team: $.props.team }),
	update: {
		PickedTeam: ($, { team }) => $.evolve({ team }),
		PressedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { now, page } = h.props
		const locale = localeRead(h)?.locale
		const teams = activeTeams(AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace))
		const team = teams.find((t) => t.id === model.team) ?? teams[0] ?? startingTeams[0]!
		const width = pageWidth(layoutOf(h), theme.density.sidebar) - theme.space.lg * 2
		const section = (title: string, hint: string, ...body: ReadonlyArray<Native.NoTextInput<typeof InsightsMessage.Type> | false | null>) =>
			h.view.key(title).style(s.section).children(h.text.style(s.heading).prop("role", "heading").children(title), h.text.style(s.hint).children(hint), ...body)
		const ready = () => {
			const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
			const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
			const it = insightsOf(issues, team.id, workspace, now, locale)
			const thisWeek = it.weeks.at(-1)!
			const lastWeek = it.weeks.at(-2)!
			const closed = it.cycleTimes.reduce((n, b) => n + b.value, 0)
			const totals = it.cycle === null ? null : cycleTotals(it.cycle, teamIssues(issues, team.id), workspace.states)
			return [
				TileRow(h, { label: "Key numbers", width, min: 140, tiles: [
					StatTile(h, { label: "Points closed, 7 days", value: thisWeek.points, change: { value: thisWeek.points - lastWeek.points, period: "vs week before", as: "absolute" }, trend: it.weeks.map((w) => w.points), ...(locale === undefined ? {} : { locale }) }),
					StatTile(h, {
						label: "Median cycle time", value: it.cycleTime, format: days, good: "down",
						...(it.cycleTime === null || it.cycleTimeBefore === null ? {} : { change: { value: it.cycleTime - it.cycleTimeBefore, period: `vs prior ${it.weeks.length} weeks`, as: "absolute" as const } }),
						...(locale === undefined ? {} : { locale }),
					}),
				] }),
				it.cycle !== null && totals !== null && section(cycleName(it.cycle), `${team.name}'s issues in it. ${cycleWhen(it.cycle, now)}.`,
					Meter(h, { key: "insights-cycle", label: "Done", value: totals.completed, max: Math.max(totals.scope, 1), valueText: `${totals.completed} of ${totals.scope} points` }),
				),
				section("Workload", "Open points on each person.",
					BarList(h, { label: "Open points by person", items: it.workload.map((l) => ({ id: l.id, label: l.label, value: l.value, columns: [String(l.issues)] })), headings: ["Person", "Points", "Issues"], ...(locale === undefined ? {} : { locale }) })),
				section("Cycle time", closed === 0 ? `Nothing closed in the last ${it.weeks.length} weeks.` : `From started to done, over ${plural(closed, "issue")} closed in the last ${it.weeks.length} weeks.`,
					BarList(h, { label: "Issues by cycle time", items: it.cycleTimes, sorted: false, ...(locale === undefined ? {} : { locale }) })),
				section("Closed per week", "Points closed in each 7 days, the latest last.",
					BarList(h, { label: "Points closed per week", items: it.weeks.map((w) => ({ id: w.start, label: w.label, value: w.points })), sorted: false, ...(locale === undefined ? {} : { locale }) })),
			]
		}
		return h.view.style(s.screen).children(h.scroll.style(s.scroll).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.key("insights").style(s.content).children(
				SegmentedControl(h, {
					key: "team", label: "Team", value: team.id, fullWidth: true, size: "sm", testID: "insights-team",
					options: teams.map((t) => ({ value: t.id, label: t.name })),
					onChange: (id) => InsightsMessage.PickedTeam({ team: id }),
				}),
				QueryView(h, AsyncResult.all({ issues: h.queries.issues, workspace: h.queries.workspace }), {
					label: "Loading insights",
					retry: InsightsMessage.PressedRetry(),
					ready: () => h.view.style({ gap: theme.space.lg }).children(...ready()),
				}),
			),
		))
	},
})
