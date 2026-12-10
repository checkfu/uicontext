import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { Item } from "../../../../domain/Record.ts"
import { groupItems } from "../../../../domain/RecordQuery.ts"
import { addDays } from "../../../../dates/DateMath.ts"
import { Button } from "../../../../native/Button.ts"
import { DatePicker } from "../../../../native/DatePicker.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Meter } from "../../../../native/Meter.ts"
import { NumberInput } from "../../../../native/NumberInput.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { Menu } from "../../../../native/Menu.ts"
import { only } from "../../../../Emit.ts"
import { Progress } from "../../../../native/Progress.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { Reactions } from "../../../../native/Reactions.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { pushTo } from "../../../../layout/stack.ts"
import { issueFieldsFor } from "../../domain/Issue.ts"
import type { WorkflowState } from "../../../../domain/Workflow.ts"
import { capacityUse, changeCycle, type Cycle, type CycleChange, cycleDates, cycleName, cycleState, cycleTotals, cycleWhen, childInitiatives, Health, healthColor, healthCounts, healthLabel, type Initiative, type InitiativeChange, initiativeHealth, initiativeOf, initiativeProgress, initiativeStatusLabel, initiativeTree, latestUpdate, parentProblem, personName, type Project, projectLabelsOf, projectProgress, projectStatusName, shortDate, type Workspace, emptyWorkspace } from "../../domain/Workspace.ts"
import { Pill } from "../../../../native/Fields.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { DocumentList } from "./Documents.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { AiMenu } from "../AiMenu.ts"
import { ChangeCycle, ChangeInitiative, SetBlockers } from "../../writes.ts"
import { blockerChoices } from "../../roadmap.ts"
import { ProjectSheet } from "./ProjectSheet.ts"
import { IssueRow } from "./rows.ts"
import { formatCount } from "../../../../domain/Format.ts"

// Cycles, projects and initiatives on a phone. Each list is a column of cards with what to know at a glance (a
// cycle's dates, days left and how much is done; a project's status, health, lead and target), and a
// card opens its page over the list: the summary up top, then its issues by status.

const plansFields = {
	PressedRetry: {},
	PressedCycle: { id: Schema.String },
	PressedProject: { id: Schema.String },
	PressedInitiative: { id: Schema.String },
	PressedIssue: { id: Schema.String },
} as const
const PlansMessage = UiSchema.TaggedEnum(plansFields)

const ProjectsMessage = UiSchema.TaggedEnum({
	...plansFields,
	PressedNewProject: {},
	PressedEditProject: {},
	ClosedProjectSheet: {},
	SavedProject: { id: Schema.String, name: Schema.String, created: Schema.Boolean },
	TrashedProject: { id: Schema.String, name: Schema.String },
	/** a project checked or unchecked under Blocked by */
	ToggledBlocker: { project: Schema.String, on: Schema.Boolean },
	FailedBlockers: { reason: Schema.String },
})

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
	dot: { width: 10, height: 10, borderRadius: 5 },
	name: { ...t.type.cardTitle, color: t.color.fg, flex: 1, minWidth: 0 },
	meta: { ...t.type.meta, color: t.color.muted },
	summary: { ...t.type.body, color: t.color.fg },
	head: { gap: t.space.sm, padding: t.space.xl, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	title: { ...t.type.pageTitle, color: t.color.fg },
	group: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	issues: { paddingBottom: t.space.xxl },
	link: { alignSelf: "flex-start", paddingVertical: t.space.xs, borderRadius: t.corner.control },
	linkText: { ...t.type.meta, color: t.color.accent, fontWeight: t.weight.semibold },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm, paddingTop: t.space.xs },
	problem: { ...t.type.body, color: t.color.danger },
	form: { gap: t.space.lg },
	blockers: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: t.space.md, rowGap: t.space.xs },
	pills: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
} as const))

type S = ReturnType<typeof styles>

/** "4 of 9 done" */
const doneOf = (done: number, all: number) => `${done} of ${all} done`

/** "4 of 9 points done", as the web counts a cycle. */
const pointsDone = (done: number, all: number) => `${done} of ${formatCount(all, "point")} done`

/** The issues as rows under their status headings. */
const issuesByStatus = <M>(h: Native.H<M>, s: S, issues: ReadonlyArray<Item>, all: ReadonlyArray<Item>, workspace: Workspace, open: (id: string) => M) => {
	const fields = issueFieldsFor(workspace, all)
	const status = fields.find((f) => f.key === "status")
	if (issues.length === 0) return [h.view.key("empty").children(EmptyState(h, { title: "No issues yet", hint: "Issues planned into it show here.", variant: "compact" }))]
	const groups = status === undefined ? [{ value: "all", label: "Issues", items: issues }] : groupItems(issues, status, {})
	return groups.map((g) =>
		h.view.key(g.value).children(
			h.text.style(s.group).prop("role", "heading").children(`${g.label} · ${g.items.length}`),
			...g.items.map((issue) => h.view.key(issue.id).children(IssueRow(h, { issue, fields, onPress: open(issue.id) }))),
		),
	)
}

// --- cycles ---------------------------------------------------------------------------------------

const cycleCard = <M>(h: Native.H<M>, s: S, cycle: Cycle, issues: ReadonlyArray<Item>, states: ReadonlyArray<WorkflowState>, now: string, onPress: M) => {
	const totals = cycleTotals(cycle, issues, states)
	const capacity = capacityUse(cycle.capacity, totals.scope)
	return Pressable(h, { onPress, props: { ...pressFeedback(s.pressed) } })
		.key(cycle.id)
		.style(s.card)
		.prop("role", "button")
		.prop("accessibilityLabel", `${cycleName(cycle)}, ${cycleDates(cycle)}. ${cycleWhen(cycle, now)}. ${pointsDone(totals.completed, totals.scope)}. Capacity ${capacity.text}`)
		.prop("testID", `cycle-${cycle.id}`)
		.children(
			h.view.style(s.top).children(
				h.text.style(s.name).children(cycleName(cycle)),
				h.text.style(s.meta).children(cycleWhen(cycle, now)),
			),
			h.text.style(s.meta).children(cycleDates(cycle)),
			Progress(h, { label: "Done", value: totals.scope === 0 ? 0 : (totals.completed / totals.scope) * 100, valueText: `${totals.completed} of ${totals.scope} points`, size: "sm", tone: "success" }),
			Meter(h, { key: "capacity", label: "Capacity", value: totals.scope, max: Math.max(cycle.capacity, 1), valueText: capacity.text, warn: 0.9, critical: 1, thin: true }),
		)
}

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
		PressedInitiative: ($, { id }) => $.run(push(IssueTrackerRoute.Initiative({ params: { id } }))),
		PressedIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const { now, page } = h.props
		if (!AsyncResult.isSuccess(h.queries.workspace)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.workspace, { label: "Loading plans", fill: true, retry: PlansMessage.PressedRetry(), ready: () => null }))
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const { cycles, states } = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		if (cycles.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "No cycles yet", hint: "Cycles plan the team's next weeks." }))
		const order = ["current", "upcoming", "completed"] as const
		const heading = { current: "Current", upcoming: "Upcoming", completed: "Completed" } as const
		return h.scroll.style(s.list).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.key("cycles").style(s.content).children(
				order.flatMap((state) => {
					const these = cycles.filter((c) => cycleState(c, now) === state).sort((a, b) => (state === "completed" ? b.number - a.number : a.number - b.number))
					return these.length === 0 ? [] : [
						h.text.key(`h-${state}`).style(s.section).prop("role", "heading").children(heading[state]),
						...these.map((c) => cycleCard(h, s, c, issues, states, now, PlansMessage.PressedCycle({ id: c.id }))),
					]
				}),
			),
		)
	},
})

/** A cycle's page: what the edit sheet and Start now and End today send, beside the shared presses. */
const CycleMessage = UiSchema.TaggedEnum({
	...plansFields,
	PressedEdit: {},
	ClosedEdit: {},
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
	model: Schema.Struct({ editing: Schema.NullOr(CycleDraft), changing: Schema.Boolean }),
	message: CycleMessage,
	reads: { theme: themeSource },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ editing: null, changing: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		PressedCycle: ($, { id }) => $.run(push(IssueTrackerRoute.Cycle({ params: { id } }))),
		PressedProject: ($, { id }) => $.run(push(IssueTrackerRoute.Project({ params: { id } }))),
		PressedInitiative: ($, { id }) => $.run(push(IssueTrackerRoute.Initiative({ params: { id } }))),
		PressedIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
		PressedEdit: ($) => {
			const cycle = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).cycles.find((c) => c.id === $.props.id)
			return cycle === undefined ? $.model : $.evolve({ editing: { name: cycle.name ?? "", start: cycle.start, end: cycle.end, capacity: cycle.capacity, problem: null, saving: false } })
		},
		ClosedEdit: ($) => $.evolve({ editing: null }),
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
		const totals = cycleTotals(cycle, all, workspace.states)
		const mine = all.filter((i) => i.values["cycle"] === cycle.id)
		const state = cycleState(cycle, now)
		const capacity = capacityUse(cycle.capacity, totals.scope)
		const d = model.editing
		const today = now.slice(0, 10)
		return h.view.style(s.screen).children(
			h.scroll.style(s.list).contentContainerStyle(s.issues).pipe(pageScroll(h, h.props.page)).children(
				h.view.style(s.head).children(
					h.text.style(s.title).prop("role", "heading").children(cycleName(cycle)),
					h.text.style(s.meta).children(`${cycleDates(cycle)} · ${cycleWhen(cycle, now)}`),
					Progress(h, { label: "Points done", value: totals.scope === 0 ? 0 : (totals.completed / totals.scope) * 100, valueText: `${totals.completed} of ${totals.scope} points`, tone: "success" }),
					Meter(h, { key: "capacity", label: "Capacity", value: totals.scope, max: Math.max(cycle.capacity, 1), valueText: capacity.text, warn: 0.9, critical: 1, advice: "Move issues out, or raise the capacity." }),
					h.text.style(s.meta).children(`${totals.started} points in progress`),
					h.view.style(s.actions).children(
						Button(h, { label: "Edit cycle", emphasis: "outline", size: "sm", onPress: CycleMessage.PressedEdit(), testID: "edit-cycle" }),
						state === "upcoming" && Button(h, { label: "Start now", emphasis: "outline", size: "sm", busy: model.changing, onPress: CycleMessage.PressedStartNow(), testID: "start-cycle" }),
						state === "current" && cycle.end > today && Button(h, { label: "End today", emphasis: "outline", size: "sm", busy: model.changing, onPress: CycleMessage.PressedEndToday(), testID: "end-cycle" }),
					),
					AiMenu(h, { key: `ai:${cycle.id}`, props: { entity: "cycle", ref: cycle.id, label: cycleName(cycle) } }),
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
						onEmit: { RequestedChange: ({ value }) => CycleMessage.PickedStart({ value }) },
					}),
					DatePicker(h, {
						key: "end",
						props: { label: "End", value: d.end, today, clearable: false, min: d.start, ...(state === "completed" ? { description: "It's over.", disabled: true } : {}) },
						onEmit: { RequestedChange: ({ value }) => CycleMessage.PickedEnd({ value }) },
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

const projectCard = <M>(h: Native.H<M>, s: S, project: Project, issues: ReadonlyArray<Item>, workspace: Pick<Workspace, "states" | "projectStatuses" | "projectLabels">, now: string, onPress: M) => {
	const progress = projectProgress(project.id, issues, workspace.states)
	const status = projectStatusName(project, workspace.projectStatuses)
	const labels = projectLabelsOf(project, workspace.projectLabels)
	const health = latestUpdate(project)?.health
	return Pressable(h, { onPress, props: { ...pressFeedback(s.pressed) } })
		.key(project.id)
		.style(s.card)
		.prop("role", "button")
		.prop("accessibilityLabel", [project.name, status, ...labels.map((l) => l.label), health === undefined ? undefined : healthLabel[health], `Target ${shortDate(project.target, now)}`, doneOf(progress.done, progress.issues)].filter((x) => x !== undefined).join(". "))
		.prop("testID", `project-${project.id}`)
		.children(
			h.view.style(s.top).children(
				h.view.style({ ...s.dot, backgroundColor: project.color }),
				h.text.style(s.name).prop("numberOfLines", 1).children(project.name),
				health !== undefined && h.text.style({ ...s.meta, color: healthColor[health] }).children(healthLabel[health]),
			),
			h.text.style(s.meta).children(`${status} · ${personName(project.lead)} · Target ${shortDate(project.target, now)}`),
			labels.length > 0 && h.view.style(s.pills).children(...labels.map((l) => h.view.key(l.value).children(Pill(h, l)))),
			Progress(h, { label: "Done", hideLabel: true, value: progress.share * 100, size: "sm", tone: "success" }),
		)
}

export const ProjectsScreen = Native.component({
	name: "TrackerProjects",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ editing: Schema.Boolean }),
	message: ProjectsMessage,
	reads: { theme: themeSource, toast: { provider: ToastProvider, optional: true } },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ editing: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		PressedCycle: ($, { id }) => $.run(push(IssueTrackerRoute.Cycle({ params: { id } }))),
		PressedProject: ($, { id }) => $.run(push(IssueTrackerRoute.Project({ params: { id } }))),
		PressedInitiative: ($, { id }) => $.run(push(IssueTrackerRoute.Initiative({ params: { id } }))),
		PressedIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
		PressedNewProject: ($) => $.evolve({ editing: true }),
		PressedEditProject: ($) => $.model,
		ClosedProjectSheet: ($) => $.evolve({ editing: false }),
		SavedProject: ($, { id, name }) => $.evolve({ editing: false })
			.send(ToastProvider, showToast({ id: `project:${id}`, title: `Created ${name}`, variant: "success" }))
			.run(push(IssueTrackerRoute.Project({ params: { id } }))),
		TrashedProject: ($) => $.evolve({ editing: false }),
		// blockers are set on a project's own screen
		ToggledBlocker: ($) => $.model,
		FailedBlockers: ($) => $.model,
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { now, page } = h.props
		if (!AsyncResult.isSuccess(h.queries.workspace)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.workspace, { label: "Loading plans", fill: true, retry: ProjectsMessage.PressedRetry(), ready: () => null }))
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const { projects } = workspace
		const order = ["started", "planned", "paused", "completed"] as const
		return h.view.style(s.screen).children(
			projects.length === 0
				? h.view.key("empty").style(s.list).children(LargeTitle(h, page), EmptyState(h, { title: "No projects yet", hint: "Projects gather issues toward an outcome and a date.", actions: Button(h, { label: "New project", size: "sm", onPress: ProjectsMessage.PressedNewProject() }) }))
				: h.scroll.style(s.list).pipe(pageScroll(h, page)).children(
					LargeTitle(h, page),
					h.view.key("projects").style(s.content).children(
						h.view.key("actions").style(s.actions).children(Button(h, { label: "New project", emphasis: "outline", size: "sm", onPress: ProjectsMessage.PressedNewProject(), testID: "new-project" })),
						// a section per named status, the kinds in working order: In review follows In progress
						...order.flatMap((kind) => workspace.projectStatuses.filter((st) => st.category === kind)).flatMap((status) => {
							const these = projects.filter((p) => (p.statusId ?? p.status) === status.id)
							return these.length === 0 ? [] : [
								h.text.key(`h-${status.id}`).style(s.section).prop("role", "heading").children(status.name),
								...these.map((p) => projectCard(h, s, p, issues, workspace, now, ProjectsMessage.PressedProject({ id: p.id }))),
							]
						}),
					),
				),
			model.editing && ProjectSheet(h, {
				key: "new-project",
				props: { project: null, projects, me: "kwame", now },
				onEmit: { Saved: (e) => ProjectsMessage.SavedProject(e), Trashed: (e) => ProjectsMessage.TrashedProject(e), Closed: () => ProjectsMessage.ClosedProjectSheet() },
			}),
		)
	},
})

export const ProjectScreen = Native.component({
	name: "TrackerProject",
	props: Schema.Struct({ id: Schema.String, now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ editing: Schema.Boolean }),
	message: ProjectsMessage,
	reads: { theme: themeSource, toast: { provider: ToastProvider, optional: true } },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ editing: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		PressedCycle: ($, { id }) => $.run(push(IssueTrackerRoute.Cycle({ params: { id } }))),
		PressedProject: ($, { id }) => $.run(push(IssueTrackerRoute.Project({ params: { id } }))),
		PressedInitiative: ($, { id }) => $.run(push(IssueTrackerRoute.Initiative({ params: { id } }))),
		PressedIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
		PressedNewProject: ($) => $.model,
		PressedEditProject: ($) => $.evolve({ editing: true }),
		ClosedProjectSheet: ($) => $.evolve({ editing: false }),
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
		const initiative = initiativeOf(project.id, workspace.initiatives)
		const mine = all.filter((i) => i.values["project"] === project.id)
		const blockers = (project.blockedBy ?? []).flatMap((b) => workspace.projects.filter((p) => p.id === b))
		const choices = blockerChoices(workspace.projects, project.id)
		return h.view.style(s.screen).children(
			h.scroll.style(s.list).contentContainerStyle(s.issues).pipe(pageScroll(h, h.props.page)).children(
				h.view.style(s.head).children(
					h.text.style(s.title).prop("role", "heading").children(project.name),
					h.text.style(s.meta).children(`${projectStatusName(project, workspace.projectStatuses)} · Led by ${personName(project.lead)} · Target ${shortDate(project.target, now)}`),
					(project.labels?.length ?? 0) > 0 && h.view.style(s.pills).prop("testID", "project-labels").children(...projectLabelsOf(project, workspace.projectLabels).map((l) => h.view.key(l.value).children(Pill(h, l)))),
					h.view.style(s.actions).children(Button(h, { label: "Edit project", emphasis: "outline", size: "sm", onPress: ProjectsMessage.PressedEditProject(), testID: "edit-project" })),
					project.summary !== "" && h.text.style(s.summary).children(project.summary),
					initiative !== undefined && Pressable(h, { onPress: ProjectsMessage.PressedInitiative({ id: initiative.id }), props: { ...pressFeedback(s.pressed) } })
						.style(s.link).prop("role", "link").prop("accessibilityLabel", `Part of ${initiative.name}`).prop("testID", `initiative-link-${initiative.id}`)
						.children(h.text.style(s.linkText).children(`Part of ${initiative.name}`)),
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
					update !== undefined && h.view.style(s.card).children(
						h.view.style(s.top).children(
							h.view.style({ ...s.dot, backgroundColor: healthColor[update.health] }),
							h.text.style(s.name).children(healthLabel[update.health]),
							h.text.style(s.meta).children(`${personName(update.author)} · ${shortDate(update.at, now)}`),
						),
						h.text.style(s.summary).prop("numberOfLines", 6).children(update.body),
					),
				),
				h.view.style(s.content).children(
					AiMenu(h, { key: `ai:${project.id}`, props: { entity: "project", ref: project.id, label: project.name } }),
					DocumentList(h, { key: `docs:${project.id}`, props: { home: { _tag: "Project", project: project.id }, now } }),
				),
				...issuesByStatus(h, s, mine, all, workspace, (issue) => ProjectsMessage.PressedIssue({ id: issue })),
			),
			model.editing && ProjectSheet(h, {
				key: `edit:${project.id}`,
				props: { project, projects: workspace.projects, me: "kwame", now },
				onEmit: { Saved: (e) => ProjectsMessage.SavedProject(e), Trashed: (e) => ProjectsMessage.TrashedProject(e), Closed: () => ProjectsMessage.ClosedProjectSheet() },
			}),
		)
	},
})

// --- initiatives ----------------------------------------------------------------------------------

const initiativeCard = <M>(h: Native.H<M>, s: S, initiative: Initiative, workspace: Workspace, issues: ReadonlyArray<Item>, now: string, onPress: M, nested = false) => {
	const rollUp = initiativeHealth(initiative, workspace.projects, workspace.initiatives)
	const progress = initiativeProgress(initiative, issues, workspace.states, workspace.initiatives)
	return Pressable(h, { onPress, props: { ...pressFeedback(s.pressed) } })
		.key(initiative.id)
		.style(s.card)
		.prop("role", "button")
		.prop("accessibilityLabel", [initiative.name, initiativeStatusLabel[initiative.status], rollUp.health === undefined ? undefined : healthLabel[rollUp.health], healthCounts(rollUp), `Target ${shortDate(initiative.target, now)}`].filter((x) => x !== undefined).join(". "))
		.prop("testID", `initiative-${initiative.id}`)
		.children(
			h.view.style(s.top).children(
				h.text.style(s.name).prop("numberOfLines", 1).children(initiative.name),
				rollUp.health !== undefined && h.text.style({ ...s.meta, color: healthColor[rollUp.health] }).children(healthLabel[rollUp.health]),
			),
			h.text.style(s.meta).children(`${initiativeStatusLabel[initiative.status]} · ${personName(initiative.owner)} · Target ${shortDate(initiative.target, now)}`),
			!nested && initiative.parent != null && h.text.style(s.meta).children(`Part of ${workspace.initiatives.find((i) => i.id === initiative.parent)?.name ?? "another initiative"}`),
			h.text.style(s.meta).children(healthCounts(rollUp)),
			Progress(h, { label: "Done", hideLabel: true, value: progress.share * 100, size: "sm", tone: "success" }),
		)
}

export const InitiativesScreen = Native.component({
	name: "TrackerInitiatives",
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
		PressedInitiative: ($, { id }) => $.run(push(IssueTrackerRoute.Initiative({ params: { id } }))),
		PressedIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const { now, page } = h.props
		if (!AsyncResult.isSuccess(h.queries.workspace)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.workspace, { label: "Loading plans", fill: true, retry: PlansMessage.PressedRetry(), ready: () => null }))
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		if (workspace.initiatives.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "No initiatives yet", hint: "An initiative gathers projects toward one goal." }))
		return h.scroll.style(s.list).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.key("initiatives").style(s.content).children(
				initiativeTree(workspace.initiatives).map(({ initiative: i }) => initiativeCard(h, s, i, workspace, issues, now, PlansMessage.PressedInitiative({ id: i.id }))),
			),
		)
	},
})

const InitiativeMessage = UiSchema.TaggedEnum({
	...plansFields,
	PressedPost: {},
	PickedHealth: { health: Schema.String },
	ChangedBody: { body: Schema.String },
	PressedSend: {},
	PressedParent: {},
	PickedParent: { parent: Schema.String },
	ClosedSheet: {},
	ToggledReaction: { update: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	ToggledPicker: { update: Schema.NullOr(Schema.String) },
	Changed: { posted: Schema.Boolean },
	Refused: { reason: Schema.String },
})

const healthOptions = Health.literals.map((value) => ({ value, label: healthLabel[value] }))

export const InitiativeScreen = Native.component({
	name: "TrackerInitiative",
	props: Schema.Struct({ id: Schema.String, now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		/** the sheet open over the page */
		sheet: Schema.NullOr(Schema.Literals(["post", "parent"])),
		health: Health,
		body: Schema.String,
		error: Schema.NullOr(Schema.String),
		picker: Schema.NullOr(Schema.String),
	}),
	message: InitiativeMessage,
	reads: { theme: themeSource, toast: { provider: ToastProvider, optional: true } },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ sheet: null, health: "onTrack" as const, body: "", error: null, picker: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		PressedCycle: ($, { id }) => $.run(push(IssueTrackerRoute.Cycle({ params: { id } }))),
		PressedProject: ($, { id }) => $.run(push(IssueTrackerRoute.Project({ params: { id } }))),
		PressedInitiative: ($, { id }) => $.run(push(IssueTrackerRoute.Initiative({ params: { id } }))),
		PressedIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
		PressedPost: ($) => $.evolve({ sheet: "post", error: null }),
		PickedHealth: ($, { health }) => $.evolve({ health: Health.literals.find((x) => x === health) ?? $.model.health }),
		ChangedBody: ($, { body }) => $.evolve({ body, error: null }),
		PressedSend: ($) => {
			const body = $.model.body.trim()
			if (body === "") return $.evolve({ error: "Say how the initiative is going before you post." })
			return $.run(changeOf($.props.id, { _tag: "Post", health: $.model.health, body }))
		},
		PressedParent: ($) => $.evolve({ sheet: "parent", error: null }),
		PickedParent: ($, { parent }) => $.evolve({ sheet: null }).run(changeOf($.props.id, { _tag: "Parent", parent: parent === "" ? null : parent })),
		ClosedSheet: ($) => $.evolve({ sheet: null }),
		ToggledReaction: ($, { update, emoji, on }) => $.evolve({ picker: null }).run(changeOf($.props.id, { _tag: "React", update, emoji, on })),
		ToggledPicker: ($, { update }) => $.evolve({ picker: update }),
		Changed: ($, { posted }) => (posted
			? $.evolve({ sheet: null, body: "" }).send(ToastProvider, showToast({ id: `initiative-update:${$.props.id}`, title: "Update posted", variant: "success", timeout: 2500 }))
			: $.model),
		Refused: ($, { reason }) => ($.model.sheet === "post" ? $.evolve({ error: reason })
			: $.send(ToastProvider, showToast({ id: `initiative:${$.props.id}`, title: reason, variant: "danger" }))),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { now, id } = h.props
		const loaded = AsyncResult.all([h.queries.workspace, h.queries.issues])
		if (!AsyncResult.isSuccess(loaded)) return h.view.style(s.screen).children(QueryView(h, loaded, { label: "Loading plans", fill: true, retry: InitiativeMessage.PressedRetry(), ready: () => null }))
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const initiative = workspace.initiatives.find((i) => i.id === id)
		if (initiative === undefined) return EmptyState(h, { title: "This initiative isn't here", hint: "It may have been removed." })
		const all = AsyncResult.getOrElse(h.queries.issues, () => [])
		const rollUp = initiativeHealth(initiative, workspace.projects, workspace.initiatives)
		const progress = initiativeProgress(initiative, all, workspace.states, workspace.initiatives)
		const parent = workspace.initiatives.find((i) => i.id === initiative.parent)
		const children = childInitiatives(initiative.id, workspace.initiatives)
		const updates = (initiative.updates ?? []).slice().reverse()
		const parents = workspace.initiatives.filter((i) => parentProblem(workspace.initiatives, initiative.id, i.id) === undefined)
		return h.view.style(s.screen).children(
			h.scroll.style(s.list).contentContainerStyle(s.issues).pipe(pageScroll(h, h.props.page)).children(
				h.view.style(s.head).children(
					h.text.style(s.title).prop("role", "heading").children(initiative.name),
					h.text.style(s.meta).children(`${initiativeStatusLabel[initiative.status]} · Owned by ${personName(initiative.owner)} · Target ${shortDate(initiative.target, now)}`),
					h.text.style(s.summary).children(initiative.summary),
					Pressable(h, { onPress: parent === undefined ? InitiativeMessage.PressedParent() : InitiativeMessage.PressedInitiative({ id: parent.id }), props: { ...pressFeedback(s.pressed) } })
						.style(s.link).prop("role", parent === undefined ? "button" : "link").prop("testID", "initiative-parent")
						.children(h.text.style(s.linkText).children(parent === undefined ? "Add to a parent initiative" : `Part of ${parent.name}`)),
					h.view.style(s.top).children(
						rollUp.health !== undefined && h.view.style({ ...s.dot, backgroundColor: healthColor[rollUp.health] }),
						h.text.style(s.meta).children(rollUp.health === undefined ? healthCounts(rollUp) : `${healthLabel[rollUp.health]}: ${healthCounts(rollUp)}`),
					),
					Progress(h, { label: "Done", value: progress.share * 100, valueText: doneOf(progress.done, progress.issues), tone: "success" }),
					h.view.style(s.actions).children(
						Button(h, { label: "Post update", size: "sm", onPress: InitiativeMessage.PressedPost(), testID: "post-update" }),
						parent !== undefined && Button(h, { label: "Change parent", emphasis: "outline", size: "sm", onPress: InitiativeMessage.PressedParent(), testID: "change-parent" }),
					),
				),
				h.view.style(s.content).children(
					AiMenu(h, { key: `ai:${initiative.id}`, props: { entity: "initiative", ref: initiative.id, label: initiative.name } }),
					children.length > 0 && h.text.style(s.section).prop("role", "heading").children(`Sub-initiatives · ${children.length}`),
					...children.map((child) => initiativeCard(h, s, child, workspace, all, now, InitiativeMessage.PressedInitiative({ id: child.id }), true)),
					h.text.style(s.section).prop("role", "heading").children(`Updates · ${updates.length}`),
					updates.length === 0 && h.text.style(s.meta).children("No updates yet. Say how it's going: health, progress, what's in the way."),
					...updates.map((u) => h.view.key(u.id).style(s.card).prop("testID", `update-${u.id}`).children(
						h.view.style(s.top).children(
							h.view.style({ ...s.dot, backgroundColor: healthColor[u.health] }),
							h.text.style(s.name).children(healthLabel[u.health]),
							h.text.style(s.meta).children(`${personName(u.author)} · ${shortDate(u.at, now)}`),
						),
						h.text.style(s.summary).children(u.body),
						Reactions(h, {
							reactions: u.reactions ?? [],
							onToggle: (emoji, on) => InitiativeMessage.ToggledReaction({ update: u.id, emoji, on }),
							picker: { id: `react-${u.id}`, open: model.picker === u.id, onOpenChange: (open) => InitiativeMessage.ToggledPicker({ update: open ? u.id : null }) },
						}),
					)),
					h.text.style(s.section).prop("role", "heading").children(`Projects · ${rollUp.projects.length}`),
					rollUp.projects.length === 0
						? h.text.style(s.meta).children("No projects yet. Projects that work toward this goal show here.")
						: rollUp.projects.map((p) => projectCard(h, s, p, all, workspace, now, InitiativeMessage.PressedProject({ id: p.id }))),
				),
			),
			Sheet(h, {
				key: "post",
				open: model.sheet === "post",
				title: "Post an update",
				description: `Everyone following ${initiative.name} sees it in their inbox.`,
				onOpenChange: (open) => (open ? undefined : InitiativeMessage.ClosedSheet()),
				children: h.view.style(s.form).children(
					SegmentedControl(h, { key: "health", value: model.health, label: "Health", fullWidth: true, options: healthOptions, onChange: (health) => InitiativeMessage.PickedHealth({ health }), testID: "update-health" }),
					TextField(h, {
						key: "body", label: "What's happening", multiline: true, value: model.body, placeholder: "What changed since the last update? What's at risk?",
						...(model.error === null ? {} : { error: model.error }),
						onChange: (body) => InitiativeMessage.ChangedBody({ body }), testID: "update-body",
					}),
					Button(h, { label: "Post update", tone: "primary", onPress: InitiativeMessage.PressedSend(), testID: "send-update" }),
				),
			}),
			Sheet(h, {
				key: "parent",
				open: model.sheet === "parent",
				title: "Part of",
				description: "A parent initiative rolls up this one's projects and health.",
				onOpenChange: (open) => (open ? undefined : InitiativeMessage.ClosedSheet()),
				children: RadioGroup(h, {
					label: "Parent initiative",
					value: initiative.parent ?? "",
					options: [{ value: "", label: "No parent" }, ...parents.map((p) => ({ value: p.id, label: p.name }))],
					onChange: (parent) => InitiativeMessage.PickedParent({ parent }),
					testID: "parent-options",
				}),
			}),
		)
	},
})

/** A change to the initiative, answered once it settles. */
const changeOf = (id: string, change: InitiativeChange) =>
	ChangeInitiative.make({ id, change }).pipe(Command.match({
		onSuccess: () => InitiativeMessage.Changed({ posted: change._tag === "Post" }),
		onFailure: ({ reason }) => InitiativeMessage.Refused({ reason }),
	}))
