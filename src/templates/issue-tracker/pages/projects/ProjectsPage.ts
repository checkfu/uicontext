import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../Avatar.ts"
import type { Item, Property } from "../../../../domain/Record.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Timeline } from "../../../../Timeline.ts"
import { Progress } from "../../../../Progress.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { HealthBadge, shortDate } from "../../components/ProjectParts.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { personOptions } from "../../domain/Issue.ts"
import { addDays, latestUpdate, personName, projectProgress, projectStatusLabel, type Workspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/projects`: every project with its health, lead, target date and progress, as a list or on a
// timeline with its milestones. A project's name opens its page.

export const ProjectsPageMessage = UiSchema.TaggedEnum({
	PickedLayout: { layout: Schema.Literals(["list", "timeline"]) },
	RequestedOpen: { item: Schema.String },
	RequestedCommand: { id: Schema.String },
	ClickedRetry: {},
})

const narrow = "@container (max-width: 720px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 1180, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 640px)": space.lg }, boxSizing: "border-box", display: "grid", gap: space.lg },
	table: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	head: { display: { default: "grid", [narrow]: "none" }, gridTemplateColumns: "minmax(0, 2.2fr) 110px 150px 110px minmax(120px, 1fr)", gap: space.lg, paddingInline: space.md, paddingBlock: space.sm, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	row: {
		display: "grid", gridTemplateColumns: { default: "minmax(0, 2.2fr) 110px 150px 110px minmax(120px, 1fr)", [narrow]: "minmax(0, 1fr) auto" },
		alignItems: "center", gap: { default: space.lg, [narrow]: space.sm }, paddingInline: space.md, paddingBlock: space.md,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
	},
	name: { display: "grid", gap: space.xxs, minWidth: 0 },
	nameLink: {
		display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, color: color.fg, fontWeight: weight.semibold, fontSize: font.sm, textDecoration: "none", borderRadius: `calc(${corner.control} - 2px)`,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	nameText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	summary: { color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	swatch: { width: 10, height: 10, borderRadius: corner.tag, flexShrink: 0 },
	cell: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, color: color.muted, fontSize: font.sm, whiteSpace: "nowrap" },
	hideNarrow: { display: { default: "flex", [narrow]: "none" } },
	timeline: { display: "flex", flexDirection: "column", height: 360 },
	loading: { padding: space.xl },
})

const emptyWorkspace: Workspace = { cycles: [], projects: [] }

const projectFields: ReadonlyArray<Property> = [
	{ key: "start", label: "Start", kind: "date" },
	{ key: "target", label: "Target", kind: "date" },
	{ key: "lead", label: "Lead", kind: "person", options: personOptions },
]

export const ProjectsPageNoDeps = Html.component({
	name: "ProjectsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ layout: Schema.Literals(["list", "timeline"]) }),
	message: ProjectsPageMessage,
	events: PageEvents,
	reads: { locale: localeSource },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ layout: "list" as const }),
	update: {
		PickedLayout: ($, { layout }) => $.evolve({ layout }),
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
		const segment = (layout: "list" | "timeline", label: string) =>
			h.button.key(layout).attrs({ type: "button", "aria-pressed": `${model.layout === layout}`, ...sx(frame.segment, model.layout === layout && frame.segmentOn) })
				.on("click", ProjectsPageMessage.PickedLayout({ layout })).children(label)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Projects" }], actions: [h.div.attrs({ role: "group", "aria-label": "Layout", ...sx(frame.segmented) }).children(segment("list", "List"), segment("timeline", "Timeline"))] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				QueryView(h, AsyncResult.all({ issues: h.queries.issues, workspace: h.queries.workspace }), {
					label: "Loading projects",
					fill: true,
					loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading projects", shape: "rows", count: 3 })),
					isEmpty: () => projects.length === 0,
					empty: () => EmptyState(h, { headingLevel: 2, title: "No projects yet", hint: "A project groups issues toward one outcome and a date." }),
					copy: { Unreachable: "Couldn’t load the projects." },
					retry: ProjectsPageMessage.ClickedRetry(),
					ready: () => model.layout === "timeline"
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
									const progress = projectProgress(p.id, issues)
									const update = latestUpdate(p)
									return h.li.key(p.id).attrs(sx(styles.row)).children(
										h.div.attrs(sx(styles.name)).children(
											h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Project({ params: { id: p.id } })), ...sx(styles.nameLink) }).children(
												h.span.attrs({ "aria-hidden": "true", class: sx(styles.swatch).class, style: `background-color:${p.color}` }),
												h.span.attrs(sx(styles.nameText)).children(p.name),
											),
											h.span.attrs(sx(styles.summary)).children(`${projectStatusLabel[p.status]} · ${p.summary}`),
										),
										h.span.attrs(sx(styles.cell)).children(update === undefined ? "No updates" : HealthBadge(h, update.health)),
										h.span.attrs(sx(styles.cell, styles.hideNarrow)).children(Avatar(h, { id: p.lead, name: personName(p.lead), size: "xs", decorative: true }), personName(p.lead)),
										h.span.attrs(sx(styles.cell, styles.hideNarrow)).children(shortDate(p.target, undefined, localeOf(h, undefined) ?? "en-US")),
										h.span.attrs(sx(styles.cell, styles.hideNarrow)).children(Progress(h, {
											key: `progress:${p.id}`, value: Math.round(progress.share * 100), label: `${p.name} progress`, hideLabel: true, size: "sm",
											valueText: `${progress.done} of ${progress.issues} issues done`,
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
	Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer).pipe(Layer.provide(IssuesLive)),
))
