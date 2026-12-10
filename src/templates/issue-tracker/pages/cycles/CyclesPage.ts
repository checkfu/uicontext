import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { GlyphView } from "../../../../Glyph.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { CapacityMeter, cycleDates, cycleWhen, CycleProgress } from "../../components/CycleProgress.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { cycleName, cycleState, cycleTotals, type Workspace, emptyWorkspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/cycles`: the cycles on a line, the next one on top. Each shows how full it is against the
// team's capacity and its scope; the current one opens out into its burn-up. A cycle's name opens
// its page, where its issues are and its unfinished work moves to the next.

export const CyclesPageMessage = UiSchema.TaggedEnum({
	RequestedCommand: { id: Schema.String },
	ClickedRetry: {},
})

const styles = stylex.create({
	body: { width: "100%", maxWidth: 1080, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, boxSizing: "border-box" },
	list: { display: "grid", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	card: { display: "grid", gap: space.lg, padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	cardCurrent: { borderColor: color.controlLine },
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, rowGap: space.sm },
	name: {
		display: "inline-flex", alignItems: "center", gap: space.sm, color: color.fg, fontSize: font.base, fontWeight: weight.semibold, textDecoration: "none", borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, textUnderlineOffset: 3,
		transitionProperty: "color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
	},
	dates: { color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	tag: { display: "inline-flex", alignItems: "center", height: density.chip, paddingInline: space.sm, borderRadius: corner.pill, backgroundColor: color.selected, color: color.muted, fontSize: font.xs, fontWeight: weight.medium },
	end: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.lg, marginInlineStart: "auto", color: color.muted, fontSize: font.sm },
	figure: { color: color.fg, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums" },
	loading: { padding: space.xl },
})

const order: Record<string, number> = { upcoming: 0, current: 1, completed: 2 }
const tagOf = { current: "Current", upcoming: "Upcoming", completed: "Completed" } as const

export const CyclesPageNoDeps = Html.component({
	name: "CyclesPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({}),
	message: CyclesPageMessage,
	events: PageEvents,
	reads: { locale: localeSource },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
		RequestedCommand: ($, { id }) => {
			const command = commandOf(id)
			switch (command?._tag) {
				case "go": return $.run(Router.push(IssueTrackerRoute, command.route).pipe(Command.asNoop))
				case "create": return $.emit(PageEvents.RequestedCreate({ values: {} }))
				case "shortcuts": return $.emit(PageEvents.RequestedShortcuts())
				default: return $.model
			}
		},
	},
	view: (h) => {
		const { now } = h.props
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const cycles = [...workspace.cycles].sort((a, b) => order[cycleState(a, now)]! - order[cycleState(b, now)]! || b.number - a.number)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Cycles" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				QueryView(h, AsyncResult.all({ issues: h.queries.issues, workspace: h.queries.workspace }), {
					label: "Loading cycles",
					fill: true,
					loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading cycles", shape: "rows", count: 3 })),
					isEmpty: () => cycles.length === 0,
					empty: () => EmptyState(h, { headingLevel: 2, title: "No cycles yet", hint: "Cycles are two-week stretches of planned work. Your backend creates them." }),
					copy: { Unreachable: "Couldn’t load the cycles." },
					retry: CyclesPageMessage.ClickedRetry(),
					ready: () => h.ol.attrs({ "aria-label": "Cycles", ...sx(styles.list) }).children(...cycles.map((cycle) => {
							const state = cycleState(cycle, now)
							const totals = cycleTotals(cycle, issues, workspace.states)
							const progress = totals.scope === 0 ? 0 : totals.completed / totals.scope
							return h.li.key(cycle.id).attrs({ "aria-labelledby": `cycle-${cycle.id}`, ...sx(styles.card, state === "current" && styles.cardCurrent) }).children(
								h.div.attrs(sx(styles.head)).children(
									h.a.attrs({ id: `cycle-${cycle.id}`, href: IssueTrackerRoute.print(IssueTrackerRoute.Cycle({ params: { id: cycle.id } })), ...sx(styles.name) }).children(
										GlyphView(h, { _tag: "Ring", color: "#6366f1", progress, dashed: state === "upcoming", label: `${Math.round(progress * 100)}% complete` }),
										cycleName(cycle),
									),
									h.span.attrs(sx(styles.tag)).children(tagOf[state]),
									h.span.attrs(sx(styles.dates)).children(cycleDates(cycle, localeOf(h, undefined) ?? "en-US")),
									h.span.attrs(sx(styles.end)).children(
										CapacityMeter(h, cycle, issues, workspace.states),
										h.span.children(h.span.attrs(sx(styles.figure)).children(String(totals.scope)), " points in scope"),
										state === "current" && h.span.children(cycleWhen(cycle, now)),
									),
								),
								state === "current" && CycleProgress(h, { cycle, issues, states: workspace.states, now, height: 200 }),
							)
						})),
				}),
			)),
			TrackerCommands(h, {
				commands: navigationCommands(issues, AsyncResult.getOrElse(h.queries.views, () => []), workspace, now),
				onCommand: (id) => CyclesPageMessage.RequestedCommand({ id }),
			}),
		)
	},
})

export const CyclesPage = CyclesPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer).pipe(Layer.provide(IssuesLive)),
))
