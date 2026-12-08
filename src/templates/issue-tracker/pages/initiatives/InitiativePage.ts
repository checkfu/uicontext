import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../Avatar.ts"
import { ColorDot } from "../../../../ColorDot.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Progress } from "../../../../Progress.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, space, stroke, typography, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { ago } from "../../components/ago.ts"
import { HealthBadge, shortDate } from "../../components/ProjectParts.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { healthCounts, initiativeHealth, initiativeProgress, initiativeStatusLabel, latestUpdate, personName, projectProgress, type Workspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/initiatives/:id`: one goal. Its owner, target, status, health (the worst of its projects'
// latest) and progress; then each project with its health, lead, target, progress and latest update.

export const InitiativePageMessage = UiSchema.TaggedEnum({
	RequestedCommand: { id: Schema.String },
	ClickedRetry: {},
})

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 960, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg }, boxSizing: "border-box", display: "grid", gap: space.xl },
	section: { display: "grid", gap: space.md },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: "-0.015em", lineHeight: 1.2 },
	summary: { margin: 0, color: color.muted, fontSize: font.base, lineHeight: 1.55, maxWidth: "70ch" },
	props: { display: "grid", gridTemplateColumns: { default: "110px minmax(0, 1fr)", [narrow]: "minmax(0, 1fr)" }, gap: space.md, alignItems: "center", margin: 0 },
	propLabel: { color: color.muted, fontSize: font.sm, margin: 0 },
	propValue: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, margin: 0, fontSize: font.sm, minWidth: 0 },
	chip: { display: "inline-flex", alignItems: "center", gap: space.xs, height: `calc(${density.control} - 6px)`, paddingInline: space.sm, borderRadius: corner.control, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	muted: { color: color.muted },
	progress: { inlineSize: 200, maxInlineSize: "100%" },
	sectionTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	projects: { display: "grid", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	card: { display: "grid", gap: space.sm, padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, minWidth: 0 },
	cardHead: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: space.md, rowGap: space.xs, color: color.muted, fontSize: font.sm },
	cardTitle: {
		display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, marginInlineEnd: "auto", color: color.fg, textDecoration: "none",
		fontFamily: typography.cardTitleFamily, fontWeight: typography.cardTitleWeight, letterSpacing: typography.cardTitleTracking, fontSize: font.sm,
		borderRadius: `calc(${corner.control} - 2px)`, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	cardName: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	update: { margin: 0, fontSize: font.sm, lineHeight: 1.55, color: color.fg, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" },
	loading: { padding: space.xl },
})

const emptyWorkspace: Workspace = { cycles: [], projects: [], initiatives: [] }

export const InitiativePageNoDeps = Html.component({
	name: "InitiativePage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({}),
	message: InitiativePageMessage,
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
		const { now, id } = h.props
		const locale = localeOf(h, undefined) ?? "en-US"
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const initiative = workspace.initiatives.find((i) => i.id === id)
		const ready = () => {
			if (initiative === undefined) {
				return EmptyState(h, { headingLevel: 2, title: "This initiative doesn’t exist", hint: "It may have been deleted.",
					actions: [h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Initiatives()) }).children("All initiatives")] })
			}
			const rollUp = initiativeHealth(initiative, workspace.projects)
			const progress = initiativeProgress(initiative, issues)
			const prop = (label: string, value: unknown) => [h.dt.key(`${label}:l`).attrs(sx(styles.propLabel)).children(label), h.dd.key(`${label}:v`).attrs(sx(styles.propValue)).children(value as never)]
			return h.div.attrs(sx(styles.body)).children(
				h.header.attrs(sx(styles.section)).children(
					h.h1.attrs(sx(styles.title)).children(initiative.name),
					h.p.attrs(sx(styles.summary)).children(initiative.summary),
				),
				h.dl.attrs(sx(styles.props)).children(
					...prop("Status", h.span.attrs(sx(styles.chip)).children(initiativeStatusLabel[initiative.status])),
					...prop("Health", [rollUp.health === undefined ? h.span.attrs(sx(styles.muted)).children("No updates") : HealthBadge(h, rollUp.health), h.span.attrs(sx(styles.muted)).children(healthCounts(rollUp))]),
					...prop("Owner", h.span.attrs(sx(styles.chip)).children(Avatar(h, { id: initiative.owner, name: personName(initiative.owner), size: "xs", decorative: true }), personName(initiative.owner))),
					...prop("Target", h.span.attrs(sx(styles.chip)).children(shortDate(initiative.target, now, locale))),
					...prop("Progress", h.span.attrs(sx(styles.progress)).children(Progress(h, {
						key: `initiative:${initiative.id}`, value: Math.round(progress.share * 100), label: `${initiative.name} progress`, hideLabel: true, size: "sm",
						valueText: `${progress.done} of ${progress.issues} issues done`,
					}))),
				),
				h.section.attrs({ "aria-labelledby": "initiative-projects", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "initiative-projects", ...sx(styles.sectionTitle) }).children(`Projects · ${rollUp.projects.length}`),
					rollUp.projects.length === 0
						? EmptyState(h, { headingLevel: 3, title: "No projects yet", hint: "Projects that work toward this goal show here, with their health." })
						: h.ul.attrs(sx(styles.projects)).children(...rollUp.projects.map((project) => {
							const update = latestUpdate(project)
							const mine = projectProgress(project.id, issues)
							return h.li.key(project.id).attrs(sx(styles.card)).children(
								h.div.attrs(sx(styles.cardHead)).children(
									h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Project({ params: { id: project.id } })), ...sx(styles.cardTitle) }).children(
										ColorDot(h, { color: project.color, shape: "square", size: "md" }),
										h.span.attrs(sx(styles.cardName)).children(project.name),
									),
									update === undefined ? h.span.children("No updates") : HealthBadge(h, update.health),
									h.span.children(`${personName(project.lead)} · ${shortDate(project.target, now, locale)}`),
								),
								Progress(h, {
									key: `project:${project.id}`, value: Math.round(mine.share * 100), label: `${project.name} progress`, hideLabel: true, size: "sm",
									valueText: `${mine.done} of ${mine.issues} issues done`,
								}),
								update !== undefined && h.p.attrs(sx(styles.update)).children(update.body),
								update !== undefined && h.span.attrs(sx(styles.propLabel)).children(`${personName(update.author)} · ${ago(update.at, now)}`),
							)
						})),
				),
			)
		}
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Initiatives", href: IssueTrackerRoute.print(IssueTrackerRoute.Initiatives()) }, { label: initiative?.name ?? "Initiative" }] }),
			h.div.attrs(sx(frame.scroll)).children(QueryView(h, AsyncResult.all({ issues: h.queries.issues, workspace: h.queries.workspace }), {
				label: "Loading initiative",
				fill: true,
				loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading initiative", shape: "text", count: 6 })),
				copy: { Unreachable: "Couldn’t load this initiative." },
				retry: InitiativePageMessage.ClickedRetry(),
				ready,
			})),
			TrackerCommands(h, {
				commands: navigationCommands(issues, AsyncResult.getOrElse(h.queries.views, () => []), workspace, now),
				onCommand: (id) => InitiativePageMessage.RequestedCommand({ id }),
			}),
		)
	},
})

export const InitiativePage = InitiativePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer).pipe(Layer.provide(IssuesLive)),
))
