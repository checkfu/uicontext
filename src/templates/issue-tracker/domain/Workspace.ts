import { Query } from "effect/ui"
import { Schema } from "effect"
import type { Item } from "../../../domain/Record.ts"
import { formatTime } from "../../../domain/Time.ts"
import { issueValues } from "./IssueValues.ts"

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

export const cycleName = (cycle: Pick<Cycle, "number">) => `Cycle ${cycle.number}`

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
})
export type Project = typeof Project.Type

export const InitiativeStatus = /* @__PURE__ */ Schema.Literals(["planned", "active", "completed"])
export type InitiativeStatus = typeof InitiativeStatus.Type
export const initiativeStatusLabel: Record<InitiativeStatus, string> = { planned: "Planned", active: "Active", completed: "Completed" }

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
})
export type Initiative = typeof Initiative.Type

/** What the backend serves about the workspace beside its issues. */
export const Workspace = /* @__PURE__ */ Schema.Struct({ cycles: Schema.Array(Cycle), projects: Schema.Array(Project), initiatives: Schema.Array(Initiative) })
export type Workspace = typeof Workspace.Type

/** A project update to post. */
export const NewUpdate = /* @__PURE__ */ Schema.Struct({ project: Schema.String, health: Health, body: Schema.String })
export type NewUpdate = typeof NewUpdate.Type

export const WorkspaceTag = Query.Tag("issue-tracker/workspace")

// --- measures -------------------------------------------------------------------------------------

const DONE = new Set(["done", "canceled"])
export const isClosed = (issue: Item) => DONE.has(issueValues(issue).status ?? "")
export const isStarted = (issue: Item) => ["started", "review", "done"].includes(issueValues(issue).status ?? "")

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
export const cycleTotals = (cycle: Cycle, issues: ReadonlyArray<Item>): CycleTotals => {
	const mine = issues.filter((i) => issueValues(i).cycle === cycle.id && issueValues(i).status !== "canceled")
	const done = mine.filter((i) => issueValues(i).status === "done")
	return {
		scope: sum(mine),
		started: sum(mine.filter((i) => isStarted(i) && issueValues(i).status !== "done")),
		completed: sum(done),
		issues: mine.length,
		unfinished: mine.filter((i) => !isClosed(i)),
	}
}

const DAY = 86_400_000
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date.slice(0, 10)}T00:00:00.000Z`) + days * DAY).toISOString().slice(0, 10)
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
export const burnUp = (cycle: Cycle, issues: ReadonlyArray<Item>, now: string): ReadonlyArray<BurnUpDay> => {
	const mine = issues.filter((i) => issueValues(i).cycle === cycle.id && issueValues(i).status !== "canceled")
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
export const projectProgress = (project: string, issues: ReadonlyArray<Item>, milestone?: string) => {
	const mine = issues.filter((i) => issueValues(i).project === project && (milestone === undefined || issueValues(i).milestone === milestone) && issueValues(i).status !== "canceled")
	const done = mine.filter((i) => issueValues(i).status === "done")
	const total = sum(mine)
	return { issues: mine.length, done: done.length, share: total === 0 ? 0 : sum(done) / total }
}

/** The project's health: its latest update's, or none before the first. */
export const latestUpdate = (project: Project): ProjectUpdate | undefined => project.updates.at(-1)

const worst: ReadonlyArray<Health> = ["offTrack", "atRisk", "onTrack"]

/** An initiative's projects by their latest health, and its own: the worst of theirs. */
export const initiativeHealth = (initiative: Initiative, projects: ReadonlyArray<Project>) => {
	const mine = initiative.projects.flatMap((id) => projects.filter((p) => p.id === id))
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
export const initiativeProgress = (initiative: Initiative, issues: ReadonlyArray<Item>) => {
	const mine = issues.filter((i) => initiative.projects.includes(String(issueValues(i).project ?? "")) && issueValues(i).status !== "canceled")
	const done = mine.filter((i) => issueValues(i).status === "done")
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
