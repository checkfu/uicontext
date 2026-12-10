import type { Item, Property } from "../../domain/Record.ts"
import { formatCount } from "../../domain/Format.ts"
import { addDays, daysBetween, defaultProjectStatuses, type Health, healthLabel, type Initiative, latestUpdate, personName, type Project, projectStatusLabel, ProjectStatus, type ProjectStatusDef } from "./domain/Workspace.ts"

// The roadmap: every project as a bar from its start to its target, under the initiative that holds it
// (or by status or lead), with a line from each project to the ones it holds up. This file is what the
// browser's page and the phone's screen share: the filters, the groups, the rows, and where each
// project will probably land when a blocker runs late. Nothing here writes.

/** `from` has to finish before `to` starts. */
export interface Dependency {
	readonly from: string
	readonly to: string
}

export const dependenciesOf = (projects: ReadonlyArray<Project>): ReadonlyArray<Dependency> =>
	projects.flatMap((p) => (p.blockedBy ?? []).map((from) => ({ from, to: p.id })))

/** Whether `to` comes after `from` through any chain of dependencies. */
const reaches = (dependencies: ReadonlyArray<Dependency>, from: string, to: string): boolean => {
	const seen = new Set<string>()
	const stack = [from]
	while (stack.length > 0) {
		const next = stack.pop() ?? ""
		if (next === to) return true
		if (seen.has(next)) continue
		seen.add(next)
		stack.push(...dependencies.filter((d) => d.from === next).map((d) => d.to))
	}
	return false
}

/** The projects that could block `project`: not itself, not one it already holds up (a loop), not one already blocking it, not a finished one. */
export const blockerChoices = (projects: ReadonlyArray<Project>, project: string): ReadonlyArray<Project> => {
	const dependencies = dependenciesOf(projects)
	const blocking = projects.find((p) => p.id === project)?.blockedBy ?? []
	return projects.filter((p) => p.id !== project && !reaches(dependencies, project, p.id) && !blocking.includes(p.id) && p.status !== "completed" && p.trashed !== true)
}

export interface Forecast {
	/** its own start, or the day after its last blocker's forecast end */
	readonly start: string
	readonly end: string
	/** days past its target it will finish because a blocker runs late; 0 on schedule */
	readonly slip: number
	/** the blockers that finish on or after the day it's meant to start */
	readonly lateBlockers: ReadonlyArray<string>
}

/** Where each project lands when a blocker's late finish pushes its start, and that its finish by the same days. A loop is cut where it closes. */
export const forecast = (projects: ReadonlyArray<Project>): ReadonlyMap<string, Forecast> => {
	const byId = new Map(projects.map((p) => [p.id, p] as const))
	const done = new Map<string, Forecast>()
	const visiting = new Set<string>()
	const land = (id: string): Forecast | undefined => {
		const known = done.get(id)
		if (known !== undefined) return known
		const project = byId.get(id)
		if (project === undefined || project.start === "" || project.target === "" || visiting.has(id)) return undefined
		visiting.add(id)
		const own = project.start.slice(0, 10)
		let start = own
		const late: Array<string> = []
		for (const blocker of project.blockedBy ?? []) {
			const lands = land(blocker)
			if (lands === undefined) continue
			const free = addDays(lands.end, 1)
			if (free > own) late.push(blocker)
			if (free > start) start = free
		}
		visiting.delete(id)
		const slip = Math.max(0, daysBetween(own, start))
		const result = { start, end: addDays(project.target, slip), slip, lateBlockers: late }
		done.set(id, result)
		return result
	}
	for (const p of projects) land(p.id)
	return done
}

/** What the forecast says of a project that slips: "Self-serve onboarding finishes 19 days late: Checkout redesign ends after it's meant to start." */
export const slipLine = (project: Project, land: Forecast, nameOf: (id: string) => string): string =>
	`${project.name} finishes ${formatCount(land.slip, "day")} late: ${land.lateBlockers.map(nameOf).join(" and ")} ${land.lateBlockers.length === 1 ? "ends" : "end"} after it's meant to start.`

// --- filters and groups -----------------------------------------------------------------------------

export const GROUPINGS = [
	{ value: "initiative", label: "Initiative" },
	{ value: "status", label: "Status" },
	{ value: "lead", label: "Lead" },
	{ value: "none", label: "None" },
] as const
export type Grouping = (typeof GROUPINGS)[number]["value"]
export const isGrouping = (value: string): value is Grouping => GROUPINGS.some((g) => g.value === value)

export const HEALTH_OPTIONS: ReadonlyArray<{ readonly value: Health | "none"; readonly label: string }> = [
	{ value: "onTrack", label: healthLabel.onTrack },
	{ value: "atRisk", label: healthLabel.atRisk },
	{ value: "offTrack", label: healthLabel.offTrack },
	{ value: "none", label: "No update yet" },
]
export const STATUS_OPTIONS = ProjectStatus.literals.map((s) => ({ value: s, label: projectStatusLabel[s] }))

export interface RoadmapFilters {
	/** "" for any */
	readonly health: string
	readonly status: string
	readonly lead: string
	readonly hideCompleted: boolean
}
export const noFilters: RoadmapFilters = { health: "", status: "", lead: "", hideCompleted: false }

export const healthKey = (project: Project): Health | "none" => latestUpdate(project)?.health ?? "none"

export const shows = (project: Project, f: RoadmapFilters): boolean =>
	project.trashed !== true
	&& (f.health === "" || healthKey(project) === f.health)
	&& (f.status === "" || project.status === f.status)
	&& (f.lead === "" || project.lead === f.lead)
	&& !(f.hideCompleted && project.status === "completed")

export interface RoadmapGroup {
	readonly id: string
	readonly name: string
	readonly projects: ReadonlyArray<Project>
	/** an initiative's target day */
	readonly target: string
}

/** The shown projects in groups: under their initiatives (a project in two sits under the first, so it's never twice), or by status or lead. */
export const groupProjects = (projects: ReadonlyArray<Project>, initiatives: ReadonlyArray<Initiative>, grouping: Grouping, leadName: (id: string) => string, statuses: ReadonlyArray<ProjectStatusDef> = defaultProjectStatuses): ReadonlyArray<RoadmapGroup> => {
	if (projects.length === 0) return []
	if (grouping === "none") return [{ id: "all", name: "", projects, target: "" }]
	if (grouping === "initiative") {
		const placed = new Set<string>()
		const held = initiatives.flatMap((i) => {
			const mine = projects.filter((p) => i.projects.includes(p.id) && !placed.has(p.id))
			for (const p of mine) placed.add(p.id)
			return mine.length === 0 ? [] : [{ id: i.id, name: i.name, projects: mine, target: i.target }]
		})
		const rest = projects.filter((p) => !placed.has(p.id))
		return rest.length === 0 ? held : [...held, { id: "none", name: "No initiative", projects: rest, target: "" }]
	}
	if (grouping === "status") {
		// a group per named status, in the workspace's order: In review sits after In progress
		const key = (p: Project) => p.statusId ?? p.status
		return statuses.flatMap((st) => {
			const mine = projects.filter((p) => key(p) === st.id)
			return mine.length === 0 ? [] : [{ id: st.id, name: st.name, projects: mine, target: "" }]
		}).concat(((rest) => (rest.length === 0 ? [] : [{ id: "other", name: "Other", projects: rest, target: "" }]))(projects.filter((p) => !statuses.some((st) => st.id === key(p)))))
	}
	return [...new Set(projects.map((p) => p.lead))].map((k) => ({ id: k, name: k === "" ? "No lead" : leadName(k), projects: projects.filter((p) => p.lead === k), target: "" }))
}

// --- rows -----------------------------------------------------------------------------------------------

export const GROUP = "group:"
export const isGroupRow = (id: string) => id.startsWith(GROUP)
export const GROUP_LOCK = "A group's bar spans its projects. Move a project instead."

export const roadmapFields = (people: ReadonlyArray<{ readonly value: string; readonly label: string }>): ReadonlyArray<Property> => [
	{ key: "start", label: "Start", kind: "date" },
	{ key: "target", label: "Target", kind: "date" },
	{ key: "lead", label: "Lead", kind: "person", options: people },
	{ key: "health", label: "Health", kind: "select", options: HEALTH_OPTIONS.map((o) => ({ value: o.value, label: o.label })) },
]

const earliest = (days: ReadonlyArray<string>) => days.filter((d) => d !== "").reduce((a, b) => (b < a ? b : a), "9999")
const latest = (days: ReadonlyArray<string>) => days.filter((d) => d !== "").reduce((a, b) => (b > a ? b : a), "")

/** The Timeline's records: a locked bar for each group, spanning its projects, and a row per project under it. */
export const roadmapRows = (groups: ReadonlyArray<RoadmapGroup>, href: (project: string) => string): ReadonlyArray<Item> =>
	groups.flatMap((g) => [
		...(g.name === "" ? [] : [{
			id: `${GROUP}${g.id}`, title: g.name, locked: GROUP_LOCK,
			values: { start: earliest(g.projects.map((p) => p.start)).replace("9999", ""), target: latest([...g.projects.map((p) => p.target), g.target]) },
		}]),
		...g.projects.map((p): Item => ({ id: p.id, title: p.name, href: href(p.id), values: { start: p.start, target: p.target, lead: p.lead, health: healthKey(p) } })),
	])

/** The lines to draw: only between rows on screen. */
export const shownDependencies = (dependencies: ReadonlyArray<Dependency>, shown: ReadonlySet<string>): ReadonlyArray<Dependency> =>
	dependencies.filter((d) => shown.has(d.from) && shown.has(d.to))

/** A bar's new dates, from one edge or the whole bar moved; null when the target would come before the start. */
export const rescheduled = (project: Project, key: string, value: string): { readonly start: string; readonly target: string } | null => {
	const next = { start: project.start.slice(0, 10), target: project.target.slice(0, 10), [key]: value.slice(0, 10) }
	return next.target < next.start ? null : { start: next.start, target: next.target }
}

/** Everything the roadmap shows for a workspace, its filters and grouping, and the range on screen. */
export const roadmapOf = (
	workspace: { readonly projects: ReadonlyArray<Project>; readonly initiatives: ReadonlyArray<Initiative>; readonly projectStatuses?: ReadonlyArray<ProjectStatusDef> },
	settings: { readonly grouping: Grouping; readonly filters: RoadmapFilters; readonly range: { readonly from: string; readonly to: string } | null },
	now: string,
	href: (project: string) => string,
) => {
	const live = workspace.projects.filter((p) => p.trashed !== true)
	const shown = live.filter((p) => shows(p, settings.filters))
	const rows = roadmapRows(groupProjects(shown, workspace.initiatives, settings.grouping, personName, workspace.projectStatuses), href)
	const from = settings.range?.from ?? addDays(now, -45)
	const to = settings.range?.to ?? addDays(now, 135)
	const lands = forecast(live)
	const nameOf = (id: string) => live.find((p) => p.id === id)?.name ?? id
	return {
		live, shown, rows, from, to,
		dependencies: shownDependencies(dependenciesOf(live), new Set(rows.map((r) => r.id))),
		milestones: shown.flatMap((p) => p.milestones.filter((m) => m.target >= from && m.target <= to).map((m) => ({ id: m.id, label: `${p.name}: ${m.name}`, date: m.target }))),
		/** what "Where it will probably land" says: a line per project a late blocker pushes */
		forecast: shown.flatMap((p) => {
			const land = lands.get(p.id)
			return land === undefined || land.slip === 0 ? [] : [{ id: p.id, text: slipLine(p, land, nameOf) }]
		}),
	}
}
