import { Command, Component, Router, UiSchema } from "effect/ui"
import { FavoriteStar } from "../../components/FavoriteStar.ts"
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
import { Reactions } from "../../../../Reactions.ts"
import { Select } from "../../../../FormControls.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, space, stroke, typography, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { ago } from "../../components/ago.ts"
import { HealthBadge, shortDate, UpdateComposer } from "../../components/ProjectParts.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { childInitiatives, Health, healthCounts, type Initiative, type InitiativeChange, initiativeHealth, initiativeProgress, initiativeStatusLabel, latestUpdate, parentProblem, personName, projectProgress, type Workspace, emptyWorkspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ChangeInitiative } from "../../writes.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { AiMenu } from "../../components/AiMenu.ts"

// `/initiatives/:id`: one goal. Its owner, target, status, health (the worst of its projects'
// latest) and progress; the initiatives under it, its owner's updates with reactions, and each project
// with its health, lead, target, progress and latest update. A parent rolls up its sub-initiatives.

export const InitiativePageMessage = UiSchema.TaggedEnum({
	RequestedCommand: { id: Schema.String },
	ClickedRetry: {},
	PickedHealth: { health: Health },
	UpdatedBody: { body: Schema.String },
	SubmittedUpdate: {},
	PickedParent: { parent: Schema.String },
	ToggledReaction: { update: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	ToggledPicker: { update: Schema.NullOr(Schema.String) },
	Changed: {},
	Refused: { reason: Schema.String, body: Schema.NullOr(Schema.String) },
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
		borderRadius: `calc(${corner.control} - 2px)`, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	cardName: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	update: { margin: 0, fontSize: font.sm, lineHeight: 1.55, color: color.fg, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" },
	post: { margin: 0, fontSize: font.base, lineHeight: 1.6, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	posts: { display: "grid", gap: space.lg, margin: 0, padding: 0, listStyle: "none" },
	postItem: { display: "grid", gap: space.sm, paddingTop: space.lg, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	parent: { inlineSize: 240, maxInlineSize: "100%" },
	loading: { padding: space.xl },
})


export const InitiativePageNoDeps = Html.component({
	name: "InitiativePage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({
		health: Health,
		body: Schema.String,
		/** why the last change was refused */
		error: Schema.NullOr(Schema.String),
		/** the update whose reaction picker is open */
		picker: Schema.NullOr(Schema.String),
	}),
	message: InitiativePageMessage,
	events: PageEvents,
	reads: { locale: localeSource },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ health: "onTrack" as const, body: "", error: null, picker: null }),
	update: {
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
		PickedHealth: ($, { health }) => $.evolve({ health }),
		UpdatedBody: ($, { body }) => $.evolve({ body, error: null }),
		SubmittedUpdate: ($) => {
			const body = $.model.body.trim()
			if (body === "") return $.evolve({ error: "Say how the initiative is going before you post." })
			return $.evolve({ body: "", error: null }).run(change($.props.id, { _tag: "Post", health: $.model.health, body }, body))
		},
		PickedParent: ($, { parent }) => $.evolve({ error: null }).run(change($.props.id, { _tag: "Parent", parent: parent === "" ? null : parent })),
		ToggledReaction: ($, { update, emoji, on }) => $.evolve({ picker: null }).run(change($.props.id, { _tag: "React", update, emoji, on })),
		ToggledPicker: ($, { update }) => $.evolve({ picker: update }),
		Changed: ($) => $.model,
		// a refused post gives its words back, so nothing is lost
		Refused: ($, { reason, body }) => $.evolve({ error: reason, body: body ?? $.model.body }),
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
			const rollUp = initiativeHealth(initiative, workspace.projects, workspace.initiatives)
			const progress = initiativeProgress(initiative, issues, workspace.states, workspace.initiatives)
			const children = childInitiatives(initiative.id, workspace.initiatives)
			const parents = workspace.initiatives.filter((i) => parentProblem(workspace.initiatives, initiative.id, i.id) === undefined)
			const updates = (initiative.updates ?? []).slice().reverse()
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
					...prop("Part of", h.span.attrs(sx(styles.parent)).children(Select(h, { size: "sm" }).attrs({ "aria-label": "Part of" }).value(initiative.parent ?? "")
						.on("change", ({ value }) => InitiativePageMessage.PickedParent({ parent: value }))
						.children(h.option.attrs({ value: "" }).children("No parent"), ...parents.map((p) => h.option.key(p.id).attrs({ value: p.id }).children(p.name))))),
					...prop("Progress", h.span.attrs(sx(styles.progress)).children(Progress(h, {
						key: `initiative:${initiative.id}`, value: Math.round(progress.share * 100), label: `${initiative.name} progress`, hideLabel: true, size: "sm",
						valueText: `${progress.done} of ${progress.issues} issues done`,
					}))),
				),
				AiMenu(h, { key: `ai:${initiative.id}`, props: { entity: "initiative", ref: initiative.id, label: initiative.name } }),
				children.length > 0 && h.section.attrs({ "aria-labelledby": "initiative-children", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "initiative-children", ...sx(styles.sectionTitle) }).children(`Sub-initiatives · ${children.length}`),
					h.ul.attrs(sx(styles.projects)).children(...children.map((child) => childCard(h, child, workspace, issues, now, locale))),
				),
				h.section.attrs({ "aria-labelledby": "initiative-updates", ...sx(styles.card) }).children(
					h.h2.attrs({ id: "initiative-updates", ...sx(styles.sectionTitle) }).children("Updates"),
					UpdateComposer(h, {
						health: model.health, body: model.body, error: model.error, note: `Everyone following ${initiative.name} sees it in their inbox.`,
						onHealth: (health) => InitiativePageMessage.PickedHealth({ health }),
						onBody: (body) => InitiativePageMessage.UpdatedBody({ body }),
						onSubmit: InitiativePageMessage.SubmittedUpdate(),
					}),
					updates.length === 0
						? h.p.attrs(sx(styles.summary)).children("No updates yet. Say how it’s going: health, progress, what’s in the way.")
						: h.ul.attrs({ "aria-label": "Updates", ...sx(styles.posts) }).children(...updates.map((u) =>
							h.li.key(u.id).attrs(sx(styles.postItem)).children(
								h.div.attrs(sx(styles.cardHead)).children(HealthBadge(h, u.health), h.span.children(`${personName(u.author)} · ${ago(u.at, now)}`)),
								h.p.attrs(sx(styles.post)).children(u.body),
								Reactions(h, {
									reactions: u.reactions ?? [],
									onToggle: (emoji, on) => InitiativePageMessage.ToggledReaction({ update: u.id, emoji, on }),
									picker: { id: `react-${u.id}`, open: model.picker === u.id, onOpenChange: (open) => InitiativePageMessage.ToggledPicker({ update: open ? u.id : null }) },
								}),
							))),
				),
				h.section.attrs({ "aria-labelledby": "initiative-projects", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "initiative-projects", ...sx(styles.sectionTitle) }).children(`Projects · ${rollUp.projects.length}`),
					rollUp.projects.length === 0
						? EmptyState(h, { headingLevel: 3, title: "No projects yet", hint: "Projects that work toward this goal show here, with their health." })
						: h.ul.attrs(sx(styles.projects)).children(...rollUp.projects.map((project) => {
							const update = latestUpdate(project)
							const mine = projectProgress(project.id, issues, workspace.states)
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
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Initiatives", href: IssueTrackerRoute.print(IssueTrackerRoute.Initiatives()) }, { label: initiative?.name ?? "Initiative" }],
				actions: initiative === undefined ? [] : [FavoriteStar(h, { key: `favorite:${initiative.id}`, props: { kind: "initiative", target: initiative.id, label: initiative.name } })] }),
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

/** A sub-initiative: its health, owner, target and progress, rolled up from what's under it. */
const childCard = <M>(h: Html.H<M>, child: Initiative, workspace: Workspace, issues: Parameters<typeof initiativeProgress>[1], now: string, locale: string) => {
	const rollUp = initiativeHealth(child, workspace.projects, workspace.initiatives)
	const progress = initiativeProgress(child, issues, workspace.states, workspace.initiatives)
	return h.li.key(child.id).attrs(sx(styles.card)).children(
		h.div.attrs(sx(styles.cardHead)).children(
			h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Initiative({ params: { id: child.id } })), ...sx(styles.cardTitle) }).children(h.span.attrs(sx(styles.cardName)).children(child.name)),
			rollUp.health === undefined ? h.span.children("No updates") : HealthBadge(h, rollUp.health),
			h.span.children(`${initiativeStatusLabel[child.status]} · ${personName(child.owner)} · ${shortDate(child.target, now, locale)}`),
		),
		Progress(h, {
			key: `child:${child.id}`, value: Math.round(progress.share * 100), label: `${child.name} progress`, hideLabel: true, size: "sm",
			valueText: `${progress.done} of ${progress.issues} issues done`,
		}),
	)
}

/** A change to the initiative; `body` is a post's words, given back if it's refused. */
const change = (id: string, change: InitiativeChange, body: string | null = null) =>
	ChangeInitiative.make({ id, change }).pipe(Command.match({
		onSuccess: () => InitiativePageMessage.Changed(),
		onFailure: ({ reason }) => InitiativePageMessage.Refused({ reason, body }),
	}))

export const InitiativePage = InitiativePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer, ChangeInitiative.layer).pipe(Layer.provide(IssuesLive)),
))
