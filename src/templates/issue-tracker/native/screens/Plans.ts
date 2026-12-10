import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Renderer, Router, UiSchema } from "effect/ui"
import { Effect, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { type Item, View } from "../../../../domain/Record.ts"
import { filterItems, groupItems, sortItems } from "../../../../domain/RecordQuery.ts"
import { completedByRecency, withinCompleted } from "../../../../domain/Completion.ts"
import { ViewToolbar } from "../../../../native/ViewToolbar.ts"
import { GlyphView } from "../../../../native/Glyph.ts"
import { addDays } from "../../../../dates/DateMath.ts"
import { Button } from "../../../../native/Button.ts"
import { DatePicker } from "../../../../native/DatePicker.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { NumberInput } from "../../../../native/NumberInput.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { Menu } from "../../../../native/Menu.ts"
import { Board } from "../../../../native/Board.ts"
import { accepted, Outcome, refused } from "../../../../domain/Outcome.ts"
import { isOverdue, nextMilestone, projectBoardCard, projectCompletion, projectFields, projectRecords, shownProjectView } from "../../domain/ProjectBoard.ts"
import { only } from "../../../../Emit.ts"
import { Progress } from "../../../../native/Progress.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { pushTo } from "../../../../layout/stack.ts"
import { issueFieldsFor, priorityOptions } from "../../domain/Issue.ts"
import { UpdateTalk } from "./UpdateTalk.ts"
import { ProjectResources, UpdateComposer } from "./ProjectExtras.ts"
import { blockerChoices, burnUp, changeCycle, targetLabel, type CycleChange, cycleName, cycleState, draftOf, healthColor, healthLabel, latestUpdate, personName, type Project, ProjectDraft, projectLabelsOf, projectProgress, projectStatusName, shortDate, type Workspace, emptyWorkspace, withPriority, withStatus } from "../../domain/Workspace.ts"
import { Pill } from "../../../../native/Fields.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { Activity } from "../../../../native/Activity.ts"
import { GetProjectActivity } from "../../queries/GetProjectActivity.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { IssueTrackerRoute, projectsRoute } from "../../routes.ts"
import { ListProjectViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { ChangeCycle, ChangeView, SaveProject, SetBlockers, ViewChange } from "../../writes.ts"
import { ProjectSheet } from "./ProjectSheet.ts"
import { Prose } from "../../../../native/Prose.ts"
import { PageOutline } from "../../../../native/PageOutline.ts"
import { projectSections } from "../../projectForm.ts"
import { IssueRow } from "./rows.ts"
import { Breakdown, CyclePanel, CycleTimeline, timelineOrder } from "../../../../native/Cycles.ts"
import { cycleBreakdowns, cycleEntry, projectBreakdowns } from "../../domain/CycleEntry.ts"

// Cycles and projects on a phone. Each list is a column of cards with what to know at a glance (a
// cycle's dates, days left and how much is done; a project's status, health, lead and target), and a
// card opens its page over the list: the summary up top, then its issues by status. Projects also
// lie on a board by status, where moving a card changes its status.

const plansFields = {
	PressedRetry: {},
	PressedCycle: { id: Schema.String },
	PressedProject: { id: Schema.String },
	PressedIssue: { id: Schema.String },
} as const
const PlansMessage = UiSchema.TaggedEnum(plansFields)

const ProjectsMessage = UiSchema.TaggedEnum({
	...plansFields,
	PressedNewProject: {},
	PressedEditProject: {},
	ClosedProjectSheet: {},
	KeptProject: { id: Schema.String },
	SavedProject: { id: Schema.String, name: Schema.String, created: Schema.Boolean },
	TrashedProject: { id: Schema.String, name: Schema.String },
	/** a project checked or unchecked under Blocked by */
	ToggledBlocker: { project: Schema.String, on: Schema.Boolean },
	FailedBlockers: { reason: Schema.String },
	/** Display or a filter changed how the projects show */
	ChangedView: { view: View },
	/** the saved views' chips: show one, keep one, or change one */
	PickedView: { view: Schema.String },
	RequestedChangeView: { change: ViewChange },
	SettledChangeView: { id: Schema.String, kind: Schema.String },
	/** the project's progress split: assignees, labels or priority */
	PickedBreakdown: { id: Schema.String },
	/** a card moved to another column, or a priority picked: the project as changed */
	RequestedStatus: { request: Schema.String, project: Schema.String, draft: ProjectDraft },
	SettledStatus: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	/** a part of a project's screen laid out this far down; `in` the head, or the screen itself */
	LaidOutSection: { id: Schema.String, y: Schema.Number },
	/** the outline asked for a section */
	PickedSection: { id: Schema.String },
})

const ProjectScroll = Native.ref("TrackerProject.scroll")

/** Where a section starts in a project's scroll: the head's parts lay out inside the head. Null before it has. */
const sectionY = (tops: Readonly<Record<string, number>>, id: string): number | null => {
	if (id === "project-overview") return 0
	const top = tops[id]
	if (top === undefined) return null
	return id === "project-issues" ? top : (tops["head"] ?? 0) + top
}

/** Scrolls a project's screen to `y`. */
const ScrollProject = Command.make("TrackerProject.scroll", { args: { y: Schema.Number } }, ({ y }) =>
	Effect.gen(function* () {
		const node = yield* Renderer.Refs.use((refs) => refs.lookup(ProjectScroll))
		const host = yield* Effect.serviceOption(Native.Host)
		if (Option.isSome(node) && Option.isSome(host)) host.value.scrollTo(node.value, 0, y, true)
		return Component.noop
	}))

const push = pushTo(IssueTrackerRoute)

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
	// cards and their headings start at the screen's gutter, in line with the large title
	content: { gap: t.space.md, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xxl },
	section: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingTop: t.space.sm },
	card: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderCurve: "continuous", backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	pressed: { backgroundColor: t.color.hover },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	dot: { width: 10, height: 10, borderRadius: t.corner.pill },
	name: { ...t.type.cardTitle, color: t.color.fg, flex: 1, minWidth: 0 },
	meta: { ...t.type.meta, color: t.color.muted },
	milestones: { gap: t.space.xs },
	milestoneName: { ...t.type.body, color: t.color.fg, flex: 1, minWidth: 0 },
	late: { color: t.color.danger },
	summary: { ...t.type.body, color: t.color.fg },
	head: { gap: t.space.sm, padding: t.space.xl, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	title: { ...t.type.pageTitle, color: t.color.fg },
	group: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	issues: { paddingBottom: t.space.xxl },
	link: { alignSelf: "flex-start", paddingVertical: t.space.xs, borderRadius: t.corner.control },
	linkText: { ...t.type.meta, color: t.color.accent, fontWeight: t.weight.semibold },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm, paddingTop: t.space.xs },
	// New project, then the layout at the row's end
	toolbar: { gap: t.space.sm },
	tools: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: t.space.sm, paddingTop: t.space.xs },
	boardActions: { paddingHorizontal: t.space.xl, paddingBottom: t.space.md },
	problem: { ...t.type.body, color: t.color.danger },
	form: { gap: t.space.lg },
	blockers: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: t.space.md, rowGap: t.space.xs },
	pills: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
} as const))

type S = ReturnType<typeof styles>

/** "4 of 9 done" */
const doneOf = (done: number, all: number) => `${done} of ${all} done`

/** "4 of 9 points done", as the web counts a cycle. */

/** The issues as rows under their status headings. */
const issuesByStatus = <M>(h: Native.H<M>, s: S, issues: ReadonlyArray<Item>, all: ReadonlyArray<Item>, workspace: Workspace, open: (id: string) => M) => {
	const fields = issueFieldsFor(workspace, all)
	const status = fields.find((f) => f.key === "status")
	if (issues.length === 0) return [h.view.key("empty").children(EmptyState(h, { art: "statuses", title: "No issues yet", hint: "Issues planned into it show here.", variant: "compact" }))]
	const groups = status === undefined ? [{ value: "all", label: "Issues", items: issues }] : groupItems(issues, status, {})
	return groups.map((g) =>
		h.view.key(g.value).children(
			h.text.style(s.group).prop("role", "heading").children(`${g.label} · ${g.items.length}`),
			...g.items.map((issue) => h.view.key(issue.id).children(IssueRow(h, { issue, fields, onPress: open(issue.id) }))),
		),
	)
}

// --- cycles ---------------------------------------------------------------------------------------

export const CyclesScreen = Native.component({
	name: "TrackerCycles",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: PlansMessage,
	reads: { theme: themeSource },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		PressedCycle: ($, { id }) => $.run(push(IssueTrackerRoute.Cycle({ params: { id } }))),
		PressedProject: ($, { id }) => $.run(push(IssueTrackerRoute.Project({ params: { id } }))),
		PressedIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const { now, page } = h.props
		if (!AsyncResult.isSuccess(h.queries.workspace)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.workspace, { label: "Loading plans", fill: true, retry: PlansMessage.PressedRetry(), ready: () => null }))
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const { cycles, states } = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		if (cycles.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "No cycles yet", hint: "Cycles plan the team's next weeks." }))
		return h.scroll.style(s.list).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.key("cycles").style(s.content).children(CycleTimeline(h, {
				label: "Cycles",
				cycles: timelineOrder(cycles.map((c) => cycleEntry(c, issues, states))),
				now,
				onOpen: (id) => PlansMessage.PressedCycle({ id }),
				testID: "cycles",
			})),
		)
	},
})

/** A cycle's page: what the edit sheet and Start now and End today send, beside the shared presses. */
const CycleMessage = UiSchema.TaggedEnum({
	...plansFields,
	PressedEdit: {},
	ClosedEdit: {},
	PickedBreakdown: { id: Schema.String },
	ChangedName: { value: Schema.String },
	PickedStart: { value: Schema.NullOr(Schema.String) },
	PickedEnd: { value: Schema.NullOr(Schema.String) },
	ChangedCapacity: { value: Schema.NullOr(Schema.Number) },
	PressedSave: {},
	PressedStartNow: {},
	PressedEndToday: {},
	SucceededChange: { said: Schema.String },
	FailedChange: { reason: Schema.String },
})

const CycleDraft = Schema.Struct({ name: Schema.String, start: Schema.String, end: Schema.String, capacity: Schema.NullOr(Schema.Number), problem: Schema.NullOr(Schema.String), saving: Schema.Boolean })

const changeCommand = (id: string, change: CycleChange, said: string) =>
	ChangeCycle.make({ id, change }).pipe(Command.match({
		onSuccess: () => CycleMessage.SucceededChange({ said }),
		onFailure: ({ reason }) => CycleMessage.FailedChange({ reason }),
	}))

export const CycleScreen = Native.component({
	name: "TrackerCycle",
	props: Schema.Struct({ id: Schema.String, now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ editing: Schema.NullOr(CycleDraft), changing: Schema.Boolean, breakdown: Schema.NullOr(Schema.String) }),
	message: CycleMessage,
	reads: { theme: themeSource },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ editing: null, changing: false, breakdown: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		PressedCycle: ($, { id }) => $.run(push(IssueTrackerRoute.Cycle({ params: { id } }))),
		PressedProject: ($, { id }) => $.run(push(IssueTrackerRoute.Project({ params: { id } }))),
		PressedIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
		PressedEdit: ($) => {
			const cycle = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).cycles.find((c) => c.id === $.props.id)
			return cycle === undefined ? $.model : $.evolve({ editing: { name: cycle.name ?? "", start: cycle.start, end: cycle.end, capacity: cycle.capacity, problem: null, saving: false } })
		},
		ClosedEdit: ($) => $.evolve({ editing: null }),
		PickedBreakdown: ($, { id }) => $.evolve({ breakdown: id }),
		ChangedName: ($, { value }) => $.evolve({ editing: (d) => (d === null ? null : { ...d, name: value, problem: null }) }),
		PickedStart: ($, { value }) => $.evolve({ editing: (d) => (d === null || value === null ? d : { ...d, start: value, problem: null }) }),
		PickedEnd: ($, { value }) => $.evolve({ editing: (d) => (d === null || value === null ? d : { ...d, end: value, problem: null }) }),
		ChangedCapacity: ($, { value }) => $.evolve({ editing: (d) => (d === null ? null : { ...d, capacity: value, problem: null }) }),
		PressedSave: ($) => {
			const d = $.model.editing
			if (d === null || d.saving) return $.model
			const change = { _tag: "Edit" as const, name: d.name, start: d.start, end: d.end, capacity: d.capacity ?? Number.NaN }
			// the service's rules, checked here first
			const checked = changeCycle(AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).cycles, $.props.id, change, $.props.now)
			if ("problem" in checked) return $.evolve({ editing: { ...d, problem: checked.problem } })
			return $.evolve({ editing: { ...d, saving: true } }).run(changeCommand($.props.id, change, "Saved the cycle"))
		},
		PressedStartNow: ($) => ($.model.changing ? $.model : $.evolve({ changing: true }).run(changeCommand($.props.id, { _tag: "StartNow" }, "The cycle started today"))),
		PressedEndToday: ($) => ($.model.changing ? $.model : $.evolve({ changing: true }).run(changeCommand($.props.id, { _tag: "EndToday" }, "The cycle ends today"))),
		SucceededChange: ($, { said }) => $.evolve({ editing: null, changing: false }).send(ToastProvider, showToast({ id: `cycle:${$.props.id}`, title: said, variant: "success" })),
		FailedChange: ($, { reason }) => $.model.editing !== null
			? $.evolve({ editing: (d) => (d === null ? null : { ...d, saving: false, problem: reason }), changing: false })
			: $.evolve({ changing: false }).send(ToastProvider, showToast({ id: `cycle-failed:${$.props.id}`, title: "The cycle didn't change", description: reason, variant: "danger" })),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { now, id } = h.props
		const loaded = AsyncResult.all([h.queries.workspace, h.queries.issues])
		if (!AsyncResult.isSuccess(loaded)) return h.view.style(s.screen).children(QueryView(h, loaded, { label: "Loading plans", fill: true, retry: CycleMessage.PressedRetry(), ready: () => null }))
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const cycle = workspace.cycles.find((c) => c.id === id)
		if (cycle === undefined) return EmptyState(h, { title: "This cycle isn't here", hint: "It may have been removed." })
		const all = AsyncResult.getOrElse(h.queries.issues, () => [])
		const mine = all.filter((i) => i.values["cycle"] === cycle.id)
		const state = cycleState(cycle, now)
		const d = model.editing
		const today = now.slice(0, 10)
		return h.view.style(s.screen).children(
			h.scroll.style(s.list).contentContainerStyle(s.issues).pipe(pageScroll(h, h.props.page)).children(
				h.view.style(s.head).children(
					CyclePanel(h, {
						cycle: cycleEntry(cycle, all, workspace.states),
						now,
						days: burnUp(cycle, all, now, workspace.states),
						breakdowns: cycleBreakdowns(cycle, all, workspace),
						breakdown: model.breakdown,
						onBreakdown: (id) => CycleMessage.PickedBreakdown({ id }),
						testID: "cycle-panel",
					}),
					h.view.style(s.actions).children(
						Button(h, { label: "Edit cycle", emphasis: "outline", size: "sm", onPress: CycleMessage.PressedEdit(), testID: "edit-cycle" }),
						state === "upcoming" && Button(h, { label: "Start now", emphasis: "outline", size: "sm", busy: model.changing, onPress: CycleMessage.PressedStartNow(), testID: "start-cycle" }),
						state === "current" && cycle.end > today && Button(h, { label: "End today", emphasis: "outline", size: "sm", busy: model.changing, onPress: CycleMessage.PressedEndToday(), testID: "end-cycle" }),
					),
				),
				...issuesByStatus(h, s, mine, all, workspace, (issue) => CycleMessage.PressedIssue({ id: issue })),
			),
			Sheet(h, {
				key: "edit",
				open: d !== null,
				title: `Edit ${cycleName(cycle)}`,
				onOpenChange: (open) => (open ? undefined : CycleMessage.ClosedEdit()),
				children: d === null ? [] : [
					TextField(h, { key: "name", label: "Name", optional: true, value: d.name, placeholder: `Cycle ${cycle.number}`, onChange: (value) => CycleMessage.ChangedName({ value }), testID: "cycle-name" }),
					DatePicker(h, {
						key: "start",
						props: { label: "Start", value: d.start, today, clearable: false, ...(state === "upcoming" ? { min: addDays(today, 1) } : { description: "It has started.", disabled: true }) },
						onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => CycleMessage.PickedStart({ value }) },
					}),
					DatePicker(h, {
						key: "end",
						props: { label: "End", value: d.end, today, clearable: false, min: d.start, ...(state === "completed" ? { description: "It's over.", disabled: true } : {}) },
						onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => CycleMessage.PickedEnd({ value }) },
					}),
					NumberInput(h, { key: "capacity", label: "Capacity", description: "Points the team expects to finish.", value: d.capacity, min: 0, buttons: true, onChange: (value) => CycleMessage.ChangedCapacity({ value }), testID: "cycle-capacity" }),
					d.problem !== null && h.text.key("problem").style(s.problem).prop("role", "alert").children(d.problem),
				],
				footer: [Button(h, { label: "Save", tone: "accent", busy: d?.saving === true, busyLabel: "Saving…", onPress: CycleMessage.PressedSave(), testID: "save-cycle" })],
			}),
		)
	},
})

// --- projects -------------------------------------------------------------------------------------

/** A project's card; `hidden` holds the properties Display leaves out. */
const projectCard = <M>(h: Native.H<M>, s: S, project: Project, issues: ReadonlyArray<Item>, workspace: Pick<Workspace, "states" | "projectStatuses" | "projectLabels">, now: string, hidden: ReadonlyArray<string>, onPress: M) => {
	const shows = (key: string) => !hidden.includes(key)
	const progress = projectProgress(project.id, issues, workspace.states)
	const status = projectStatusName(project, workspace.projectStatuses)
	const labels = shows("labels") ? projectLabelsOf(project, workspace.projectLabels) : []
	const health = shows("health") ? latestUpdate(project)?.health : undefined
	const next = shows("milestone") ? nextMilestone(project, now) : undefined
	const priority = shows("priority") ? priorityOptions.find((o) => o.value === project.priority) : undefined
	const late = isOverdue(project, now)
	const target = shows("target") ? `Target ${targetLabel(project, now)}${late ? " · Overdue" : ""}` : late ? "Overdue" : undefined
	const meta = [shows("status") ? status : undefined, shows("lead") ? personName(project.lead) : undefined].filter((x) => x !== undefined)
	return Pressable(h, { onPress, props: { ...pressFeedback(s.pressed) } })
		.key(project.id)
		.style(s.card)
		.prop("role", "button")
		.prop("accessibilityLabel", [project.name, status, priority === undefined ? undefined : `${priority.label} priority`, ...labels.map((l) => l.label), health === undefined ? undefined : healthLabel[health], target === undefined ? undefined : `Target ${targetLabel(project, now)}${late ? ", overdue" : ""}`, next === undefined ? undefined : `Next milestone ${next.name}`, doneOf(progress.done, progress.issues)].filter((x) => x !== undefined).join(". "))
		.prop("testID", `project-${project.id}`)
		.children(
			h.view.style(s.top).children(
				h.view.style({ ...s.dot, backgroundColor: project.color }),
				h.text.style(s.name).prop("numberOfLines", 1).children(project.name),
				priority?.glyph !== undefined && GlyphView(h, priority.glyph),
				health !== undefined && h.text.style({ ...s.meta, color: healthColor[health] }).children(healthLabel[health]),
			),
			(meta.length > 0 || target !== undefined) && h.text.style(s.meta).children(meta.map((m) => `${m} · `).join(""), target !== undefined && h.text.style(late ? s.late : {}).children(target)),
			next !== undefined && h.text.style(s.meta).children(`◇ ${next.name} · ${shortDate(next.target)}`),
			labels.length > 0 && h.view.style(s.pills).children(...labels.map((l) => h.view.key(l.value).children(Pill(h, l)))),
			shows("progress") && Progress(h, { label: "Done", hideLabel: true, value: progress.share * 100, size: "sm", tone: "success" }),
		)
}

export const ProjectsScreen = Native.component({
	name: "TrackerProjects",
	/** `view`: the saved view the route names; null for the first */
	props: Schema.Struct({ now: Schema.String, view: Schema.optional(Schema.NullOr(Schema.String)), page: Schema.optional(PageProp) }),
	/** `draft`: a change to the shown view that isn't saved yet */
	model: Schema.Struct({ editing: Schema.Boolean, draft: Schema.NullOr(Schema.Struct({ view: Schema.String, value: View })), outcomes: Schema.Array(Outcome) }),
	message: ProjectsMessage,
	reads: { theme: themeSource, toast: { provider: ToastProvider, optional: true } },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		views: { query: ListProjectViews, args: () => ({}) },
	},
}).make({
	init: () => ({ editing: false, draft: null, outcomes: [] }),
	update: {
		ChangedView: ($, { view }) => {
			const { saved } = shownProjectView(AsyncResult.getOrElse($.queries.views, () => []), $.props.view ?? null, null)
			return saved === undefined ? $.model : $.evolve({ draft: { view: saved.id, value: view } })
		},
		// the chips swap the view in place, so Back leaves the list rather than walking its views
		PickedView: ($, { view }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => [])
			return views.some((v) => v.id === view) ? $.evolve({ draft: null }).run(Router.replace(IssueTrackerRoute, projectsRoute(view, views[0]?.id)).pipe(Command.asNoop)) : $.model
		},
		RequestedChangeView: ($, { change }) =>
			$.run(ChangeView.make({ change }).pipe(Command.match({
				onSuccess: (id) => ProjectsMessage.SettledChangeView({ id, kind: change._tag }),
				onFailure: () => ProjectsMessage.SettledChangeView({ id: "", kind: "Failed" }),
			}))),
		// a view saved over shows as saved; a new one opens; deleting the one on screen goes back to the first
		SettledChangeView: ($, { id, kind }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => [])
			if (kind === "Delete" && id === $.props.view) return $.evolve({ draft: null }).run(Router.replace(IssueTrackerRoute, IssueTrackerRoute.Projects()).pipe(Command.asNoop))
			if (kind !== "Save") return $.model
			return id === shownProjectView(views, $.props.view ?? null, null).saved?.id
				? $.evolve({ draft: null })
				: $.evolve({ draft: null }).run(Router.replace(IssueTrackerRoute, projectsRoute(id, views[0]?.id)).pipe(Command.asNoop))
		},
		PickedBreakdown: ($) => $.model,
		RequestedStatus: ($, { request, project, draft }) =>
			$.run(SaveProject.make({ id: project, draft }).pipe(Command.match({
				onSuccess: () => ProjectsMessage.SettledStatus({ request, reason: null }),
				onFailure: ({ reason }) => ProjectsMessage.SettledStatus({ request, reason }),
			}))),
		SettledStatus: ($, { request, reason }) => $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== request).slice(-20), reason === null ? accepted(request) : refused(request, reason)] }),
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		PressedCycle: ($, { id }) => $.run(push(IssueTrackerRoute.Cycle({ params: { id } }))),
		PressedProject: ($, { id }) => $.run(push(IssueTrackerRoute.Project({ params: { id } }))),
		PressedIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
		PressedNewProject: ($) => $.evolve({ editing: true }),
		PressedEditProject: ($) => $.model,
		ClosedProjectSheet: ($) => $.evolve({ editing: false }),
		KeptProject: ($, { id }) => $.evolve({ editing: false }).send(ToastProvider, showToast({ id: `project-draft:${id}`, title: "Kept in Drafts", variant: "success" })),
		SavedProject: ($, { id, name }) => $.evolve({ editing: false })
			.send(ToastProvider, showToast({ id: `project:${id}`, title: `Created ${name}`, variant: "success" }))
			.run(push(IssueTrackerRoute.Project({ params: { id } }))),
		TrashedProject: ($) => $.evolve({ editing: false }),
		// blockers are set on a project's own screen, and only it has an outline
		ToggledBlocker: ($) => $.model,
		FailedBlockers: ($) => $.model,
		LaidOutSection: ($) => $.model,
		PickedSection: ($) => $.model,
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { now, page } = h.props
		if (!AsyncResult.isSuccess(h.queries.workspace)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.workspace, { label: "Loading plans", fill: true, retry: ProjectsMessage.PressedRetry(), ready: () => null }))
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const { projects } = workspace
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const { saved, view } = shownProjectView(views, h.props.view ?? null, model.draft)
		const today = now.slice(0, 10)
		const fields = projectFields(workspace)
		const all = projectRecords(projects, issues, workspace, now, (id) => IssueTrackerRoute.print(IssueTrackerRoute.Project({ params: { id } })))
		const records = filterItems(withinCompleted(all, view, projectCompletion, today), view.filter, fields)
		// New project, then Display and the filters in a row of their own
		const toolbar = h.view.key("actions").style(s.toolbar).children(
			h.view.style(s.tools).children(Button(h, { label: "New project", emphasis: "outline", size: "sm", onPress: ProjectsMessage.PressedNewProject(), testID: "new-project" })),
			ViewToolbar(h, {
				key: "projects-view",
				props: {
					label: "Projects", fields, view, views, active: saved?.id ?? null, layouts: ["list", "board"], completion: projectCompletion, items: all, today,
					count: !AsyncResult.isSuccess(h.queries.issues) ? undefined : { shown: records.length, total: all.length, noun: { one: "project", other: "projects" } },
				},
				onEmit: only({
					RequestedView: ({ view }) => ProjectsMessage.ChangedView({ view }),
					RequestedSelectView: ({ view }) => ProjectsMessage.PickedView({ view }),
					RequestedSaveView: ({ view: id, label, config }) => ProjectsMessage.RequestedChangeView({ change: { _tag: "Save", id, label, view: config, of: "projects" } }),
					RequestedRenameView: ({ view: id, label }) => ProjectsMessage.RequestedChangeView({ change: { _tag: "Rename", id, label } }),
					RequestedMarkView: ({ view: id, mark }) => ProjectsMessage.RequestedChangeView({ change: { _tag: "Mark", id, mark } }),
					RequestedDeleteView: ({ view: id }) => ProjectsMessage.RequestedChangeView({ change: { _tag: "Delete", id } }),
				}),
			}),
		)
		const edit = ({ request, item, key, value }: { readonly request: string; readonly item: string; readonly key: string; readonly value: unknown }) => {
			const project = projects.find((p) => p.id === item)
			if (project === undefined) return undefined
			if (key === "status" && typeof value === "string") return ProjectsMessage.RequestedStatus({ request, project: item, draft: withStatus(draftOf(project), workspace.projectStatuses, value) })
			if (key === "priority") return ProjectsMessage.RequestedStatus({ request, project: item, draft: withPriority(draftOf(project), typeof value === "string" ? value : "") })
			return undefined
		}
		// the list's order and sections, as Display says: workspace order and a section per status by default
		const sorted = completedByRecency(sortItems(records, fields, view.sort, undefined), view, projectCompletion)
		const by = view.groupBy == null ? undefined : fields.find((f) => f.key === view.groupBy)
		const groups = by === undefined ? [{ value: "all", label: "", items: sorted }] : groupItems(sorted, by, {})
		return h.view.style(s.screen).children(
			projects.length === 0
				? h.view.key("empty").style(s.list).children(LargeTitle(h, page), EmptyState(h, { title: "No projects yet", hint: "Projects gather issues toward an outcome and a date.", actions: Button(h, { label: "New project", size: "sm", onPress: ProjectsMessage.PressedNewProject() }) }))
				: view.layout === "board"
				? h.view.key("board").style(s.list).children(
					LargeTitle(h, page),
					h.view.style(s.boardActions).children(toolbar),
					Board(h, {
						key: "projects-board",
						props: {
							label: "Projects", agentId: "issue-tracker-projects-board", noun: { one: "project", other: "projects" },
							records, fields, view: { ...view, groupBy: view.groupBy ?? "status" }, card: projectBoardCard.filter((c) => !view.hidden.includes(c.key)),
							columnWidth: "narrow", outcomes: model.outcomes,
						},
						onEmit: only({
							RequestedOpen: ({ item }) => ProjectsMessage.PressedProject({ id: item }),
							RequestedEdit: edit,
						}),
					}),
				)
				: h.scroll.style(s.list).pipe(pageScroll(h, page)).children(
					LargeTitle(h, page),
					h.view.key("projects").style(s.content).children(
						toolbar,
						records.length === 0 && EmptyState(h, { title: "No projects match", hint: "Change the filter, or show finished projects in Display." }),
						...groups.flatMap((group) => [
							by !== undefined && h.text.key(`h-${group.value}`).style(s.section).prop("role", "heading").children(group.label),
							...group.items.flatMap((item) => projects.filter((p) => p.id === item.id)).map((p) => projectCard(h, s, p, issues, workspace, now, view.hidden, ProjectsMessage.PressedProject({ id: p.id }))),
						]),
					),
				),
			model.editing && ProjectSheet(h, {
				key: "new-project",
				props: { project: null, projects, me: "kwame", now },
				onEmit: { Saved: (e) => ProjectsMessage.SavedProject(e), Kept: (e) => ProjectsMessage.KeptProject(e), Trashed: (e) => ProjectsMessage.TrashedProject(e), Closed: () => ProjectsMessage.ClosedProjectSheet() },
			}),
		)
	},
})

export const ProjectScreen = Native.component({
	name: "TrackerProject",
	props: Schema.Struct({ id: Schema.String, now: Schema.String, page: Schema.optional(PageProp) }),
	/** `tops`: where the outline's sections laid out, the head's parts from the head's top ("head" is the head's own) */
	model: Schema.Struct({ editing: Schema.Boolean, breakdown: Schema.NullOr(Schema.String), tops: Schema.Record(Schema.String, Schema.Number) }),
	message: ProjectsMessage,
	reads: { theme: themeSource, toast: { provider: ToastProvider, optional: true } },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		activity: { query: GetProjectActivity, args: ({ props }) => ({ id: props.id }) },
	},
}).make({
	init: () => ({ editing: false, breakdown: null, tops: {} }),
	update: {
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		PressedCycle: ($, { id }) => $.run(push(IssueTrackerRoute.Cycle({ params: { id } }))),
		PressedProject: ($, { id }) => $.run(push(IssueTrackerRoute.Project({ params: { id } }))),
		PressedIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
		PressedNewProject: ($) => $.model,
		PressedEditProject: ($) => $.evolve({ editing: true }),
		ClosedProjectSheet: ($) => $.evolve({ editing: false }),
		KeptProject: ($) => $.evolve({ editing: false }),
		SavedProject: ($) => $.evolve({ editing: false }).send(ToastProvider, showToast({ id: `project:${$.props.id}`, title: "Saved the project", variant: "success" })),
		// the app's toast offers Undo, by the id
		TrashedProject: ($, { id, name }) => $.evolve({ editing: false })
			.send(ToastProvider, showToast({ id: `trashed-project:${id}`, title: `Moved ${name} to the trash`, variant: "success" }))
			.run(Router.Back.make().pipe(Command.asNoop)),
		ToggledBlocker: ($, { project, on }) => {
			const current = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).projects.find((p) => p.id === $.props.id)?.blockedBy ?? []
			const blockedBy = on ? [...current.filter((b) => b !== project), project] : current.filter((b) => b !== project)
			return $.run(SetBlockers.make({ id: $.props.id, blockedBy }).pipe(Command.match({ onSuccess: () => Component.noop, onFailure: ({ reason }) => ProjectsMessage.FailedBlockers({ reason }) })))
		},
		FailedBlockers: ($, { reason }) => $.send(ToastProvider, showToast({ id: `blockers:${$.props.id}`, title: reason, variant: "danger" })),
		// the list's Display and board moves; a project's own screen has neither
		ChangedView: ($) => $.model,
		PickedView: ($) => $.model,
		RequestedChangeView: ($) => $.model,
		SettledChangeView: ($) => $.model,
		PickedBreakdown: ($, { id }) => $.evolve({ breakdown: id }),
		RequestedStatus: ($) => $.model,
		SettledStatus: ($) => $.model,
		LaidOutSection: ($, { id, y }) => ($.model.tops[id] === y ? $.model : $.evolve({ tops: (tops) => ({ ...tops, [id]: y }) })),
		PickedSection: ($, { id }) => {
			const y = sectionY($.model.tops, id)
			return y === null ? $.model : $.run(ScrollProject.make({ y }))
		},
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { now, id } = h.props
		const loaded = AsyncResult.all([h.queries.workspace, h.queries.issues])
		if (!AsyncResult.isSuccess(loaded)) return h.view.style(s.screen).children(QueryView(h, loaded, { label: "Loading plans", fill: true, retry: ProjectsMessage.PressedRetry(), ready: () => null }))
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const project = workspace.projects.find((p) => p.id === id)
		if (project === undefined) return EmptyState(h, { title: "This project isn't here", hint: "It may have been removed." })
		const all = AsyncResult.getOrElse(h.queries.issues, () => [])
		const progress = projectProgress(project.id, all, workspace.states)
		const update = latestUpdate(project)
		const mine = all.filter((i) => i.values["project"] === project.id)
		const blockers = (project.blockedBy ?? []).flatMap((b) => workspace.projects.filter((p) => p.id === b))
		const choices = blockerChoices(workspace.projects, project.id)
		const priority = priorityOptions.find((o) => o.value === project.priority)
		const laidOut = (id: string) => ({ layout }: { readonly layout: { readonly y: number } }) => ProjectsMessage.LaidOutSection({ id, y: layout.y })
		const groups = issuesByStatus(h, s, mine, all, workspace, (issue) => ProjectsMessage.PressedIssue({ id: issue }))
		// the outline lists a section once it has laid out somewhere to scroll to
		const sections = projectSections(project, all, true).filter((section) => sectionY(model.tops, section.id) !== null)
		return h.view.style(s.screen).children(
			h.scroll.ref(ProjectScroll).style(s.list).contentContainerStyle(s.issues).pipe(pageScroll(h, h.props.page)).children(
				h.view.style(s.head).on("layout", laidOut("head")).children(
					h.text.style(s.title).prop("role", "heading").children(project.name),
					h.text.style(s.meta).children(`${projectStatusName(project, workspace.projectStatuses)}${priority === undefined ? "" : ` · ${priority.label} priority`} · Led by ${personName(project.lead)} · Target ${targetLabel(project, now)}`),
					(project.labels?.length ?? 0) > 0 && h.view.style(s.pills).prop("testID", "project-labels").children(...projectLabelsOf(project, workspace.projectLabels).map((l) => h.view.key(l.value).children(Pill(h, l)))),
					h.view.style(s.actions).children(
						Button(h, { label: "Edit project", emphasis: "outline", size: "sm", onPress: ProjectsMessage.PressedEditProject(), testID: "edit-project" }),
						sections.length > 2 && PageOutline(h, { key: `outline:${project.id}`, props: { label: "Jump to a section", sections }, onEmit: { RequestedSection: ({ id }) => ProjectsMessage.PickedSection({ id }) } }),
					),
					project.summary !== "" && h.text.style(s.summary).children(project.summary),
					project.description !== undefined && Prose(h, { key: `description:${project.id}`, props: { text: project.description, size: "body" } }),
					(blockers.length > 0 || choices.length > 0) && h.view.style(s.blockers).children(
						h.text.style(s.meta).children(blockers.length === 0 ? "Blocked by nothing" : "Blocked by"),
						...blockers.map((b) => Pressable(h, { onPress: ProjectsMessage.PressedProject({ id: b.id }), props: { ...pressFeedback(s.pressed) } })
							.key(b.id).style(s.link).prop("role", "link").prop("testID", `blocker-${b.id}`)
							.children(h.text.style(s.linkText).children(b.name))),
						Menu(h, {
							key: "blockers",
							props: { label: blockers.length === 0 ? "Add" : "Change", size: "sm", entries: [...blockers, ...choices].map((p) => ({ _tag: "Checkbox" as const, value: p.id, label: p.name, checked: blockers.includes(p) })) },
							onEmit: only({ RequestedToggle: ({ value, checked }) => ProjectsMessage.ToggledBlocker({ project: value, on: checked }) }),
						}),
					),
					Progress(h, { label: "Done", value: progress.share * 100, valueText: doneOf(progress.done, progress.issues), tone: "success" }),
					update !== undefined && h.view.style(s.card).on("layout", laidOut("project-update")).children(
						h.view.style(s.top).children(
							h.view.style({ ...s.dot, backgroundColor: healthColor[update.health] }),
							h.text.style(s.name).children(healthLabel[update.health]),
							h.text.style(s.meta).children(`${personName(update.author)} · ${shortDate(update.at, now)}`),
						),
						h.text.style(s.summary).prop("numberOfLines", 6).children(update.body),
						UpdateTalk(h, { key: `talk:${update.id}`, props: { project: project.id, update, previous: project.updates.at(-2) ?? null, now } }),
					),
					UpdateComposer(h, { key: `compose:${project.id}`, props: { project: project.id, first: update === undefined } }),
					h.view.on("layout", laidOut("project-resources")).children(ProjectResources(h, { key: `resources:${project.id}`, props: { project: project.id, links: project.resources ?? [] } })),
					project.milestones.length > 0 && h.text.style(s.section).prop("role", "heading").on("layout", laidOut("project-milestones")).children("Milestones"),
					project.milestones.length > 0 && h.view.style(s.milestones).prop("role", "list").prop("accessibilityLabel", "Milestones").children(
						...project.milestones.map((m) => {
							const of = projectProgress(project.id, all, workspace.states, m.id)
							return h.view.key(m.id).style(s.top).prop("role", "listitem").children(
								h.text.style(s.milestoneName).prop("numberOfLines", 1).children(m.name),
								h.text.style(s.meta).children(`${shortDate(m.target, now)} · ${doneOf(of.done, of.issues)}`),
							)
						}),
					),
					progress.issues > 0 && h.view.on("layout", laidOut("project-progress")).children(Breakdown(h, { title: "Progress", breakdowns: projectBreakdowns(project.id, all, workspace), breakdown: model.breakdown, onBreakdown: (id) => ProjectsMessage.PickedBreakdown({ id }) })),
					h.text.style(s.section).prop("role", "heading").on("layout", laidOut("project-activity")).children("Activity"),
					Activity(h, { key: `activity:${project.id}`, props: { label: `History of ${project.name}`, entries: AsyncResult.getOrElse(h.queries.activity, () => []), now, presentation: "compact" } }),
				),
				...groups.map((group, i) => (i === 0 ? group.on("layout", laidOut("project-issues")) : group)),
			),
			model.editing && ProjectSheet(h, {
				key: `edit:${project.id}`,
				props: { project, projects: workspace.projects, me: "kwame", now },
				onEmit: { Saved: (e) => ProjectsMessage.SavedProject(e), Kept: (e) => ProjectsMessage.KeptProject(e), Trashed: (e) => ProjectsMessage.TrashedProject(e), Closed: () => ProjectsMessage.ClosedProjectSheet() },
			}),
		)
	},
})
