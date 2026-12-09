import * as Native from "@effect/ui-native/Native"
import { Component } from "effect/ui"
import { AsyncResult } from "effect/reactivity"
import { Layer } from "effect"
import { only } from "../../../../Emit.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, pageScroll } from "../../../../native/LargeTitle.ts"
import { Menu } from "../../../../native/Menu.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Switch } from "../../../../native/Switch.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { Timeline } from "../../../../native/Timeline.ts"
import { personOptions } from "../../domain/Issue.ts"
import { emptyWorkspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { GROUPINGS, HEALTH_OPTIONS, roadmapFields, roadmapOf, STATUS_OPTIONS } from "../../roadmap.ts"
import { ANY, type RoadmapFilter, RoadmapLogic, RoadmapMessage } from "../../roadmap-board.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ScheduleProject } from "../../writes.ts"

// The roadmap on a phone: the browser's (../../roadmap-board.ts), with the kit's phone Timeline. Group
// by, the filters and Hide completed sit above the bars; dragging a bar moves the project's dates.
// Under the bars, where a late blocker pushes a project.

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { gap: t.space.lg, padding: t.space.lg, paddingBottom: t.space.xxl },
	filters: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	late: { ...t.type.body, color: t.color.warning },
	forecast: { gap: t.space.xs },
} as const))

const RoadmapScreenNoDeps = Native.component(RoadmapLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { now, page } = h.props
		if (!AsyncResult.isSuccess(h.queries.workspace)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.workspace, { label: "Loading the roadmap", fill: true, retry: RoadmapMessage.PressedRetry(), ready: () => null }))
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
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).pipe(pageScroll(h, page)).contentContainerStyle(s.content).children(
				LargeTitle(h, page),
				SegmentedControl(h, { key: "grouping", label: "Group by", size: "sm", fullWidth: true, value: model.grouping, options: GROUPINGS.map((g) => ({ value: g.value, label: g.label })), onChange: (grouping) => RoadmapMessage.PickedGrouping({ grouping }) }),
				h.view.style(s.filters).children(
					filter("health", "Health", HEALTH_OPTIONS),
					filter("status", "Status", STATUS_OPTIONS),
					filter("lead", "Lead", personOptions),
				),
				Switch(h, { label: "Hide completed", checked: model.filters.hideCompleted, onToggle: (on) => RoadmapMessage.ToggledHideCompleted({ on }) }),
				shown.length === 0
					? EmptyState(h, live.length === 0
						? { title: "No projects yet", hint: "Make a project and give it dates, and it shows here." }
						: { title: "No projects match", hint: "Loosen a filter to see more." })
					: Timeline(h, {
						key: `roadmap:${model.grouping}`,
						props: {
							label: "Roadmap", records: rows, fields: roadmapFields(personOptions), view: { start: "start", end: "target" }, bar: ["lead", "health"],
							from, to, scale: model.scale, today: now.slice(0, 10), outcomes: model.outcomes, dependencies, milestones,
						},
						onEmit: only({
							RequestedOpen: ({ item }) => RoadmapMessage.RequestedOpen({ item }),
							RequestedEdit: ({ request, item, key, value }) => RoadmapMessage.RequestedEdit({ request, item, key, value }),
							RequestedRange: ({ from, to }) => RoadmapMessage.RequestedRange({ from, to }),
							RequestedScale: ({ scale }) => RoadmapMessage.RequestedScale({ scale }),
						}),
					}),
				forecast.length > 0 && h.view.style(s.forecast).children(
					h.text.style(s.heading).prop("role", "heading").children("Where it will probably land"),
					...forecast.map((line) => h.text.key(line.id).style(s.late).children(line.text)),
				),
			),
		)
	},
})

export const RoadmapScreen = RoadmapScreenNoDeps.pipe(Component.provide(Layer.mergeAll(GetWorkspace.layer, ScheduleProject.layer).pipe(Layer.provide(IssuesLive))))
