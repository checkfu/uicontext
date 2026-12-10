import { Query } from "effect/ui"
import { DatePeriod } from "../../../dates/Periods.ts"
import { Schema } from "effect"
import { closesLoop } from "../../../domain/Dependency.ts"
import { Health } from "../../../domain/Goals.ts"
import { addDays as addIsoDays, type IsoDate } from "../../../dates/DateMath.ts"
import { Item } from "../../../domain/Record.ts"
import { RecordLink } from "../../../RecordLinks.core.ts"
import { Comment, Reaction } from "../../../domain/Comment.ts"
import { formatTime } from "../../../domain/Time.ts"
import { categoryOf, isClosedCategory, isStartedCategory, WorkflowState } from "../../../domain/Workflow.ts"
import { labelChoices, LabelSet } from "../../../domain/Labels.ts"
import { issueValues } from "./IssueValues.ts"
import { IssueTemplate } from "./Team.ts"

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

export { Health }
export const healthLabel: Record<Health, string> = { onTrack: "On track", atRisk: "At risk", offTrack: "Off track" }
export const healthColor: Record<Health, string> = { onTrack: "#22c55e", atRisk: "#eab308", offTrack: "#ef4444" }

/** Where a project stood when an update was posted, so the next one can say what changed. */
export const UpdateSnapshot = /* @__PURE__ */ Schema.Struct({
	done: Schema.Number,
	issues: Schema.Number,
	/** the share done, 0 to 1, by estimate */
	share: Schema.Number,
	target: Schema.NullOr(Schema.String),
	status: Schema.String,
})
export type UpdateSnapshot = typeof UpdateSnapshot.Type

/** A dated post on a project: how it's going, in the lead's words, and what people said back. */
export const ProjectUpdate = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	health: Health,
	body: Schema.String,
	author: Schema.String,
	at: Schema.String,
	snapshot: Schema.optional(UpdateSnapshot),
	reactions: Schema.optional(Schema.Array(Reaction)),
	/** the replies, one running thread */
	comments: Schema.optional(Schema.Array(Comment)),
})
export type ProjectUpdate = typeof ProjectUpdate.Type

export const Milestone = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, target: Schema.String })
export type Milestone = typeof Milestone.Type

/** A milestone as the project form edits it: a new one has no id until it's saved. Target is YYYY-MM-DD. */
export const MilestoneDraft = /* @__PURE__ */ Schema.Struct({ id: Schema.optional(Schema.String), name: Schema.String, target: Schema.String })
export type MilestoneDraft = typeof MilestoneDraft.Type

export const ProjectStatus = /* @__PURE__ */ Schema.Literals(["planned", "started", "paused", "completed"])

/** How much a project matters next to the others; the same words as an issue's priority. */
export const ProjectPriority = /* @__PURE__ */ Schema.Literals(["urgent", "high", "medium", "low"])
export type ProjectPriority = typeof ProjectPriority.Type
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
	/** what the target stands for: the day, or the end of its month, quarter, half or year */
	targetPeriod: Schema.optional(DatePeriod),
	milestones: Schema.Array(Milestone),
	/** newest last */
	updates: Schema.Array(ProjectUpdate),
	/** in the trash: out of every list until it's restored */
	trashed: Schema.optional(Schema.Boolean),
	/** when it went to the trash, ISO: it can be restored for 30 days */
	trashedAt: Schema.optional(Schema.String),
	/** the projects that have to finish before this one starts */
	blockedBy: Schema.optional(Schema.Array(Schema.String)),
	/** the workspace status it's in; `status` is that status's kind. Unset: the kind's own status */
	statusId: Schema.optional(Schema.String),
	/** project labels' ids */
	labels: Schema.optional(Schema.Array(Schema.String)),
	/** unset: no priority */
	priority: Schema.optional(ProjectPriority),
	/** when it was last marked completed; unset while it isn't */
	completedAt: Schema.optional(Schema.String),
	/** the spec, designs and docs it works from */
	resources: Schema.optional(Schema.Array(RecordLink)),
	/** the longer write-up under the summary, Markdown */
	description: Schema.optional(Schema.String),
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
	targetPeriod: Schema.optional(DatePeriod),
	/** a workspace status; the service sets `status` to its kind */
	statusId: Schema.optional(Schema.String),
	labels: Schema.optional(Schema.Array(Schema.String)),
	priority: Schema.optional(ProjectPriority),
	/** the project's milestones as the form leaves them; unset leaves them as they are */
	milestones: Schema.optional(Schema.Array(MilestoneDraft)),
	/** who works on it beside the lead; unset leaves them as they are */
	members: Schema.optional(Schema.Array(Schema.String)),
	/** the projects that finish first; unset leaves them as they are */
	blockedBy: Schema.optional(Schema.Array(Schema.String)),
	/** Markdown; unset leaves it as it is */
	description: Schema.optional(Schema.String),
})
export type ProjectDraft = typeof ProjectDraft.Type

/** A new project put aside before it was created, to finish later. */
export const KeptProjectDraft = /* @__PURE__ */ Schema.Struct({ id: Schema.String, draft: ProjectDraft, /** when it was last kept, ISO */ at: Schema.String })
export type KeptProjectDraft = typeof KeptProjectDraft.Type

/** Worth keeping as a draft: some words in it. Fields alone don't make one. */
export const projectDraftWorthKeeping = (draft: ProjectDraft) =>
	draft.name.trim() !== "" || draft.summary.trim() !== "" || (draft.description ?? "").trim() !== ""

/** The project drafts after one is kept (replacing the one with its id, newest first) or some are thrown away (null: all). */
export const keepProjectDraft = (drafts: ReadonlyArray<KeptProjectDraft>, kept: KeptProjectDraft): ReadonlyArray<KeptProjectDraft> =>
	[kept, ...drafts.filter((d) => d.id !== kept.id)]
export const discardProjectDrafts = (drafts: ReadonlyArray<KeptProjectDraft>, ids: ReadonlyArray<string> | null): ReadonlyArray<KeptProjectDraft> =>
	ids === null ? [] : drafts.filter((d) => !ids.includes(d.id))

/** A key for a milestone the form just added, unlike any other in it; the save gives it a real id. */
export const newMilestoneId = (milestones: ReadonlyArray<MilestoneDraft>): string =>
	`new-${1 + Math.max(-1, ...milestones.map((m) => Number(/^new-(\d+)$/u.exec(m.id ?? "")?.[1] ?? -1)))}`

/** The form's milestone edits: a new row starts on the target, a row changes in place, one goes. */
export const addMilestone = (draft: ProjectDraft): ProjectDraft =>
	({ ...draft, milestones: [...(draft.milestones ?? []), { id: newMilestoneId(draft.milestones ?? []), name: "", target: draft.target }] })
export const changeMilestone = (draft: ProjectDraft, at: number, change: Partial<MilestoneDraft>): ProjectDraft =>
	({ ...draft, milestones: (draft.milestones ?? []).map((m, i) => (i === at ? { ...m, ...change } : m)) })
export const removeMilestone = (draft: ProjectDraft, at: number): ProjectDraft =>
	({ ...draft, milestones: (draft.milestones ?? []).filter((_, i) => i !== at) })

/** The milestones in date order, the undated last: how the form and the project list them. */
export const byTarget = <A extends { readonly target: string }>(milestones: ReadonlyArray<A>): ReadonlyArray<A> =>
	[...milestones].sort((a, b) => (a.target === "" ? 1 : b.target === "" ? -1 : a.target.localeCompare(b.target)))

/** The draft with a priority picked from a menu: "" takes it away. */
export const withPriority = (draft: ProjectDraft, value: string): ProjectDraft => {
	const { priority: _, ...rest } = draft
	const picked = ProjectPriority.literals.find((p) => p === value)
	return picked === undefined ? rest : { ...rest, priority: picked }
}

export const draftOf = (p: Project): ProjectDraft => ({ name: p.name, summary: p.summary, status: p.status, statusId: p.statusId ?? p.status, labels: p.labels ?? [], lead: p.lead, teams: p.teams, start: p.start.slice(0, 10), target: p.target.slice(0, 10), ...(p.targetPeriod === undefined ? {} : { targetPeriod: p.targetPeriod }), ...(p.priority === undefined ? {} : { priority: p.priority }), milestones: p.milestones.map((m) => ({ id: m.id, name: m.name, target: m.target.slice(0, 10) })), members: p.members.filter((m) => m !== p.lead), blockedBy: p.blockedBy ?? [], description: p.description ?? "" })

/** A new project: planned, led by the reader, from today for six weeks. */
export const blankProject = (lead: string, team: string, today: string): ProjectDraft =>
	({ name: "", summary: "", status: "planned", statusId: "planned", labels: [], lead, teams: [team], start: today.slice(0, 10), target: addDays(today, 42), members: [], blockedBy: [], description: "" })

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
	if (draft.members?.some((m) => !people.some((p) => p.id === m)) === true) return "Pick members from the workspace."
	if (draft.teams.length === 0) return "Pick at least one team."
	if (!/^\d{4}-\d{2}-\d{2}$/u.test(draft.start) || !/^\d{4}-\d{2}-\d{2}$/u.test(draft.target)) return "Pick a start and a target date."
	if (draft.target < draft.start) return "The target comes after the start."
	for (const m of draft.milestones ?? []) {
		if (m.name.trim() === "") return "Name each milestone, or remove it."
		if (!/^\d{4}-\d{2}-\d{2}$/u.test(m.target)) return `Pick a date for ${m.name.trim()}.`
	}
	return null
}

/** The projects every list shows: the ones not in the trash. */
export const liveProjects = (projects: ReadonlyArray<Project>) => projects.filter((p) => p.trashed !== true)

/** The projects that could block `project`: not itself, not one it already holds up (a loop), not one already blocking it, not a finished one. */
export const blockerChoices = (projects: ReadonlyArray<Project>, project: string): ReadonlyArray<Project> => {
	const dependencies = projects.flatMap((p) => (p.blockedBy ?? []).map((from) => ({ from, to: p.id })))
	const blocking = projects.find((p) => p.id === project)?.blockedBy ?? []
	return projects.filter((p) => !closesLoop(dependencies, p.id, project) && !blocking.includes(p.id) && p.status !== "completed" && p.trashed !== true)
}

/**
 * A project's members once the form saves: those it had and still has, in their order, then the new
 * ones and the lead. A lead handing over stays on as a member.
 */
export const membersAfter = (before: ReadonlyArray<string>, oldLead: string | null, draft: ProjectDraft): ReadonlyArray<string> => {
	const asked = draft.members ?? before
	const keep = new Set([...asked, draft.lead, ...(oldLead === null ? [] : [oldLead])])
	const kept = before.filter((m) => keep.has(m))
	return [...kept, ...[draft.lead, ...asked].filter((m, i, all) => !kept.includes(m) && all.indexOf(m) === i)]
}

/** What the form's "Blocked by" offers: for a new project, any open one; for an existing one, `blockerChoices` and the ones already blocking it. */
export const formBlockerChoices = (projects: ReadonlyArray<Project>, id: string | null): ReadonlyArray<Project> => {
	if (id === null) return projects.filter((p) => p.status !== "completed" && p.trashed !== true)
	const current = projects.find((p) => p.id === id)?.blockedBy ?? []
	return projects.filter((p) => current.includes(p.id) || blockerChoices(projects, id).includes(p))
}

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

/** What the backend serves about the workspace beside its issues: its teams, the workflow's states, templates, cycles and projects. */
export const Workspace = /* @__PURE__ */ Schema.Struct({
	teams: Schema.Array(LiveTeam),
	states: Schema.Array(WorkflowState),
	templates: Schema.Array(IssueTemplate),
	cycles: Schema.Array(Cycle),
	projects: Schema.Array(Project),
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
export const emptyWorkspace: Workspace = { teams: startingTeams, states: [], templates: [], cycles: [], projects: [], labels: defaultLabels, projectStatuses: defaultProjectStatuses, projectLabels: { groups: [], labels: [] } }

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

/** A link added to a project's resources, or one taken off. */
export const ResourceChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Attach", { url: Schema.String, title: Schema.String }),
	Schema.TaggedStruct("Detach", { link: Schema.String }),
])
export type ResourceChange = typeof ResourceChange.Type

/** What someone does with an update: reply, react to it (`comment` null) or to a reply, reword a reply or take it back. */
export const UpdateChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Post", { body: Schema.String }),
	Schema.TaggedStruct("React", { comment: Schema.NullOr(Schema.String), emoji: Schema.String, on: Schema.Boolean }),
	Schema.TaggedStruct("Edit", { comment: Schema.String, body: Schema.String }),
	Schema.TaggedStruct("Delete", { comment: Schema.String }),
])
export type UpdateChange = typeof UpdateChange.Type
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
/** What the Archive lists: issues archived or deleted, and projects in the trash. */
export const PutAway = /* @__PURE__ */ Schema.Struct({ issues: Schema.Array(Item), projects: Schema.Array(Project) })
export type PutAway = typeof PutAway.Type
/** Deleted: out of every list and the search; restorable from Recently deleted for 30 days. */
export const isDeleted = (issue: Pick<Item, "values">) => typeof issue.values["deletedAt"] === "string"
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

/**
 * What changed between two updates, in short lines: "Progress 40% → 55%", "3 more issues done",
 * "2 issues added", "Target Jan 29 → Feb 12", "Status Planned → In progress". Nothing before the first.
 */
export const updateChanges = (before: UpdateSnapshot | undefined, after: UpdateSnapshot | undefined, locale = "en-US"): ReadonlyArray<string> => {
	if (before === undefined || after === undefined) return []
	const out: Array<string> = []
	const pct = (share: number) => `${Math.round(share * 100)}%`
	if (pct(before.share) !== pct(after.share)) out.push(`Progress ${pct(before.share)} → ${pct(after.share)}`)
	const done = after.done - before.done
	if (done > 0) out.push(done === 1 ? "1 more issue done" : `${done} more issues done`)
	const added = after.issues - before.issues
	if (added > 0) out.push(added === 1 ? "1 issue added" : `${added} issues added`)
	if (added < 0) out.push(added === -1 ? "1 issue removed" : `${-added} issues removed`)
	if (before.target !== after.target) {
		const day = (iso: string | null) => (iso === null ? "none" : formatTime(`${iso.slice(0, 10)}T12:00:00.000Z`, { locale }, { month: "short", day: "numeric", timeZone: "UTC" }))
		out.push(`Target ${day(before.target)} → ${day(after.target)}`)
	}
	if (before.status !== after.status) out.push(`Status ${before.status} → ${after.status}`)
	return out
}

// --- dates in words --------------------------------------------------------------------------------

/** "Nov 23 → Dec 6" */
export const cycleDates = (cycle: Cycle, locale = "en-US") => {
	const day = (iso: string) => formatTime(`${iso}T12:00:00.000Z`, { locale }, { month: "short", day: "numeric", timeZone: "UTC" })
	return `${day(cycle.start)} → ${day(cycle.end)}`
}

/** A project's target as it was picked: "Jan 29", "May 2027", "Q4 2026", "H1 2027" or "2027". */
export const targetLabel = (project: Pick<Project, "target" | "targetPeriod">, now?: string, locale = "en-US") => {
	const year = project.target.slice(0, 4)
	const month = Number(project.target.slice(5, 7))
	switch (project.targetPeriod) {
		case "month": return formatTime(`${project.target.slice(0, 10)}T12:00:00.000Z`, { locale }, { month: "long", year: "numeric", timeZone: "UTC" })
		case "quarter": return `Q${Math.ceil(month / 3)} ${year}`
		case "half": return `H${month <= 6 ? 1 : 2} ${year}`
		case "year": return year
		default: return shortDate(project.target, now, locale)
	}
}

/** "Jan 29", or "Jan 29, 2027" in another year than `now`'s. */
export const shortDate = (iso: string, now?: string, locale = "en-US") => {
	const date = new Date(`${iso.slice(0, 10)}T12:00:00.000Z`)
	const sameYear = now === undefined || now.slice(0, 4) === iso.slice(0, 4)
	return formatTime(date, { locale }, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }), timeZone: "UTC" })
}
