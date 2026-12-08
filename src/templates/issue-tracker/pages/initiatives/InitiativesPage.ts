import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../Avatar.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Progress } from "../../../../Progress.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { HealthBadge, shortDate } from "../../components/ProjectParts.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { healthCounts, initiativeHealth, initiativeProgress, initiativeStatusLabel, initiativeTree, personName, type Workspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/initiatives`: goals above projects. Each shows its health, the worst of its projects' latest,
// with how many are on track, its owner, target date and progress across every project's issues.

export const InitiativesPageMessage = UiSchema.TaggedEnum({
	RequestedCommand: { id: Schema.String },
	ClickedRetry: {},
})

const narrow = "@container (max-width: 720px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 1180, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, boxSizing: "border-box", display: "grid", gap: space.lg },
	table: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	head: { display: { default: "grid", [narrow]: "none" }, gridTemplateColumns: "minmax(0, 2.2fr) 190px 150px 110px minmax(120px, 1fr)", gap: space.lg, paddingInline: space.md, paddingBlock: space.sm, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	row: {
		display: "grid", gridTemplateColumns: { default: "minmax(0, 2.2fr) 190px 150px 110px minmax(120px, 1fr)", [narrow]: "minmax(0, 1fr) auto" },
		alignItems: "center", gap: { default: space.lg, [narrow]: space.sm }, paddingInline: space.md, paddingBlock: space.md,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
	},
	name: { display: "grid", gap: space.xxs, minWidth: 0 },
	nested: (depth: number) => ({ paddingInlineStart: `calc(${depth} * 20px)` }),
	nameLink: {
		minWidth: 0, color: color.fg, fontWeight: weight.semibold, fontSize: font.sm, textDecoration: "none", borderRadius: `calc(${corner.control} - 2px)`,
		overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	summary: { color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	health: { display: "grid", gap: space.xxs, minWidth: 0 },
	counts: { color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	cell: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, color: color.muted, fontSize: font.sm, whiteSpace: "nowrap" },
	hideNarrow: { display: { default: "flex", [narrow]: "none" } },
	loading: { padding: space.xl },
})

const emptyWorkspace: Workspace = { cycles: [], projects: [], initiatives: [] }

export const InitiativesPageNoDeps = Html.component({
	name: "InitiativesPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({}),
	message: InitiativesPageMessage,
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
		const locale = localeOf(h, undefined) ?? "en-US"
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const { initiatives } = workspace
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Initiatives" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				QueryView(h, AsyncResult.all({ issues: h.queries.issues, workspace: h.queries.workspace }), {
					label: "Loading initiatives",
					fill: true,
					loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading initiatives", shape: "rows", count: 3 })),
					isEmpty: () => initiatives.length === 0,
					empty: () => EmptyState(h, { headingLevel: 2, title: "No initiatives yet", hint: "An initiative gathers projects toward one goal." }),
					copy: { Unreachable: "Couldn’t load the initiatives." },
					retry: InitiativesPageMessage.ClickedRetry(),
					ready: () => h.div.children(
						h.div.attrs({ "aria-hidden": "true", ...sx(styles.head) }).children(h.span.children("Name"), h.span.children("Health"), h.span.children("Owner"), h.span.children("Target"), h.span.children("Progress")),
						h.ul.attrs({ "aria-label": "Initiatives", ...sx(styles.table) }).children(...initiativeTree(initiatives).map(({ initiative, depth }) => {
							const rollUp = initiativeHealth(initiative, workspace.projects, workspace.initiatives)
							const progress = initiativeProgress(initiative, issues, workspace.initiatives)
							return h.li.key(initiative.id).attrs(sx(styles.row)).children(
								h.div.attrs(sx(styles.name, depth > 0 && styles.nested(Math.min(depth, 3)))).children(
									h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Initiative({ params: { id: initiative.id } })), ...sx(styles.nameLink) }).children(initiative.name),
									h.span.attrs(sx(styles.summary)).children(`${initiativeStatusLabel[initiative.status]} · ${initiative.summary}`),
								),
								h.span.attrs(sx(styles.health)).children(
									rollUp.health === undefined ? h.span.attrs(sx(styles.counts)).children("No updates") : HealthBadge(h, rollUp.health),
									h.span.attrs(sx(styles.counts, styles.hideNarrow)).children(healthCounts(rollUp)),
								),
								h.span.attrs(sx(styles.cell, styles.hideNarrow)).children(Avatar(h, { id: initiative.owner, name: personName(initiative.owner), size: "xs", decorative: true }), personName(initiative.owner)),
								h.span.attrs(sx(styles.cell, styles.hideNarrow)).children(shortDate(initiative.target, now, locale)),
								h.span.attrs(sx(styles.cell, styles.hideNarrow)).children(Progress(h, {
									key: `progress:${initiative.id}`, value: Math.round(progress.share * 100), label: `${initiative.name} progress`, hideLabel: true, size: "sm",
									valueText: `${progress.done} of ${progress.issues} issues done`,
								})),
							)
						})),
					),
				}),
			)),
			TrackerCommands(h, {
				commands: navigationCommands(issues, AsyncResult.getOrElse(h.queries.views, () => []), workspace, now),
				onCommand: (id) => InitiativesPageMessage.RequestedCommand({ id }),
			}),
		)
	},
})

export const InitiativesPage = InitiativesPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer).pipe(Layer.provide(IssuesLive)),
))
