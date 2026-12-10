import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../Avatar.ts"
import { Board } from "../../../../Board.ts"
import { accepted, Outcome, refused } from "../../../../domain/Outcome.ts"
import { Button } from "../../../../Button.ts"
import { showToast, ToastProvider } from "../../../../Toast.ts"
import { ProjectEditor } from "../../components/ProjectEditor.ts"
import type { Item, Property } from "../../../../domain/Record.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Timeline } from "../../../../Timeline.ts"
import { Progress } from "../../../../Progress.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { HealthBadge, shortDate } from "../../components/ProjectParts.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { personOptions } from "../../domain/Issue.ts"
import { addDays, draftOf, latestUpdate, personName, ProjectDraft, projectLabelsOf, projectProgress, projectStatusName, emptyWorkspace, withStatus } from "../../domain/Workspace.ts"
import { SaveProject } from "../../writes.ts"
import { isOverdue, nextMilestone, projectBoardCard, projectBoardFields, projectBoardRecords } from "../../domain/ProjectBoard.ts"
import { Pill } from "../../../../Property.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { ColorDot } from "../../../../ColorDot.ts"

// `/projects`: every project with its health, lead, target date and progress, as a list, on a board
// by status (drag a card to change it), or on a timeline with its milestones. A project's name opens
// its page. A row's name carries the next milestone; a target already past shows in red.

export const ProjectsPageMessage = UiSchema.TaggedEnum({
	PickedLayout: { layout: Schema.Literals(["list", "board", "timeline"]) },
	RequestedStatus: { request: Schema.String, project: Schema.String, draft: ProjectDraft },
	SettledStatus: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	ClickedNewProject: {},
	ClosedNewProject: {},
	CreatedProject: { id: Schema.String, name: Schema.String },
	RequestedOpen: { item: Schema.String },
	RequestedCommand: { id: Schema.String },
	ClickedRetry: {},
})

const narrow = "@container (max-width: 720px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 1180, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, boxSizing: "border-box", display: "grid", gap: space.lg },
	table: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	head: { display: { default: "grid", [narrow]: "none" }, gridTemplateColumns: "minmax(0, 2.2fr) 110px 150px 110px minmax(120px, 1fr)", gap: space.lg, paddingInline: space.md, paddingBlock: space.sm, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	row: {
		display: "grid", gridTemplateColumns: { default: "minmax(0, 2.2fr) 110px 150px 110px minmax(120px, 1fr)", [narrow]: "minmax(0, 1fr) auto" },
		alignItems: "center", gap: { default: space.lg, [narrow]: space.sm }, paddingInline: space.md, paddingBlock: space.md,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":active": color.hover },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
	},
	name: { display: "grid", gap: space.xxs, minWidth: 0 },
	nameLink: {
		display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, color: color.fg, fontWeight: weight.medium, fontSize: font.sm, textDecoration: "none", borderRadius: corner.control,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	nameText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	summary: { color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	labels: { display: "flex", flexWrap: "wrap", gap: space.xs },
	cell: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, color: color.muted, fontSize: font.sm, whiteSpace: "nowrap" },
	hideNarrow: { display: { default: "flex", [narrow]: "none" } },
	late: { color: color.danger },
	lateNote: { fontSize: font.xs, fontWeight: weight.medium },
	timeline: { display: "flex", flexDirection: "column", height: 360 },
	board: { display: "flex", flexDirection: "column", minHeight: 420 },
	loading: { padding: space.xl },
})


const projectFields: ReadonlyArray<Property> = [
	{ key: "start", label: "Start", kind: "date" },
	{ key: "target", label: "Target", kind: "date" },
	{ key: "lead", label: "Lead", kind: "person", options: personOptions },
]

export const ProjectsPageNoDeps = Html.component({
	name: "ProjectsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ layout: Schema.Literals(["list", "board", "timeline"]), creating: Schema.Boolean, outcomes: Schema.Array(Outcome) }),
	message: ProjectsPageMessage,
	events: PageEvents,
	reads: { locale: localeSource, toast: { provider: ToastProvider, optional: true } },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ layout: "list" as const, creating: false, outcomes: [] }),
	update: {
		PickedLayout: ($, { layout }) => $.evolve({ layout }),
		RequestedStatus: ($, { request, project, draft }) =>
			$.run(SaveProject.make({ id: project, draft }).pipe(Command.match({
				onSuccess: () => ProjectsPageMessage.SettledStatus({ request, reason: null }),
				onFailure: ({ reason }) => ProjectsPageMessage.SettledStatus({ request, reason }),
			}))),
		SettledStatus: ($, { request, reason }) => $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== request).slice(-20), reason === null ? accepted(request) : refused(request, reason)] }),
		ClickedNewProject: ($) => $.evolve({ creating: true }),
		ClosedNewProject: ($) => $.evolve({ creating: false }),
		CreatedProject: ($, { id, name }) => $.evolve({ creating: false })
			.send(ToastProvider, showToast({ id: `project:${id}`, title: `Created ${name}`, variant: "success" }))
			.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Project({ params: { id } })).pipe(Command.asNoop)),
		RequestedOpen: ($, { item }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Project({ params: { id: item } })).pipe(Command.asNoop)),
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
	view: (h, model) => {
		const { now } = h.props
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const projects = workspace.projects
		const records: ReadonlyArray<Item> = projects.map((p) => ({
			id: p.id, title: p.name, href: IssueTrackerRoute.print(IssueTrackerRoute.Project({ params: { id: p.id } })),
			values: { start: p.start, target: p.target, lead: p.lead },
		}))
		return h.div.attrs(sx(frame.page)).children(
			model.creating && ProjectEditor(h, {
				key: "new-project",
				props: { project: null, projects, me: "kwame", now },
				onEmit: { Saved: ({ id, name }) => ProjectsPageMessage.CreatedProject({ id, name }), Trashed: () => ProjectsPageMessage.ClosedNewProject(), Closed: () => ProjectsPageMessage.ClosedNewProject() },
			}),
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Projects" }], actions: [Button(h, { emphasis: "ghost" }).attr("type", "button").on("click", ProjectsPageMessage.ClickedNewProject()).children("New project"), SegmentedControl(h, {
				label: "Layout",
				size: "sm",
				value: model.layout,
				options: [{ value: "list", label: "List" }, { value: "board", label: "Board" }, { value: "timeline", label: "Timeline" }],
				onChange: (layout) => ProjectsPageMessage.PickedLayout({ layout: layout === "timeline" || layout === "board" ? layout : "list" }),
			})] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				QueryView(h, AsyncResult.all({ issues: h.queries.issues, workspace: h.queries.workspace }), {
					label: "Loading projects",
					fill: true,
					loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading projects", shape: "rows", count: 3 })),
					isEmpty: () => projects.length === 0,
					empty: () => EmptyState(h, { headingLevel: 2, title: "No projects yet", hint: "A project groups issues toward one outcome and a date." }),
					copy: { Unreachable: "Couldn’t load the projects." },
					retry: ProjectsPageMessage.ClickedRetry(),
					ready: () => model.layout === "board"
						? h.div.attrs(sx(styles.board)).children(Board(h, {
							key: "projects-board",
							props: {
								label: "Projects", agentId: "issue-tracker-projects-board", noun: { one: "project", other: "projects" },
								records: projectBoardRecords(projects, issues, workspace, now, (id) => IssueTrackerRoute.print(IssueTrackerRoute.Project({ params: { id } }))),
								fields: projectBoardFields(workspace), view: { groupBy: "status" }, card: projectBoardCard,
								columnWidth: "narrow", outcomes: model.outcomes, locale: localeOf(h, undefined) ?? "en-US",
							},
							onEmit: only({
								RequestedOpen: ({ item }) => ProjectsPageMessage.RequestedOpen({ item }),
								RequestedEdit: ({ request, item, key, value }) => {
									const project = projects.find((p) => p.id === item)
									return key === "status" && typeof value === "string" && project !== undefined
										? ProjectsPageMessage.RequestedStatus({ request, project: item, draft: withStatus(draftOf(project), workspace.projectStatuses, value) })
										: undefined
								},
							}),
						}))
						: model.layout === "timeline"
							? h.div.attrs(sx(styles.timeline)).children(Timeline(h, {
								key: "projects-timeline",
								props: {
									label: "Projects", agentId: "issue-tracker-projects-timeline", records, fields: projectFields, view: { start: "start", end: "target" }, bar: ["lead"],
									from: addDays(now, -60), to: addDays(now, 120), scale: "month", today: now.slice(0, 10), locale: localeOf(h, undefined) ?? "en-US",
									readOnly: "Change a project’s dates on its page.",
									milestones: projects.flatMap((p) => p.milestones.map((m) => ({ id: m.id, label: `${p.name}: ${m.name}`, date: m.target }))),
								},
								onEmit: only({
									RequestedOpen: ({ item }) => ProjectsPageMessage.RequestedOpen({ item }),
								}),
							}))
							: h.div.children(
								h.div.attrs({ "aria-hidden": "true", ...sx(styles.head) }).children(h.span.children("Name"), h.span.children("Health"), h.span.children("Lead"), h.span.children("Target"), h.span.children("Progress")),
								h.ul.attrs({ "aria-label": "Projects", ...sx(styles.table) }).children(...projects.map((p) => {
									const progress = projectProgress(p.id, issues, workspace.states)
									const update = latestUpdate(p)
									const next = nextMilestone(p, now)
									const late = isOverdue(p, now)
									return h.li.key(p.id).attrs(sx(styles.row)).children(
										h.div.attrs(sx(styles.name)).children(
											h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Project({ params: { id: p.id } })), ...sx(styles.nameLink) }).children(
												ColorDot(h, { color: p.color, shape: "square", size: "md" }),
												h.span.attrs(sx(styles.nameText)).children(p.name),
											),
											h.span.attrs(sx(styles.summary)).children(p.summary === "" ? projectStatusName(p, workspace.projectStatuses) : `${projectStatusName(p, workspace.projectStatuses)} · ${p.summary}`),
											next !== undefined && h.span.attrs(sx(styles.summary)).children(`◇ ${next.name} · ${shortDate(next.target, undefined, localeOf(h, undefined) ?? "en-US")}`),
											(p.labels?.length ?? 0) > 0 && h.span.attrs({ role: "list", "aria-label": "Labels", ...sx(styles.labels) }).children(...projectLabelsOf(p, workspace.projectLabels).map((l) => h.span.key(l.value).attrs({ role: "listitem" }).children(Pill(h, l)))),
										),
										h.span.attrs(sx(styles.cell)).children(update === undefined ? "No updates" : HealthBadge(h, update.health)),
										h.span.attrs(sx(styles.cell, styles.hideNarrow)).children(Avatar(h, { id: p.lead, name: personName(p.lead), size: "xs", decorative: true }), personName(p.lead)),
										h.span.attrs(sx(styles.cell, styles.hideNarrow, late && styles.late)).children(
											shortDate(p.target, undefined, localeOf(h, undefined) ?? "en-US"),
											late && h.span.attrs(sx(styles.lateNote)).children("Overdue"),
										),
										h.span.attrs(sx(styles.cell, styles.hideNarrow)).children(Progress(h, {
											key: `progress:${p.id}`, value: Math.round(progress.share * 100), label: `${p.name} progress`, hideLabel: true, size: "sm",
											valueText: progress.issues === 0 ? "No issues yet" : `${progress.done} of ${progress.issues} issues done`,
										})),
									)
								})),
							),
				}),
			)),
			TrackerCommands(h, {
				commands: navigationCommands(issues, AsyncResult.getOrElse(h.queries.views, () => []), workspace, now),
				onCommand: (id) => ProjectsPageMessage.RequestedCommand({ id }),
			}),
		)
	},
})

export const ProjectsPage = ProjectsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer, SaveProject.layer).pipe(Layer.provide(IssuesLive)),
))
