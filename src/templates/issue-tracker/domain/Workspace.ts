import { Query } from "effect/ui"
import { Schema } from "effect"
import { Reaction, toggleReaction } from "../../../domain/Comment.ts"
import { addDays as addIsoDays, type IsoDate } from "../../../dates/DateMath.ts"
import type { Item } from "../../../domain/Record.ts"
import { formatTime } from "../../../domain/Time.ts"
import { categoryOf, isClosedCategory, isStartedCategory, WorkflowState } from "../../../domain/Workflow.ts"
import { labelChoices, LabelSet } from "../../../domain/Labels.ts"
import { issueValues } from "./IssueValues.ts"
import { IssueTemplate, TeamSlaRules } from "./Team.ts"

// The workspace around the issues: the teams that own them, the people who work them, the cycles
// they're planned into and the projects they add up to. Cycles and projects are data the backend
// serves (`Issues.workspace`); teams and people are configuration here, as a session would give them.

export const teams = [
	{ id: "web", key: "WEB", name: "Web", color: "#6366f1" },
	{ id: "plat", key: "PLT", name: "Platform", color: "#0ea5e9" },
	{ id: "mob", key: "MOB", name: "Mobile", color: "#f97316" },
] as const
export type Team = (typeof teams)[number]

export const teamOf = (id: string): Team | undefined => teams.find((t) => t.id === id)

export const people = [
	{ id: "kwame", name: "Kwame Asare" },
	{ id: "elliot", name: "Elliot James" },
	{ id: "noor", name: "Noor Patel" },
	{ id: "sam", name: "Sam Rivera" },
	{ id: "priya", name: "Priya Das" },
	{ id: "jonas", name: "Jonas Keller" },
	{ id: "ada", name: "Ada Okoye" },
	{ id: "leo", name: "Leo Martins" },
] as const

export const personName = (id: string | null | undefined): string => people.find((p) => p.id === id)?.name ?? "Someone"

/** A time-boxed stretch of work: what's planned into it is its scope, measured in estimate points. */
export const Cycle = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	number: Schema.Number,
	/** what the team calls it, when not just its number: "Holiday freeze" */
	name: Schema.optional(Schema.String),
	/** ISO dates, both inclusive */
	start: Schema.String,
	end: Schema.String,
	/** the points the team expects to finish in it */
	capacity: Schema.Number,
})
export type Cycle = typeof Cycle.Type

export type CycleState = "current" | "upcoming" | "completed"

/** Where a cycle sits against today (an ISO date or time). */
export const cycleState = (cycle: Cycle, now: string): CycleState => {
	const today = now.slice(0, 10)
	return today < cycle.start ? "upcoming" : today > cycle.end ? "completed" : "current"
}

export const cycleName = (cycle: Pick<Cycle, "number"> & { readonly name?: string | undefined }) =>
	cycle.name === undefined || cycle.name.trim() === "" ? `Cycle ${cycle.number}` : cycle.name

/** A change to a cycle: its name, dates and capacity from the edit form, or starting or ending it now. */
export const CycleChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Edit", { name: Schema.String, start: Schema.String, end: Schema.String, capacity: Schema.Number }),
	Schema.TaggedStruct("StartNow", {}),
	Schema.TaggedStruct("EndToday", {}),
])
export type CycleChange = typeof CycleChange.Type

/**
 * The cycle after `change`, or why it can't be: a completed cycle's dates stay, a running one keeps
 * its start, an upcoming one starts after today (or with Start now), and cycles never overlap.
 */
export const changeCycle = (cycles: ReadonlyArray<Cycle>, id: string, change: CycleChange, now: string): { readonly cycle: Cycle } | { readonly problem: string } => {
	const cycle = cycles.find((c) => c.id === id)
	if (cycle === undefined) return { problem: "That cycle no longer exists." }
	const today = now.slice(0, 10)
	const state = cycleState(cycle, now)
	const others = cycles.filter((c) => c.id !== id)
	const overlap = (start: string, end: string) => others.find((c) => start <= c.end && end >= c.start)
	switch (change._tag) {
		case "StartNow": {
			if (state !== "upcoming") return { problem: state === "current" ? "This cycle has already started." : "This cycle is over." }
			const running = others.find((c) => cycleState(c, now) === "current")
			if (running !== undefined) return { problem: `${cycleName(running)} is still running. End it first.` }
			return { cycle: { ...cycle, start: today, end: cycle.end < today ? today : cycle.end } }
		}
		case "EndToday":
			return state === "current" ? { cycle: { ...cycle, end: today } } : { problem: state === "upcoming" ? "This cycle hasn't started." : "This cycle is over." }
		case "Edit": {
			const name = change.name.trim()
			if (name.length > 40) return { problem: "Keep the name under 40 characters." }
			if (!Number.isInteger(change.capacity) || change.capacity < 0) return { problem: "Capacity is a whole number of points." }
			const datesChanged = change.start !== cycle.start || change.end !== cycle.end
			if (datesChanged && state === "completed") return { problem: "A completed cycle's dates can't change." }
			if (change.start !== cycle.start && state === "current") return { problem: "A running cycle keeps its start date." }
			if (change.start !== cycle.start && change.start <= today) return { problem: "An upcoming cycle starts after today. Use Start now to begin it today." }
			if (change.end < change.start) return { problem: "The end comes after the start." }
			if (change.end < today && state === "current") return { problem: "A running cycle ends today or later." }
			const clash = datesChanged ? overlap(change.start, change.end) : undefined
			if (clash !== undefined) return { problem: `These dates overlap ${cycleName(clash)} (${cycleDates(clash)}).` }
			return { cycle: { ...cycle, start: change.start, end: change.end, capacity: change.capacity, ...(name === "" ? {} : { name }) } }
		}
	}
}

/** How full a cycle is: scope against capacity. */
export const capacityUse = (capacity: number, scope: number) => ({
	over: scope > capacity,
	text: capacity === 0 ? `${scope} points, no capacity set` : `${scope} of ${capacity} points${scope > capacity ? `, ${scope - capacity} over` : ""}`,
})

export const Health = /* @__PURE__ */ Schema.Literals(["onTrack", "atRisk", "offTrack"])
export type Health = typeof Health.Type
export const healthLabel: Record<Health, string> = { onTrack: "On track", atRisk: "At risk", offTrack: "Off track" }
export const healthColor: Record<Health, string> = { onTrack: "#22c55e", atRisk: "#eab308", offTrack: "#ef4444" }

/** A dated post on a project: how it's going, in the lead's words. */
export const ProjectUpdate = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	health: Health,
	body: Schema.String,
	author: Schema.String,
	at: Schema.String,
})
export type ProjectUpdate = typeof ProjectUpdate.Type

export const Milestone = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, target: Schema.String })
export type Milestone = typeof Milestone.Type

export const ProjectStatus = /* @__PURE__ */ Schema.Literals(["planned", "started", "paused", "completed"])
export type ProjectStatus = typeof ProjectStatus.Type
export const projectStatusLabel: Record<ProjectStatus, string> = { planned: "Planned", started: "In progress", paused: "Paused", completed: "Completed" }

/** A status the workspace names, in one of the four kinds: "In review" is a kind of in progress. */
export const ProjectStatusDef = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, category: ProjectStatus })
export type ProjectStatusDef = typeof ProjectStatusDef.Type

/** One status per kind, each with the kind's id, so a project without a named status has one. */
export const defaultProjectStatuses: ReadonlyArray<ProjectStatusDef> = ProjectStatus.literals.map((category) => ({ id: category, name: projectStatusLabel[category], category }))

/** A project's status as the workspace names it. */
export const projectStatusName = (project: { readonly status: ProjectStatus; readonly statusId?: string | undefined }, statuses: ReadonlyArray<ProjectStatusDef>) =>
	statuses.find((s) => s.id === (project.statusId ?? project.status))?.name ?? projectStatusLabel[project.status]

/** Why a new status can't be added, or null: a name, not too long, not taken. */
export const projectStatusProblem = (statuses: ReadonlyArray<ProjectStatusDef>, name: string): string | null => {
	const trimmed = name.trim()
	if (trimmed === "") return "Name the status."
	if (trimmed.length > 40) return "Keep the name under 40 characters."
	const twin = statuses.find((s) => s.name.toLowerCase() === trimmed.toLowerCase())
	return twin === undefined ? null : `There's already a status called ${twin.name}.`
}

/** A body of work with an outcome and a date, across teams. Its issues carry its id. */
export const Project = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	summary: Schema.String,
	color: Schema.String,
	status: ProjectStatus,
	lead: Schema.String,
	members: Schema.Array(Schema.String),
	teams: Schema.Array(Schema.String),
	start: Schema.String,
	target: Schema.String,
	milestones: Schema.Array(Milestone),
	/** newest last */
	updates: Schema.Array(ProjectUpdate),
	/** in the trash: out of every list until it's restored */
	trashed: Schema.optional(Schema.Boolean),
	/** the projects that have to finish before this one starts */
	blockedBy: Schema.optional(Schema.Array(Schema.String)),
	/** the workspace status it's in; `status` is that status's kind. Unset: the kind's own status */
	statusId: Schema.optional(Schema.String),
	/** project labels' ids */
	labels: Schema.optional(Schema.Array(Schema.String)),
})
export type Project = typeof Project.Type

/** What the project form edits: a new project's fields, or an existing one's. */
export const ProjectDraft = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	summary: Schema.String,
	status: ProjectStatus,
	lead: Schema.String,
	teams: Schema.Array(Schema.String),
	/** YYYY-MM-DD */
	start: Schema.String,
	target: Schema.String,
	/** a workspace status; the service sets `status` to its kind */
	statusId: Schema.optional(Schema.String),
	labels: Schema.optional(Schema.Array(Schema.String)),
})
export type ProjectDraft = typeof ProjectDraft.Type

export const draftOf = (p: Project): ProjectDraft => ({ name: p.name, summary: p.summary, status: p.status, statusId: p.statusId ?? p.status, labels: p.labels ?? [], lead: p.lead, teams: p.teams, start: p.start.slice(0, 10), target: p.target.slice(0, 10) })

/** A new project: planned, led by the reader, from today for six weeks. */
export const blankProject = (lead: string, team: string, today: string): ProjectDraft =>
	({ name: "", summary: "", status: "planned", statusId: "planned", labels: [], lead, teams: [team], start: today.slice(0, 10), target: addDays(today, 42) })

/** The draft in workspace status `id`, its kind following. */
export const withStatus = (draft: ProjectDraft, statuses: ReadonlyArray<ProjectStatusDef>, id: string): ProjectDraft => {
	const found = statuses.find((s) => s.id === id)
	return found === undefined ? draft : { ...draft, statusId: found.id, status: found.category }
}

/** Why the form can't save, or null: a unique name, a known lead, a team, and a target after the start. */
export const projectProblem = (draft: ProjectDraft, projects: ReadonlyArray<Project>, id: string | null): string | null => {
	const name = draft.name.trim()
	if (name === "") return "Give the project a name."
	if (name.length > 60) return "Keep the name under 60 characters."
	const twin = projects.find((p) => p.id !== id && p.trashed !== true && p.name.trim().toLowerCase() === name.toLowerCase())
	if (twin !== undefined) return `There's already a project called ${twin.name}.`
	if (!people.some((p) => p.id === draft.lead)) return "Pick who leads it."
	if (draft.teams.length === 0) return "Pick at least one team."
	if (!/^\d{4}-\d{2}-\d{2}$/u.test(draft.start) || !/^\d{4}-\d{2}-\d{2}$/u.test(draft.target)) return "Pick a start and a target date."
	if (draft.target < draft.start) return "The target comes after the start."
	return null
}

/** The projects every list shows: the ones not in the trash. */
export const liveProjects = (projects: ReadonlyArray<Project>) => projects.filter((p) => p.trashed !== true)

export const InitiativeStatus = /* @__PURE__ */ Schema.Literals(["planned", "active", "completed"])
export type InitiativeStatus = typeof InitiativeStatus.Type
export const initiativeStatusLabel: Record<InitiativeStatus, string> = { planned: "Planned", active: "Active", completed: "Completed" }

/** A dated post on an initiative, as on a project, and how people answered it. */
export const InitiativeUpdate = /* @__PURE__ */ Schema.Struct({ ...ProjectUpdate.fields, reactions: Schema.optional(Schema.Array(Reaction)) })
export type InitiativeUpdate = typeof InitiativeUpdate.Type

/** A goal above projects: the projects that get there, an owner and a target date. */
export const Initiative = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	summary: Schema.String,
	status: InitiativeStatus,
	owner: Schema.String,
	target: Schema.String,
	/** its projects' ids */
	projects: Schema.Array(Schema.String),
	/** the initiative it's part of */
	parent: Schema.optional(Schema.NullOr(Schema.String)),
	/** oldest first */
	updates: Schema.optional(Schema.Array(InitiativeUpdate)),
})
export type Initiative = typeof Initiative.Type

/** What can change on an initiative from its page. */
export const InitiativeChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Post", { health: Health, body: Schema.String }),
	Schema.TaggedStruct("React", { update: Schema.String, emoji: Schema.String, on: Schema.Boolean }),
	Schema.TaggedStruct("Parent", { parent: Schema.NullOr(Schema.String) }),
])
export type InitiativeChange = typeof InitiativeChange.Type

/** The workflow a new workspace starts with. Triage comes first: new requests wait there until someone accepts them. */
export const defaultStates: ReadonlyArray<WorkflowState> = [
	{ id: "triage", name: "Triage", color: "#f97316", category: "triage" },
	{ id: "backlog", name: "Backlog", color: "#a1a1aa", category: "backlog" },
	{ id: "todo", name: "Todo", color: "#a1a1aa", category: "unstarted" },
	{ id: "started", name: "In Progress", color: "#eab308", category: "started" },
	{ id: "review", name: "In Review", color: "#22c55e", category: "started" },
	{ id: "done", name: "Done", color: "#6366f1", category: "completed" },
	{ id: "canceled", name: "Canceled", color: "#a1a1aa", category: "canceled" },
]

/** A team as the workspace has it now: its name can change and it can be archived; its key and colour stay. */
export const LiveTeam = /* @__PURE__ */ Schema.Struct({ id: Schema.String, key: Schema.String, name: Schema.String, color: Schema.String, archived: Schema.optional(Schema.Boolean) })
export type LiveTeam = typeof LiveTeam.Type

/** The teams as they started, before the workspace loads. */
export const startingTeams: ReadonlyArray<LiveTeam> = teams.map((t) => ({ id: t.id, key: t.key, name: t.name, color: t.color }))

/** What the backend serves about the workspace beside its issues: its teams, the workflow's states, SLA rules, templates, cycles, projects and initiatives. */
export const Workspace = /* @__PURE__ */ Schema.Struct({
	teams: Schema.Array(LiveTeam),
	states: Schema.Array(WorkflowState),
	slaRules: TeamSlaRules,
	templates: Schema.Array(IssueTemplate),
	cycles: Schema.Array(Cycle),
	projects: Schema.Array(Project),
	initiatives: Schema.Array(Initiative),
	labels: LabelSet,
	/** the statuses a project can be in, each a kind of planned, in progress, paused or completed */
	projectStatuses: Schema.Array(ProjectStatusDef),
	/** labels for projects, kept apart from the issues' */
	projectLabels: LabelSet,
})
export type Workspace = typeof Workspace.Type

/** The labels a workspace starts with: a single-select Type, an Area group, and a few free ones. */
export const defaultLabels: LabelSet = {
	groups: [{ id: "type", name: "Type", exclusive: true }, { id: "area", name: "Area", exclusive: false }],
	labels: [
		{ id: "bug", name: "Bug", tone: "red", group: "type" },
		{ id: "feature", name: "Feature", tone: "indigo", group: "type" },
		{ id: "improvement", name: "Improvement", tone: "blue", group: "type" },
		{ id: "design", name: "Design", tone: "purple", group: "area" },
		{ id: "performance", name: "Performance", tone: "orange", group: "area" },
		{ id: "security", name: "Security", tone: "yellow", group: "area" },
		{ id: "customer", name: "Customer", tone: "green", group: null },
		{ id: "docs", name: "Docs", tone: "gray", group: null },
	],
}

/** The project labels a workspace starts with. */
export const defaultProjectLabels: LabelSet = {
	groups: [],
	labels: [
		{ id: "pl-revenue", name: "Revenue", tone: "green", group: null },
		{ id: "pl-customer", name: "Customer ask", tone: "blue", group: null },
		{ id: "pl-debt", name: "Tech debt", tone: "orange", group: null },
	],
}

/** The statuses a workspace starts with: the four kinds, and In review among the in progress. */
export const seedProjectStatuses: ReadonlyArray<ProjectStatusDef> = [...defaultProjectStatuses.slice(0, 2), { id: "in-review", name: "In review", category: "started" }, ...defaultProjectStatuses.slice(2)]

/** A project's labels as pills, in the set's order. */
export const projectLabelsOf = (project: { readonly labels?: ReadonlyArray<string> | undefined }, set: LabelSet) =>
	labelChoices(set).filter((o) => project.labels?.includes(o.value) === true)

/** Before the workspace loads: nothing, not even a workflow. */
export const emptyWorkspace: Workspace = { teams: startingTeams, states: [], slaRules: {}, templates: [], cycles: [], projects: [], initiatives: [], labels: defaultLabels, projectStatuses: defaultProjectStatuses, projectLabels: { groups: [], labels: [] } }

/**
 * The teams as the settings keep them, with what issues need: a key for their numbers and a color.
 * A first team keeps its own; a new one takes its name's first letters, made unique ("QA", "QA2").
 */
export const liveTeams = (kept: ReadonlyArray<{ readonly id: string; readonly name: string; readonly archived?: boolean | undefined }>): ReadonlyArray<LiveTeam> => {
	const taken = new Set<string>(kept.flatMap((t) => { const first = teamOf(t.id); return first === undefined ? [] : [first.key] }))
	return kept.map((t) => {
		const first = teamOf(t.id)
		let key: string = first?.key ?? ""
		if (first === undefined) {
			const stem = t.name.replace(/[^a-z]/giu, "").slice(0, 3).toUpperCase() || "TM"
			key = stem
			for (let n = 2; taken.has(key); n++) key = `${stem}${n}`
			taken.add(key)
		}
		return { id: t.id, key, name: t.name, color: first?.color ?? "#94a3b8", ...(t.archived === true ? { archived: true } : {}) }
	})
}

/** A team by id, by its current name; archived ones too, since their issues still name them. */
export const teamIn = (workspace: Workspace, id: string): LiveTeam | undefined => workspace.teams.find((t) => t.id === id)

/** The teams work goes to: every one not archived. */
export const activeTeams = (workspace: Pick<Workspace, "teams">): ReadonlyArray<LiveTeam> => workspace.teams.filter((t) => t.archived !== true)

/** A project update to post. */
export const NewUpdate = /* @__PURE__ */ Schema.Struct({ project: Schema.String, health: Health, body: Schema.String })
export type NewUpdate = typeof NewUpdate.Type

export const WorkspaceTag = Query.Tag("issue-tracker/workspace")

// --- measures -------------------------------------------------------------------------------------

// Each reads the issue's state's category, never its id: a team's states are its own.
type States = ReadonlyArray<WorkflowState>

/** The category of the issue's state. */
export const statusCategory = (states: States, issue: Pick<Item, "values">) => categoryOf(states, issueValues(issue).status)
/** Completed or canceled. */
export const isClosed = (states: States, issue: Item) => isClosedCategory(statusCategory(states, issue))
/** Started or completed. */
export const isStarted = (states: States, issue: Item) => isStartedCategory(statusCategory(states, issue))
export const isDone = (states: States, issue: Item) => statusCategory(states, issue) === "completed"
export const isCanceled = (states: States, issue: Item) => statusCategory(states, issue) === "canceled"
/** Archived by hand: out of every list; its page, search and Unarchive remain. */
export const isArchived = (issue: Pick<Item, "values">) => typeof issue.values["archivedAt"] === "string"
/** Only a finished issue (done or canceled) is archived. */
export const canArchive = (states: States, issue: Item) => isClosed(states, issue) && !isArchived(issue)
/** Waiting in triage. */
export const inTriage = (states: States, issue: Pick<Item, "values">) => statusCategory(states, issue) === "triage"

/** An issue's weight in a cycle or project: its estimate, or one point when it has none. */
export const points = (issue: Item): number => {
	const value = Number(issue.values["estimate"])
	return Number.isFinite(value) && value > 0 ? value : 1
}

const sum = (issues: ReadonlyArray<Item>) => issues.reduce((n, i) => n + points(i), 0)

export interface CycleTotals {
	readonly scope: number
	readonly started: number
	readonly completed: number
	readonly issues: number
	readonly unfinished: ReadonlyArray<Item>
}

/** A cycle's scope, started and completed points, and the issues still open in it. */
export const cycleTotals = (cycle: Cycle, issues: ReadonlyArray<Item>, states: States): CycleTotals => {
	const mine = issues.filter((i) => issueValues(i).cycle === cycle.id && !isCanceled(states, i))
	const done = mine.filter((i) => isDone(states, i))
	return {
		scope: sum(mine),
		started: sum(mine.filter((i) => statusCategory(states, i) === "started")),
		completed: sum(done),
		issues: mine.length,
		unfinished: mine.filter((i) => !isClosed(states, i)),
	}
}

const DAY = 86_400_000
/** The calendar day `days` after `date` (an ISO day, or the day of an ISO time). */
export const addDays = (date: string, days: number): string => addIsoDays(date.slice(0, 10) as IsoDate, days)
export const daysBetween = (from: string, to: string) =>
	Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00.000Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00.000Z`)) / DAY)
const isWeekend = (date: string) => [0, 6].includes(new Date(`${date}T00:00:00.000Z`).getUTCDay())

/** Weekdays from today to the cycle's end, today included. */
export const weekdaysLeft = (cycle: Cycle, now: string): number => {
	let n = 0
	for (let day = now.slice(0, 10) < cycle.start ? cycle.start : now.slice(0, 10); day <= cycle.end; day = addDays(day, 1)) if (!isWeekend(day)) n++
	return n
}

export interface BurnUpDay {
	readonly date: string
	readonly scope: number
	readonly started: number
	readonly completed: number
}

/**
 * The cycle day by day up to today: points in scope, points started and points completed by the
 * end of each day. An issue counts in scope from when it joined (its `added` date, or the cycle's
 * start), started from `startedAt` and completed from `completedAt`.
 */
export const burnUp = (cycle: Cycle, issues: ReadonlyArray<Item>, now: string, states: States): ReadonlyArray<BurnUpDay> => {
	const mine = issues.filter((i) => issueValues(i).cycle === cycle.id && !isCanceled(states, i))
	const last = now.slice(0, 10) < cycle.end ? now.slice(0, 10) : cycle.end
	const out: Array<BurnUpDay> = []
	const by = (key: string, day: string) => (issue: Item) => {
		const at = issue.values[key]
		return typeof at === "string" && at.slice(0, 10) <= day
	}
	for (let day = cycle.start; day <= last; day = addDays(day, 1)) {
		const inScope = mine.filter((i) => {
			const added = i.values["added"]
			return typeof added !== "string" || added.slice(0, 10) <= day
		})
		out.push({
			date: day,
			scope: sum(inScope),
			started: sum(inScope.filter(by("startedAt", day))),
			completed: sum(inScope.filter(by("completedAt", day))),
		})
	}
	return out
}

/** A project's issues: how many, how many closed, and the share done by points. */
export const projectProgress = (project: string, issues: ReadonlyArray<Item>, states: States, milestone?: string) => {
	const mine = issues.filter((i) => issueValues(i).project === project && (milestone === undefined || issueValues(i).milestone === milestone) && !isCanceled(states, i))
	const done = mine.filter((i) => isDone(states, i))
	const total = sum(mine)
	return { issues: mine.length, done: done.length, share: total === 0 ? 0 : sum(done) / total }
}

/** The project's health: its latest update's, or none before the first. */
export const latestUpdate = (project: Project): ProjectUpdate | undefined => project.updates.at(-1)

const worst: ReadonlyArray<Health> = ["offTrack", "atRisk", "onTrack"]

/** The initiatives directly under this one. */
export const childInitiatives = (id: string, all: ReadonlyArray<Initiative>) => all.filter((i) => i.parent === id)

/** Every initiative in list order: each one followed by those under it, with how deep it sits. */
export const initiativeTree = (all: ReadonlyArray<Initiative>): ReadonlyArray<{ readonly initiative: Initiative; readonly depth: number }> => {
	const out: Array<{ readonly initiative: Initiative; readonly depth: number }> = []
	const seen = new Set<string>()
	const visit = (initiative: Initiative, depth: number) => {
		if (seen.has(initiative.id)) return
		seen.add(initiative.id)
		out.push({ initiative, depth })
		for (const child of childInitiatives(initiative.id, all)) visit(child, depth + 1)
	}
	for (const i of all) if (i.parent == null || !all.some((p) => p.id === i.parent)) visit(i, 0)
	// a loop the data shouldn't have still lists each one
	for (const i of all) visit(i, 0)
	return out
}

/** This initiative and every one under it, each once. */
const family = (initiative: Initiative, all: ReadonlyArray<Initiative>): ReadonlyArray<Initiative> => {
	const out = [initiative]
	for (let i = 0; i < out.length; i++) for (const child of childInitiatives(out[i]!.id, all)) if (!out.includes(child)) out.push(child)
	return out
}

/** Its projects' ids and its sub-initiatives': a parent rolls up what's under it. */
export const initiativeProjectIds = (initiative: Initiative, all: ReadonlyArray<Initiative> = []) =>
	[...new Set(family(initiative, all).flatMap((i) => i.projects))]

/** Why `parent` can't hold `id`: itself, one under it, or gone. */
export const parentProblem = (all: ReadonlyArray<Initiative>, id: string, parent: string | null) => {
	if (parent === null) return undefined
	const target = all.find((i) => i.id === parent)
	if (target === undefined) return "That initiative no longer exists."
	const self = all.find((i) => i.id === id)
	if (self !== undefined && family(self, all).includes(target)) return `${target.name} is part of this initiative already.`
	return undefined
}

/** A change applied to an initiative, or why it can't be. */
export const changeInitiative = (all: ReadonlyArray<Initiative>, id: string, change: InitiativeChange, update: { readonly id: string; readonly author: string; readonly at: string }):
	{ readonly initiative: Initiative } | { readonly problem: string } => {
	const initiative = all.find((i) => i.id === id)
	if (initiative === undefined) return { problem: "This initiative no longer exists." }
	switch (change._tag) {
		case "Post": {
			const body = change.body.trim()
			if (body === "") return { problem: "Say how the initiative is going before you post." }
			return { initiative: { ...initiative, updates: [...(initiative.updates ?? []), { id: update.id, health: change.health, body, author: update.author, at: update.at }] } }
		}
		case "React": {
			const updates = initiative.updates ?? []
			if (!updates.some((u) => u.id === change.update)) return { problem: "This update no longer exists." }
			return { initiative: { ...initiative, updates: updates.map((u) => (u.id === change.update ? { ...u, reactions: toggleReaction(u.reactions ?? [], change.emoji, change.on, personName(update.author)) } : u)) } }
		}
		case "Parent": {
			const problem = parentProblem(all, id, change.parent)
			return problem === undefined ? { initiative: { ...initiative, parent: change.parent } } : { problem }
		}
	}
}

/** An initiative's health in its owner's words: the latest update's. */
export const latestInitiativeUpdate = (initiative: Initiative) => initiative.updates?.at(-1)

/** An initiative's projects by their latest health, and its own: the worst of theirs. Give `all` to roll up its sub-initiatives. */
export const initiativeHealth = (initiative: Initiative, projects: ReadonlyArray<Project>, all: ReadonlyArray<Initiative> = []) => {
	const mine = initiativeProjectIds(initiative, all).flatMap((id) => projects.filter((p) => p.id === id))
	const healths = mine.flatMap((p) => latestUpdate(p)?.health ?? [])
	const count = (health: Health) => healths.filter((h) => h === health).length
	return {
		health: worst.find((h) => healths.includes(h)),
		onTrack: count("onTrack"), atRisk: count("atRisk"), offTrack: count("offTrack"),
		/** projects without an update yet */
		quiet: mine.length - healths.length,
		projects: mine,
	}
}

/** "2 on track, 1 at risk" */
export const healthCounts = (counts: { readonly onTrack: number; readonly atRisk: number; readonly offTrack: number; readonly quiet: number }) =>
	[
		counts.onTrack > 0 && `${counts.onTrack} on track`,
		counts.atRisk > 0 && `${counts.atRisk} at risk`,
		counts.offTrack > 0 && `${counts.offTrack} off track`,
		counts.quiet > 0 && `${counts.quiet} without an update`,
	].filter((x) => x !== false).join(", ") || "No projects yet"

/** An initiative's issues across its projects: how many, how many closed, and the share done by points. */
export const initiativeProgress = (initiative: Initiative, issues: ReadonlyArray<Item>, states: States, all: ReadonlyArray<Initiative> = []) => {
	const ids = initiativeProjectIds(initiative, all)
	const mine = issues.filter((i) => ids.includes(String(issueValues(i).project ?? "")) && !isCanceled(states, i))
	const done = mine.filter((i) => isDone(states, i))
	const total = sum(mine)
	return { issues: mine.length, done: done.length, share: total === 0 ? 0 : sum(done) / total }
}

/** The initiative a project is part of, if any. */
export const initiativeOf = (project: string, initiatives: ReadonlyArray<Initiative>) => initiatives.find((i) => i.projects.includes(project))

// --- dates in words --------------------------------------------------------------------------------

/** "Nov 23 → Dec 6" */
export const cycleDates = (cycle: Cycle, locale = "en-US") => {
	const day = (iso: string) => formatTime(`${iso}T12:00:00.000Z`, { locale }, { month: "short", day: "numeric", timeZone: "UTC" })
	return `${day(cycle.start)} → ${day(cycle.end)}`
}

/** Weekdays left in a current cycle, "Upcoming" or "Completed" otherwise. */
export const cycleWhen = (cycle: Cycle, now: string) => {
	const state = cycleState(cycle, now)
	if (state === "current") {
		const left = weekdaysLeft(cycle, now)
		return left === 1 ? "1 weekday left" : `${left} weekdays left`
	}
	return state === "upcoming" ? "Upcoming" : "Completed"
}

/** "Jan 29", or "Jan 29, 2027" in another year than `now`'s. */
export const shortDate = (iso: string, now?: string, locale = "en-US") => {
	const date = new Date(`${iso.slice(0, 10)}T12:00:00.000Z`)
	const sameYear = now === undefined || now.slice(0, 4) === iso.slice(0, 4)
	return formatTime(date, { locale }, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }), timeZone: "UTC" })
}
