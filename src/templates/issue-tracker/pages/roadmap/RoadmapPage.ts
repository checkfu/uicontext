import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { only } from "../../../../Emit.ts"
import { localeOf } from "../../../../Locale.ts"
import { Menu } from "../../../../Menu.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { Switch } from "../../../../Switch.ts"
import { sx } from "../../../../Sx.ts"
import { Timeline } from "../../../../Timeline.ts"
import { color, font, space, weight } from "../../../../tokens.stylex.ts"
import { personOptions } from "../../domain/Issue.ts"
import { emptyWorkspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { GROUPINGS, HEALTH_OPTIONS, roadmapFields, roadmapOf, STATUS_OPTIONS } from "../../roadmap.ts"
import { ANY, RoadmapFilter, RoadmapLogic, RoadmapMessage } from "../../roadmap-board.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ScheduleProject } from "../../writes.ts"

// `/roadmap`: every project as a bar from its start to its target, under the initiative that holds it
// (or by status or lead), with a line from each project to the ones it holds up. Dragging a bar or an
// edge moves the project's dates; a refusal puts the bar back with the reason. Under the bars, where
// a late blocker pushes a project, and by how many days. ../../roadmap.ts has the logic.

const styles = stylex.create({
	body: { width: "100%", maxWidth: 1180, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, boxSizing: "border-box", display: "grid", gap: space.lg },
	toolbar: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm },
	timeline: { display: "flex", flexDirection: "column", height: { default: 460, "@container (max-width: 639px)": 380 } },
	forecast: { display: "grid", gap: space.xs },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	lines: { display: "grid", gap: space.xs, margin: 0, padding: 0, listStyle: "none", fontSize: font.sm, color: color.warning },
	loading: { padding: space.xl },
})

export const RoadmapPageNoDeps = Html.component(RoadmapLogic).make({
	view: (h, model) => {
		const { now } = h.props
		const locale = localeOf(h, undefined) ?? "en-US"
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const { live, shown, rows, from, to, dependencies, milestones, forecast } = roadmapOf(workspace, model, now, (id) => IssueTrackerRoute.print(IssueTrackerRoute.Project({ params: { id } })))
		const filter = (key: typeof RoadmapFilter.Type, label: string, options: ReadonlyArray<{ readonly value: string; readonly label: string }>) => {
			const current = model.filters[key]
			const chosen = options.find((o) => o.value === current)?.label ?? "Any"
			return Menu(h, {
				key: `filter:${key}`,
				props: { label: `${label}: ${chosen}`, size: "sm", entries: [{ _tag: "Radio", group: key, label, value: current === "" ? ANY : current, options: [{ value: ANY, label: "Any" }, ...options] }] },
				onEmit: only({ RequestedPickRadio: ({ value }) => RoadmapMessage.PickedFilter({ key, value }) }),
			})
		}
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Roadmap" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs({ role: "toolbar", "aria-label": "Roadmap options", ...sx(styles.toolbar) }).children(
					SegmentedControl(h, { key: "grouping", label: "Group by", size: "sm", value: model.grouping, options: GROUPINGS.map((g) => ({ value: g.value, label: g.label })), onChange: (grouping) => RoadmapMessage.PickedGrouping({ grouping }) }),
					filter("health", "Health", HEALTH_OPTIONS),
					filter("status", "Status", STATUS_OPTIONS),
					filter("lead", "Lead", personOptions),
					Switch(h, { size: "sm", label: "Hide completed", checked: model.filters.hideCompleted, onToggle: (on) => RoadmapMessage.ToggledHideCompleted({ on }) }),
				),
				QueryView(h, h.queries.workspace, {
					label: "Loading the roadmap",
					fill: true,
					loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading the roadmap", shape: "rows", count: 4 })),
					isEmpty: () => shown.length === 0,
					empty: () => EmptyState(h, live.length === 0
						? { headingLevel: 2, title: "No projects yet", hint: "Make a project and give it dates, and it shows here." }
						: { headingLevel: 2, title: "No projects match", hint: "Loosen a filter to see more." }),
					copy: { Unreachable: "Couldn’t load the roadmap." },
					retry: RoadmapMessage.PressedRetry(),
					ready: () => [
						h.div.attrs(sx(styles.timeline)).children(Timeline(h, {
							key: `roadmap:${model.grouping}`,
							props: {
								label: "Roadmap", agentId: "issue-tracker-roadmap", records: rows, fields: roadmapFields(personOptions),
								view: { start: "start", end: "target" }, bar: ["lead", "health"],
								from, to, scale: model.scale, today: now.slice(0, 10), locale, outcomes: model.outcomes,
								dependencies, milestones,
							},
							onEmit: only({
								RequestedOpen: ({ item }) => RoadmapMessage.RequestedOpen({ item }),
								RequestedEdit: ({ request, item, key, value }) => RoadmapMessage.RequestedEdit({ request, item, key, value }),
								RequestedRange: ({ from, to }) => RoadmapMessage.RequestedRange({ from, to }),
								RequestedScale: ({ scale }) => RoadmapMessage.RequestedScale({ scale }),
							}),
						})),
						forecast.length > 0 && h.section.attrs({ "aria-labelledby": "roadmap-forecast", ...sx(styles.forecast) }).children(
							h.h2.attrs({ id: "roadmap-forecast", ...sx(styles.heading) }).children("Where it will probably land"),
							h.ul.attrs({ "aria-label": "Late projects", ...sx(styles.lines) }).children(...forecast.map((line) => h.li.key(line.id).children(line.text))),
						),
					],
				}),
			)),
		)
	},
})

export const RoadmapPage = RoadmapPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetWorkspace.layer, ScheduleProject.layer).pipe(Layer.provide(IssuesLive)),
))
