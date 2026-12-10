import { Command, Component, Router, UiSchema } from "effect/ui"
import { FavoriteStar } from "../../components/FavoriteStar.ts"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../Avatar.ts"
import { Button } from "../../../../Button.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { defaultView, Value } from "../../../../domain/Record.ts"
import { ago } from "../../components/ago.ts"
import { RecordList } from "../../../../RecordList.ts"
import { Edit, Pill } from "../../../../Property.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Progress } from "../../../../Progress.ts"
import { sx } from "../../../../Sx.ts"
import { showToast, Toaster, ToastProvider } from "../../../../Toast.ts"
import { color, corner, density, font, leading, motion, space, stroke, tracking, weight, typography } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { HealthBadge, shortDate, UpdateComposer } from "../../components/ProjectParts.ts"
import { ProjectEditor } from "../../components/ProjectEditor.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { issueFieldsFor, IssuesTag, issueShortcuts, meActor, priorityOptions, quietFields } from "../../domain/Issue.ts"
import { projectBreakdowns } from "../../domain/CycleEntry.ts"
import { Breakdown } from "../../../../Cycles.ts"
import { type ProjectUpdate, ResourceChange, type UpdateChange, blockerChoices, Health, latestUpdate, personName, projectLabelsOf, projectProgress, projectStatusName, targetLabel, WorkspaceTag, emptyWorkspace, teamIn } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ChangeResources, ChangeUpdate, SetBlockers } from "../../writes.ts"
import { Activity } from "../../../../Activity.ts"
import { GetProjectActivity } from "../../queries/GetProjectActivity.ts"
import { RecordLinks } from "../../../../RecordLinks.ts"
import { UpdateTalk } from "../../components/UpdateTalk.ts"
import { Reacting, updateWithReacting } from "../../domain/Reacting.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { Issues, IssuesLive } from "../../services/Issues.ts"
import { only } from "../../../../Emit.ts"
import { Menu } from "../../../../Menu.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { ColorDot } from "../../../../ColorDot.ts"
import { Prose } from "../../../../Prose.ts"
import { PageOutline } from "../../../../PageOutline.ts"
import { projectSections } from "../../projectForm.ts"

// `/projects/:id`: one project, with an outline of its sections at the edge. Its summary, description and properties (status, priority, lead, members, dates,
// teams), the latest update with its health, what changed, reactions and replies, a composer for
// the next one, its resources, its milestones, how
// its issues split by assignee, label and priority, and below, its issues by milestone, edited in
// place like any list.

export const ProjectPageMessage = UiSchema.TaggedEnum({
	ClickedWriteUpdate: {},
	ClickedCancelUpdate: {},
	PickedBreakdown: { id: Schema.String },
	PickedHealth: { health: Health },
	UpdatedUpdateBody: { body: Schema.String },
	SubmittedUpdate: {},
	SucceededPostUpdate: {},
	FailedPostUpdate: { reason: Schema.String },
	RequestedEdit: Edit.fields,
	RequestedOpen: { item: Schema.String },
	RequestedCreate: { group: Schema.optional(Schema.String) },
	SucceededEditProjectIssue: { request: Schema.String },
	FailedEditProjectIssue: { request: Schema.String, reason: Schema.String },
	RequestedCommand: { id: Schema.String },
	ClickedRetry: {},
	ClickedEdit: {},
	ClosedEdit: {},
	SavedProject: {},
	TrashedProject: { name: Schema.String },
	/** a project checked or unchecked under Blocked by */
	ToggledBlocker: { project: Schema.String, on: Schema.Boolean },
	FailedBlockers: { reason: Schema.String },
	/** the emoji grid opened on an update, or closed */
	ToggledPicker: { update: Schema.NullOr(Schema.String) },
	/** a reaction to an update (`comment` null) or to a reply */
	RequestedUpdateReaction: { update: Schema.String, comment: Schema.NullOr(Schema.String), emoji: Schema.String, on: Schema.Boolean },
	RequestedReply: { request: Schema.String, update: Schema.String, body: Schema.String },
	RequestedEditReply: { request: Schema.String, update: Schema.String, comment: Schema.String, body: Schema.String },
	RequestedDeleteReply: { request: Schema.String, update: Schema.String, comment: Schema.String },
	AnsweredUpdate: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	/** a link added to the project's resources, or one taken off */
	RequestedResource: { request: Schema.String, change: ResourceChange },
	AnsweredResource: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
})
type ProjectPageMessage = typeof ProjectPageMessage.Type

export class PostUpdate extends Command.Service<PostUpdate>()("issue-tracker/PostUpdate", {
	args: { project: Schema.String, health: Health, body: Schema.String },
	success: ProjectPageMessage,
	invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (update) =>
		issues.postUpdate(update).pipe(Effect.match({
			onSuccess: () => ProjectPageMessage.SucceededPostUpdate(),
			onFailure: ({ reason }) => ProjectPageMessage.FailedPostUpdate({ reason }),
		}))))
}

export class EditProjectIssue extends Command.Service<EditProjectIssue>()("issue-tracker/EditProjectIssue", {
	args: { request: Schema.String, id: Schema.String, key: Schema.String, value: Value },
	success: ProjectPageMessage,
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ request, id, key, value }) =>
		issues.update({ id, key, value }).pipe(Effect.match({
			onSuccess: () => ProjectPageMessage.SucceededEditProjectIssue({ request }),
			onFailure: (error) => ProjectPageMessage.FailedEditProjectIssue({ request, reason: error._tag === "IssueRefused" ? error.reason : "This issue no longer exists." }),
		}))))
}

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 960, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg }, boxSizing: "border-box", display: "grid", gap: space.xl },
	iconColor: (backgroundColor: string) => ({ backgroundColor }),
	icon: { width: 36, height: 36, borderRadius: corner.control, display: "grid", placeItems: "center", color: color.accentFg, fontWeight: weight.bold, fontSize: font.base },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: tracking.title, lineHeight: leading.title },
	summary: { margin: 0, color: color.muted, fontSize: font.base, lineHeight: leading.body, maxWidth: "70ch" },
	description: { maxWidth: "70ch", minWidth: 0 },
	// where the outline's jump leaves a section: a little below the top
	anchor: { scrollMarginBlockStart: space.xl },
	// the outline's marks hang in the start gutter, until the page is wide enough to have one
	outlined: { paddingInlineStart: { default: `calc(${space.xxl} + ${space.md})`, [narrow]: space.lg, "@container (min-width: 1040px)": space.xl } },
	props: { display: "grid", gridTemplateColumns: { default: "110px minmax(0, 1fr)", [narrow]: "minmax(0, 1fr)" }, gap: space.md, alignItems: "center", margin: 0 },
	propLabel: { color: color.muted, fontSize: font.sm, margin: 0 },
	propValue: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, margin: 0, fontSize: font.sm, minWidth: 0 },
	chip: { display: "inline-flex", alignItems: "center", gap: space.xs, height: density.chip, paddingInline: space.sm, borderRadius: corner.pill, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	chipLink: { color: color.fg, textDecoration: "none", outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } } },
	faces: { display: "inline-flex", alignItems: "center" },
	face: { marginInlineStart: `calc(-1 * ${space.xs})` },
	card: { display: "grid", gap: space.md, padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	cardHead: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, color: color.muted, fontSize: font.sm },
	cardAction: { marginInlineStart: "auto" },
	// an empty slot asking to be filled: dashed, the whole card a button
	firstUpdate: {
		display: "grid", gap: space.xs, padding: space.lg, textAlign: "start", font: "inherit", color: color.fg, cursor: "pointer",
		borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "dashed", borderColor: color.lineStrong,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":active": color.pressed },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
	},
	firstHint: { color: color.muted, fontSize: font.sm },
	cardTitle: { margin: 0, fontSize: font.sm, fontFamily: typography.cardTitleFamily, fontWeight: typography.cardTitleWeight, letterSpacing: typography.cardTitleTracking, color: color.fg },
	updateBody: { margin: 0, fontSize: font.base, lineHeight: leading.prose, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	pendingUpdate: { opacity: 0.6 },
	older: { display: "grid", gap: space.lg, margin: 0, padding: 0, listStyle: "none" },
	olderItem: { display: "grid", gap: space.xs, paddingTop: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	milestones: { display: "grid", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	milestone: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) 90px 160px", [narrow]: "minmax(0, 1fr) auto" }, alignItems: "center", gap: space.md, fontSize: font.sm },
	milestoneName: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	milestoneDate: { color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	milestoneBar: { gridColumn: { default: "auto", [narrow]: "1 / -1" } },
	issues: { display: "flex", flexDirection: "column", height: 520, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, overflow: "hidden" },
	section: { display: "grid", gap: space.md },
	headRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	blockers: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs },
	sectionTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	loading: { padding: space.xl },
})

const ProjectPageModel = Schema.Struct({
	health: Health,
	body: Schema.String,
	/** the update on its way, shown at once */
	posting: Schema.NullOr(Schema.Struct({ health: Health, body: Schema.String })),
	error: Schema.NullOr(Schema.String),
	outcomes: Schema.Array(Outcome),
	editing: Schema.Boolean,
	/** the update composer is out */
	writing: Schema.Boolean,
	/** the progress split shown: assignees, labels or priority */
	breakdown: Schema.NullOr(Schema.String),
	/** the update whose emoji grid is open */
	picker: Schema.NullOr(Schema.String),
	/** reactions on their way, and the answers to replies */
	reacting: Schema.Array(Reacting),
	talkOutcomes: Schema.Array(Outcome),
	resourcesOutcome: Schema.NullOr(Outcome),
})

const issueView = defaultView("list", { groupBy: "milestone", subGroupBy: null, sort: [{ key: "status", direction: "asc" }, { key: "priority", direction: "asc" }], hidden: [...quietFields, "project", "due"] })
const columns = [
	{ key: "priority", at: "start", iconOnly: true },
	{ key: "status", at: "start", iconOnly: true },
	{ key: "labels" },
	{ key: "cycle", iconOnly: true },
	{ key: "estimate" },
	{ key: "assignee", iconOnly: true },
] as const

export const ProjectPageNoDeps = Html.component({
	name: "ProjectPage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: ProjectPageModel,
	message: ProjectPageMessage,
	events: PageEvents,
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		activity: { query: GetProjectActivity, args: ({ props }) => ({ id: props.id }) },
	},
	reads: { locale: localeSource, toast: { provider: ToastProvider, optional: true } },
	restore: (model) => ({ ...model, posting: null, outcomes: [], editing: false, writing: model.body !== "", picker: null, reacting: [], talkOutcomes: [], resourcesOutcome: null }),
}).make({
	init: () => ({ health: "onTrack" as const, body: "", posting: null, error: null, outcomes: [], editing: false, writing: false, breakdown: null, picker: null, reacting: [], talkOutcomes: [], resourcesOutcome: null }),
	update: {
		ClickedWriteUpdate: ($) => $.evolve({ writing: true }),
		// what was written stays for next time
		ClickedCancelUpdate: ($) => $.evolve({ writing: false, error: null }),
		PickedBreakdown: ($, { id }) => $.evolve({ breakdown: id }),
		ClickedEdit: ($) => $.evolve({ editing: true }),
		ClosedEdit: ($) => $.evolve({ editing: false }),
		SavedProject: ($) => $.evolve({ editing: false }).send(ToastProvider, showToast({ id: `project:${$.props.id}`, title: "Saved the project", variant: "success" })),
		// the app's toast offers Undo, by the id
		TrashedProject: ($, { name }) => $.evolve({ editing: false })
			.send(ToastProvider, showToast({ id: `trashed-project:${$.props.id}`, title: `Moved ${name} to the trash`, variant: "success" }))
			.run(Router.replace(IssueTrackerRoute, IssueTrackerRoute.Projects()).pipe(Command.asNoop)),
		ToggledBlocker: ($, { project, on }) => {
			const current = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).projects.find((p) => p.id === $.props.id)?.blockedBy ?? []
			const blockedBy = on ? [...current.filter((b) => b !== project), project] : current.filter((b) => b !== project)
			return $.run(SetBlockers.make({ id: $.props.id, blockedBy }).pipe(Command.match({ onSuccess: () => Component.noop, onFailure: ({ reason }) => ProjectPageMessage.FailedBlockers({ reason }) })))
		},
		FailedBlockers: ($, { reason }) => $.send(ToastProvider, showToast({ id: `blockers:${$.props.id}`, title: reason, variant: "danger" })),
		PickedHealth: ($, { health }) => $.evolve({ health }),
		ToggledPicker: ($, { update }) => $.evolve({ picker: update }),
		// a reaction shows at once and settles when the workspace comes back
		RequestedUpdateReaction: ($, { update, comment, emoji, on }) => {
			const request = `react:${update}:${comment ?? ""}:${emoji}:${$.model.reacting.length}:${on}`
			return $.evolve({ picker: null, reacting: (all) => [...all, { request, comment: comment ?? update, emoji, on }] })
				.run(talk(request, $.props.id, update, { _tag: "React", comment, emoji, on }))
		},
		RequestedReply: ($, { request, update, body }) => $.evolve({ talkOutcomes: (o) => [...o.slice(-40), pending(request)] })
			.run(talk(request, $.props.id, update, { _tag: "Post", body })),
		RequestedEditReply: ($, { request, update, comment, body }) => $.evolve({ talkOutcomes: (o) => [...o.slice(-40), pending(request)] })
			.run(talk(request, $.props.id, update, { _tag: "Edit", comment, body })),
		RequestedDeleteReply: ($, { request, update, comment }) => $.evolve({ talkOutcomes: (o) => [...o.slice(-40), pending(request)] })
			.run(talk(request, $.props.id, update, { _tag: "Delete", comment })),
		RequestedResource: ($, { request, change }) => $.evolve({ resourcesOutcome: pending(request) }).run(
			ChangeResources.make({ project: $.props.id, change }).pipe(
				Command.match({ onSuccess: () => ProjectPageMessage.AnsweredResource({ request, reason: null }), onFailure: ({ reason }) => ProjectPageMessage.AnsweredResource({ request, reason }) }),
				Command.afterRefetch("3 seconds"),
			)),
		AnsweredResource: ($, { request, reason }) => $.evolve({ resourcesOutcome: reason === null ? accepted(request) : refused(request, reason) }),
		AnsweredUpdate: ($, { request, reason }) => $.evolve({
			reacting: (all) => all.filter((r) => r.request !== request),
			talkOutcomes: (o) => [...o.filter((x) => x.request !== request), reason === null ? accepted(request) : refused(request, reason)],
		}),
		UpdatedUpdateBody: ($, { body }) => $.evolve({ body, error: null }),
		SubmittedUpdate: ($) => {
			if ($.model.posting !== null) return $.model
			if ($.model.body.trim() === "") return $.evolve({ error: "Say how the project is going before you post." })
			const update = { health: $.model.health, body: $.model.body.trim() }
			return $.evolve({ posting: update, body: "", error: null, writing: false })
				.run(PostUpdate.make({ project: $.props.id, ...update }).pipe(Command.afterRefetch("3 seconds")))
		},
		SucceededPostUpdate: ($) =>
			$.evolve({ posting: null }).send(ToastProvider, showToast({ id: `update:${$.props.id}`, title: "Update posted", variant: "success", timeout: 2500 })),
		// the words come back to the composer, so nothing is lost
		FailedPostUpdate: ($, { reason }) => $.evolve({ posting: null, body: $.model.posting?.body ?? $.model.body, error: reason, writing: true }),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
				.run(EditProjectIssue.make({ request, id: item, key, value }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededEditProjectIssue: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEditProjectIssue: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		RequestedOpen: ($, { item }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id: item } })).pipe(Command.asNoop)),
		RequestedCreate: ($, { group }) => $.emit(PageEvents.RequestedCreate({ values: { project: $.props.id, ...(group === undefined ? {} : { milestone: group === "" ? null : group }) } })),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
		RequestedCommand: ($, { id }) => {
			const command = commandOf(id)
			switch (command?._tag) {
				case "go": return $.run(Router.push(IssueTrackerRoute, command.route).pipe(Command.asNoop))
				case "create": return $.emit(PageEvents.RequestedCreate({ values: { project: $.props.id } }))
				case "shortcuts": return $.emit(PageEvents.RequestedShortcuts())
				default: return $.model
			}
		},
	},
	view: (h, model) => {
		const { now, id } = h.props
		const all = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const project = workspace.projects.find((p) => p.id === id)
		const fields = issueFieldsFor(workspace, all)
		const ready = () => {
			if (project === undefined) {
				return EmptyState(h, { headingLevel: 2, title: "This project doesn’t exist", hint: "It may have been deleted.",
					actions: [h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Projects()) }).children("All projects")] })
			}
			const progress = projectProgress(project.id, all, workspace.states)
			const blockers = (project.blockedBy ?? []).flatMap((b) => workspace.projects.filter((p) => p.id === b))
			const choices = blockerChoices(workspace.projects, project.id)
			const latest = latestUpdate(project)
			const priority = priorityOptions.find((o) => o.value === project.priority)
			const earlier = project.updates.slice(0, -1).reverse()
			const records = all.filter((i) => i.values["project"] === project.id).map((i) => ({ ...i, href: IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: i.id } })) }))
			const shownUpdate = model.posting === null ? latest : { ...model.posting, author: "kwame", at: now, id: "posting" }
			const writing = model.writing || model.error !== null
			const talkOf = (update: ProjectUpdate, previous: ProjectUpdate | undefined) => UpdateTalk(h, {
				update: updateWithReacting(update, model.reacting, meActor.name), previous, now, locale: localeOf(h, undefined) ?? "en-US",
				picking: model.picker === update.id, outcomes: model.talkOutcomes,
				onPicker: (open) => ProjectPageMessage.ToggledPicker({ update: open ? update.id : null }),
				onReact: (comment, emoji, on) => ProjectPageMessage.RequestedUpdateReaction({ update: update.id, comment, emoji, on }),
				onReply: (request, body) => ProjectPageMessage.RequestedReply({ request, update: update.id, body }),
				onEdit: (request, comment, body) => ProjectPageMessage.RequestedEditReply({ request, update: update.id, comment, body }),
				onDelete: (request, comment) => ProjectPageMessage.RequestedDeleteReply({ request, update: update.id, comment }),
			})
			const prop = (label: string, value: unknown) => [h.dt.key(`${label}:l`).attrs(sx(styles.propLabel)).children(label), h.dd.key(`${label}:v`).attrs(sx(styles.propValue)).children(value as never)]
			return h.div.attrs(sx(styles.body, styles.outlined)).children(
				model.editing && ProjectEditor(h, {
					key: `edit:${project.id}`,
					props: { project, projects: workspace.projects, me: "kwame", now },
					onEmit: { Saved: () => ProjectPageMessage.SavedProject(), Kept: () => ProjectPageMessage.ClosedEdit(), Trashed: ({ name }) => ProjectPageMessage.TrashedProject({ name }), Closed: () => ProjectPageMessage.ClosedEdit() },
				}),
				h.header.attrs({ id: "project-overview", ...sx(styles.section, styles.anchor) }).children(
					h.div.attrs(sx(styles.headRow)).children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon, styles.iconColor(project.color)) }).children(project.name.charAt(0)),
						Button(h, { size: "sm" }).attr("type", "button").on("click", ProjectPageMessage.ClickedEdit()).children("Edit project"),
					),
					h.h1.attrs(sx(styles.title)).children(project.name),
					h.p.attrs(sx(styles.summary)).children(project.summary),
					project.description !== undefined && h.div.attrs(sx(styles.description)).children(Prose(h, project.description)),
				),
				h.dl.attrs(sx(styles.props)).children(
					...prop("Status", h.span.attrs(sx(styles.chip)).children(projectStatusName(project, workspace.projectStatuses), ` · ${Math.round(progress.share * 100)}%`)),
					...prop("Priority", priority === undefined ? h.span.attrs(sx(styles.propLabel)).children("No priority") : Pill(h, priority)),
					...((project.labels?.length ?? 0) === 0 ? [] : prop("Labels", h.span.attrs({ role: "list", "aria-label": "Labels", ...sx(styles.blockers) }).children(
						...projectLabelsOf(project, workspace.projectLabels).map((l) => h.span.key(l.value).attrs({ role: "listitem" }).children(Pill(h, l)))))),
					...prop("Lead", h.span.attrs(sx(styles.chip)).children(Avatar(h, { id: project.lead, name: personName(project.lead), size: "xs", decorative: true }), personName(project.lead))),
					...prop("Members", h.span.attrs({ role: "list", "aria-label": `${project.members.length} members`, ...sx(styles.faces) }).children(
						...project.members.map((m, i) => h.span.key(m).attrs({ role: "listitem", ...sx(i > 0 && styles.face) }).children(Avatar(h, { id: m, name: personName(m), size: "xs" }))),
					)),
					...prop("Dates", h.span.attrs(sx(styles.chip)).children(`${shortDate(project.start, now, localeOf(h, undefined) ?? "en-US")} → ${targetLabel(project, now, localeOf(h, undefined) ?? "en-US")}`)),
					...prop("Blocked by", h.span.attrs(sx(styles.blockers)).children(
						...blockers.map((b) => h.a.key(b.id).attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Project({ params: { id: b.id } })), ...sx(styles.chip, styles.chipLink) }).children(
							ColorDot(h, { color: b.color, shape: "square" }), b.name,
						)),
						(blockers.length > 0 || choices.length > 0) && Menu(h, {
							key: "blockers",
							props: {
								label: blockers.length === 0 ? "Add" : "Change", size: "sm",
								...(choices.length + blockers.length > 7 ? { search: { placeholder: "Find a project…", empty: "No project matches" } } : {}),
								entries: [...blockers, ...choices].map((p) => ({ _tag: "Checkbox" as const, value: p.id, label: p.name, checked: blockers.includes(p) })),
							},
							onEmit: only({ RequestedToggle: ({ value, checked }) => ProjectPageMessage.ToggledBlocker({ project: value, on: checked }) }),
						}),
						blockers.length === 0 && choices.length === 0 && h.span.children("Nothing"),
					)),
					...prop("Teams", project.teams.map((t) => {
						const team = teamIn(workspace, t)
						return h.span.key(t).attrs(sx(styles.chip)).children(
							ColorDot(h, { color: team?.color ?? "currentColor" }),
							team?.name ?? t,
						)
					})),
				),
				// before the first update, one ask to write it; after, the latest with a way to add the next
				shownUpdate === undefined && !writing
					? h.button.attrs({ type: "button", id: "project-update", ...sx(styles.firstUpdate, styles.anchor) }).on("click", ProjectPageMessage.ClickedWriteUpdate()).children(
						h.span.attrs(sx(styles.cardTitle)).children("Write the first update"),
						h.span.attrs(sx(styles.firstHint)).children("Say how it’s going. Everyone on the project sees it in their inbox."),
					)
					: h.section.attrs({ "aria-labelledby": "project-update", ...sx(styles.card) }).children(
						h.div.attrs(sx(styles.cardHead)).children(
							h.h2.attrs({ id: "project-update", ...sx(styles.anchor, styles.cardTitle) }).children(shownUpdate === undefined ? "First update" : "Latest update"),
							shownUpdate !== undefined && HealthBadge(h, shownUpdate.health),
							shownUpdate !== undefined && h.span.children(`${personName(shownUpdate.author)} · ${model.posting === null ? ago(shownUpdate.at, now) : "Posting…"}`),
							!writing && h.span.attrs(sx(styles.cardAction)).children(Button(h, { size: "sm", emphasis: "ghost" }).attr("type", "button").on("click", ProjectPageMessage.ClickedWriteUpdate()).children("Write an update")),
						),
						shownUpdate !== undefined && h.p.attrs(sx(styles.updateBody, model.posting !== null && styles.pendingUpdate)).children(shownUpdate.body),
						...(latest !== undefined && model.posting === null ? talkOf(latest, project.updates.at(-2)) : []),
						(model.posting === null ? earlier : project.updates.slice().reverse()).length > 0 &&
							h.details.children(
								h.summary.attrs(sx(styles.cardHead)).children(`Earlier updates (${(model.posting === null ? earlier : project.updates).length})`),
								h.ul.attrs(sx(styles.older)).children(...(model.posting === null ? earlier : project.updates.slice().reverse()).map((u) =>
									h.li.key(u.id).attrs(sx(styles.olderItem)).children(
										h.div.attrs(sx(styles.cardHead)).children(HealthBadge(h, u.health), h.span.children(`${personName(u.author)} · ${ago(u.at, now)}`)),
										h.p.attrs(sx(styles.updateBody)).children(u.body),
										...talkOf(u, project.updates[project.updates.indexOf(u) - 1]),
									))),
							),
						writing && UpdateComposer(h, {
							health: model.health, body: model.body, error: model.error, note: "Everyone on the project sees it in their inbox.",
							onHealth: (health) => ProjectPageMessage.PickedHealth({ health }),
							onBody: (body) => ProjectPageMessage.UpdatedUpdateBody({ body }),
							onSubmit: ProjectPageMessage.SubmittedUpdate(),
							onCancel: ProjectPageMessage.ClickedCancelUpdate(),
						}),
					),
				h.section.attrs({ "aria-labelledby": "project-resources", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "project-resources", ...sx(styles.anchor, styles.sectionTitle) }).children("Resources"),
					RecordLinks(h, {
						key: `resources:${project.id}`,
						props: { id: project.id, links: project.resources ?? [], can: ["attach", "detach"], outcome: model.resourcesOutcome },
						onEmit: only({
							RequestedAttach: ({ request, url, title }) => ProjectPageMessage.RequestedResource({ request, change: { _tag: "Attach", url, title } }),
							RequestedDetach: ({ request, link }) => ProjectPageMessage.RequestedResource({ request, change: { _tag: "Detach", link } }),
						}),
					}),
				),
				h.section.attrs({ "aria-labelledby": "project-milestones", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "project-milestones", ...sx(styles.anchor, styles.sectionTitle) }).children("Milestones"),
					h.ul.attrs(sx(styles.milestones)).children(...project.milestones.map((m) => {
						const mine = projectProgress(project.id, all, workspace.states, m.id)
						return h.li.key(m.id).attrs(sx(styles.milestone)).children(
							h.span.attrs(sx(styles.milestoneName)).children("◇ ", m.name),
							h.span.attrs(sx(styles.milestoneDate)).children(shortDate(m.target, now, localeOf(h, undefined) ?? "en-US")),
							h.span.attrs(sx(styles.milestoneBar)).children(Progress(h, {
								key: `milestone:${m.id}`, value: Math.round(mine.share * 100), label: `${m.name} progress`, hideLabel: true, size: "sm",
								valueText: `${mine.done} of ${mine.issues} issues done`,
							})),
						)
					})),
				),
				progress.issues > 0 && h.div.attrs({ id: "project-progress", ...sx(styles.anchor) }).children(Breakdown(h, {
					title: "Progress",
					headingLevel: 2,
					breakdowns: projectBreakdowns(project.id, all, workspace),
					breakdown: model.breakdown,
					onBreakdown: (id) => ProjectPageMessage.PickedBreakdown({ id }),
					locale: localeOf(h, undefined) ?? "en-US",
				})),
				h.section.attrs({ "aria-labelledby": "project-issues", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "project-issues", ...sx(styles.anchor, styles.sectionTitle) }).children(`Issues · ${progress.done} of ${progress.issues} done`),
					h.div.attrs(sx(styles.issues)).children(RecordList(h, {
						key: `project:${project.id}`,
						props: {
							label: `${project.name} issues`, agentId: `issue-tracker-project:${project.id}`, records, fields, view: issueView, shortcuts: issueShortcuts, outcomes: model.outcomes,
							columns, create: "New issue", locale: localeOf(h, undefined) ?? "en-US",
							empty: { title: "No issues in this project yet", create: "New issue", art: "statuses" },
						},
						onEmit: only({
							RequestedEdit: (e) => ProjectPageMessage.RequestedEdit(e),
							RequestedOpen: ({ item }) => ProjectPageMessage.RequestedOpen({ item }),
							RequestedCreate: ({ group }) => ProjectPageMessage.RequestedCreate(group === undefined ? {} : { group }),
						}),
					})),
				),
				// what happened to it, newest last; the earlier ones wait behind Show earlier
				h.section.attrs({ "aria-labelledby": "project-activity", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "project-activity", ...sx(styles.anchor, styles.sectionTitle) }).children("Activity"),
					Activity(h, { key: `activity:${project.id}`, props: {
						label: `History of ${project.name}`, entries: AsyncResult.getOrElse(h.queries.activity, () => []), now, presentation: "compact", locale: localeOf(h, undefined) ?? "en-US",
					} }),
				),
			)
		}
		const body = () => QueryView(h, AsyncResult.all({ issues: h.queries.issues, workspace: h.queries.workspace }), {
			label: "Loading project",
			fill: true,
			loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading project", shape: "text", count: 6 })),
			copy: { Unreachable: "Couldn’t load this project." },
			retry: ProjectPageMessage.ClickedRetry(),
			ready,
		})
		return h.div.attrs(sx(frame.page)).children(Toaster(h, { style: frame.page, children: [h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Projects", href: IssueTrackerRoute.print(IssueTrackerRoute.Projects()) }, { label: project?.name ?? "Project" }],
				actions: project === undefined ? [] : [FavoriteStar(h, { key: `favorite:${project.id}`, props: { kind: "project", target: project.id, label: project.name } })] }),
			h.div.attrs(sx(frame.scroll)).children(
				project !== undefined && AsyncResult.isSuccess(h.queries.issues) && PageOutline(h, { key: `outline:${project.id}`, props: { label: `Sections of ${project.name}`, sections: projectSections(project, AsyncResult.getOrElse(h.queries.issues, () => [])) } }),
				body(),
			),
			TrackerCommands(h, {
				commands: navigationCommands(all, AsyncResult.getOrElse(h.queries.views, () => []), workspace, now),
				onCommand: (id) => ProjectPageMessage.RequestedCommand({ id }),
			}),
		)] }))
	},
})

/** A reply or a reaction on an update, answering its request. */
const talk = (request: string, project: string, update: string, change: UpdateChange) =>
	ChangeUpdate.make({ project, update, change }).pipe(
		Command.match({ onSuccess: () => ProjectPageMessage.AnsweredUpdate({ request, reason: null }), onFailure: ({ reason }) => ProjectPageMessage.AnsweredUpdate({ request, reason }) }),
		Command.afterRefetch("3 seconds"),
	)

export const ProjectPage = ProjectPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer, PostUpdate.layer, EditProjectIssue.layer, SetBlockers.layer, ChangeUpdate.layer, ChangeResources.layer, GetProjectActivity.layer).pipe(Layer.provide(IssuesLive)),
))
