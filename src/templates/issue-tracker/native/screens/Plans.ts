import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { Item } from "../../../../domain/Record.ts"
import { groupItems } from "../../../../domain/RecordQuery.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Progress } from "../../../../native/Progress.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { pushTo } from "../../../../layout/stack.ts"
import { issueFieldsFor } from "../../domain/Issue.ts"
import { type Cycle, cycleDates, cycleName, cycleState, cycleTotals, cycleWhen, healthColor, healthLabel, latestUpdate, personName, type Project, projectProgress, projectStatusLabel, shortDate, type Workspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueRow } from "./rows.ts"

// Cycles and projects on a phone. Each list is a column of cards with what to know at a glance (a
// cycle's dates, days left and how much is done; a project's status, health, lead and target), and a
// card opens its page over the list: the summary up top, then its issues by status.

const PlansMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedCycle: { id: Schema.String },
	PressedProject: { id: Schema.String },
	PressedIssue: { id: Schema.String },
})

const emptyWorkspace: Workspace = { cycles: [], projects: [] }
const push = pushTo(IssueTrackerRoute)

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
	content: { gap: t.space.md, padding: t.space.lg, paddingBottom: t.space.xxl },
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
} as const))

type S = ReturnType<typeof styles>

/** "4 of 9 done" */
const doneOf = (done: number, all: number) => `${done} of ${all} done`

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

const cycleCard = <M>(h: Native.H<M>, s: S, cycle: Cycle, issues: ReadonlyArray<Item>, now: string, onPress: M) => {
	const totals = cycleTotals(cycle, issues)
	const done = totals.issues - totals.unfinished.length
	return Pressable(h, { onPress, props: { pressedStyle: s.pressed } })
		.key(cycle.id)
		.style(s.card)
		.prop("role", "button")
		.prop("accessibilityLabel", `${cycleName(cycle)}, ${cycleDates(cycle)}. ${cycleWhen(cycle, now)}. ${doneOf(done, totals.issues)}`)
		.prop("testID", `cycle-${cycle.id}`)
		.children(
			h.view.style(s.top).children(
				h.text.style(s.name).children(cycleName(cycle)),
				h.text.style(s.meta).children(cycleWhen(cycle, now)),
			),
			h.text.style(s.meta).children(`${cycleDates(cycle)} · ${doneOf(done, totals.issues)}`),
			Progress(h, { label: "Done", hideLabel: true, value: totals.scope === 0 ? 0 : (totals.completed / totals.scope) * 100, size: "sm", tone: "success" }),
		)
}

export const CyclesScreen = Native.component({
	name: "TrackerCycles",
	props: Schema.Struct({ now: Schema.String }),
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
		const { now } = h.props
		if (!AsyncResult.isSuccess(h.queries.workspace)) return h.view.style(s.screen).children(QueryView(h, h.queries.workspace, { label: "Loading plans", fill: true, retry: PlansMessage.PressedRetry(), ready: () => null }))
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const cycles = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace).cycles
		if (cycles.length === 0) return EmptyState(h, { title: "No cycles yet", hint: "Cycles plan the team's next weeks." })
		const order = ["current", "upcoming", "completed"] as const
		const heading = { current: "Current", upcoming: "Upcoming", completed: "Completed" } as const
		return h.scroll.style(s.list).contentContainerStyle(s.content).children(
			order.flatMap((state) => {
				const these = cycles.filter((c) => cycleState(c, now) === state).sort((a, b) => (state === "completed" ? b.number - a.number : a.number - b.number))
				return these.length === 0 ? [] : [
					h.text.key(`h-${state}`).style(s.section).prop("role", "heading").children(heading[state]),
					...these.map((c) => cycleCard(h, s, c, issues, now, PlansMessage.PressedCycle({ id: c.id }))),
				]
			}),
		)
	},
})

export const CycleScreen = Native.component({
	name: "TrackerCycle",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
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
		const { now, id } = h.props
		const loaded = AsyncResult.all([h.queries.workspace, h.queries.issues])
		if (!AsyncResult.isSuccess(loaded)) return h.view.style(s.screen).children(QueryView(h, loaded, { label: "Loading plans", fill: true, retry: PlansMessage.PressedRetry(), ready: () => null }))
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const cycle = workspace.cycles.find((c) => c.id === id)
		if (cycle === undefined) return EmptyState(h, { title: "This cycle isn't here", hint: "It may have been removed." })
		const all = AsyncResult.getOrElse(h.queries.issues, () => [])
		const totals = cycleTotals(cycle, all)
		const mine = all.filter((i) => i.values["cycle"] === cycle.id)
		const share = cycle.capacity === 0 ? 0 : totals.scope / cycle.capacity
		return h.scroll.style(s.list).contentContainerStyle(s.issues).children(
			h.view.style(s.head).children(
				h.text.style(s.title).prop("role", "heading").children(cycleName(cycle)),
				h.text.style(s.meta).children(`${cycleDates(cycle)} · ${cycleWhen(cycle, now)}`),
				Progress(h, { label: "Points done", value: totals.scope === 0 ? 0 : (totals.completed / totals.scope) * 100, valueText: `${totals.completed} of ${totals.scope} points`, tone: "success" }),
				h.text.style(s.meta).children(`${totals.started} points in progress · ${Math.round(share * 100)}% of capacity${share > 1 ? ", over" : ""}`),
			),
			...issuesByStatus(h, s, mine, all, workspace, (issue) => PlansMessage.PressedIssue({ id: issue })),
		)
	},
})

// --- projects -------------------------------------------------------------------------------------

const projectCard = <M>(h: Native.H<M>, s: S, project: Project, issues: ReadonlyArray<Item>, now: string, onPress: M) => {
	const progress = projectProgress(project.id, issues)
	const health = latestUpdate(project)?.health
	return Pressable(h, { onPress, props: { pressedStyle: s.pressed } })
		.key(project.id)
		.style(s.card)
		.prop("role", "button")
		.prop("accessibilityLabel", [project.name, projectStatusLabel[project.status], health === undefined ? undefined : healthLabel[health], `Target ${shortDate(project.target, now)}`, doneOf(progress.done, progress.issues)].filter((x) => x !== undefined).join(". "))
		.prop("testID", `project-${project.id}`)
		.children(
			h.view.style(s.top).children(
				h.view.style({ ...s.dot, backgroundColor: project.color }),
				h.text.style(s.name).prop("numberOfLines", 1).children(project.name),
				health !== undefined && h.text.style({ ...s.meta, color: healthColor[health] }).children(healthLabel[health]),
			),
			h.text.style(s.meta).children(`${projectStatusLabel[project.status]} · ${personName(project.lead)} · Target ${shortDate(project.target, now)}`),
			Progress(h, { label: "Done", hideLabel: true, value: progress.share * 100, size: "sm", tone: "success" }),
		)
}

export const ProjectsScreen = Native.component({
	name: "TrackerProjects",
	props: Schema.Struct({ now: Schema.String }),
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
		const { now } = h.props
		if (!AsyncResult.isSuccess(h.queries.workspace)) return h.view.style(s.screen).children(QueryView(h, h.queries.workspace, { label: "Loading plans", fill: true, retry: PlansMessage.PressedRetry(), ready: () => null }))
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const projects = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace).projects
		if (projects.length === 0) return EmptyState(h, { title: "No projects yet", hint: "Projects gather issues toward an outcome and a date." })
		const order = ["started", "planned", "paused", "completed"] as const
		return h.scroll.style(s.list).contentContainerStyle(s.content).children(
			order.flatMap((status) => {
				const these = projects.filter((p) => p.status === status)
				return these.length === 0 ? [] : [
					h.text.key(`h-${status}`).style(s.section).prop("role", "heading").children(projectStatusLabel[status]),
					...these.map((p) => projectCard(h, s, p, issues, now, PlansMessage.PressedProject({ id: p.id }))),
				]
			}),
		)
	},
})

export const ProjectScreen = Native.component({
	name: "TrackerProject",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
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
		const { now, id } = h.props
		const loaded = AsyncResult.all([h.queries.workspace, h.queries.issues])
		if (!AsyncResult.isSuccess(loaded)) return h.view.style(s.screen).children(QueryView(h, loaded, { label: "Loading plans", fill: true, retry: PlansMessage.PressedRetry(), ready: () => null }))
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const project = workspace.projects.find((p) => p.id === id)
		if (project === undefined) return EmptyState(h, { title: "This project isn't here", hint: "It may have been removed." })
		const all = AsyncResult.getOrElse(h.queries.issues, () => [])
		const progress = projectProgress(project.id, all)
		const update = latestUpdate(project)
		const mine = all.filter((i) => i.values["project"] === project.id)
		return h.scroll.style(s.list).contentContainerStyle(s.issues).children(
			h.view.style(s.head).children(
				h.text.style(s.title).prop("role", "heading").children(project.name),
				h.text.style(s.meta).children(`${projectStatusLabel[project.status]} · Led by ${personName(project.lead)} · Target ${shortDate(project.target, now)}`),
				project.summary !== "" && h.text.style(s.summary).children(project.summary),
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
			...issuesByStatus(h, s, mine, all, workspace, (issue) => PlansMessage.PressedIssue({ id: issue })),
		)
	},
})
