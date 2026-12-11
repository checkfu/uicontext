import type { Completion } from "../../../domain/Completion.ts"
import { type Item, type Property, type SavedView, type View, type ViewInput, viewOf } from "../../../domain/Record.ts"
import { personOptions, priorityOptions } from "./Issue.ts"
import { healthColor, healthLabel, latestUpdate, type Project, projectProgress, type ProjectStatusDef, type Workspace } from "./Workspace.ts"
import type { Glyph } from "../../../domain/Glyph.ts"

// Projects as records, the same on the web and a phone: one field per property the list, the board
// and Display know (status and priority change in place; the rest on the project's page), and a
// record per project. A finished project is one whose status is of the completed kind.

const onItsPage = "Change it on the project's page."

/** The first milestone not yet past, or undefined. */
export const nextMilestone = (project: Project, now: string) => project.milestones.find((m) => m.target.slice(0, 10) >= now.slice(0, 10))

/** Past its target and not finished. */
export const isOverdue = (project: Project, now: string) => project.status !== "completed" && project.target.slice(0, 10) < now.slice(0, 10)

/** A project status's mark: a grey ring that fills as the work goes, dashed while paused. */
export const projectStatusGlyph = (statuses: ReadonlyArray<ProjectStatusDef>, status: ProjectStatusDef): Glyph => {
	const base = { _tag: "Ring" as const, color: "#8b8b94", label: status.name }
	switch (status.category) {
		case "planned": return { ...base, progress: 0 }
		case "started": {
			const started = statuses.filter((s) => s.category === "started")
			return { ...base, progress: (started.indexOf(status) + 1) / (started.length + 1) }
		}
		case "paused": return { ...base, progress: 0.5, dashed: true }
		case "completed": return { ...base, progress: 1, mark: "check" }
	}
}

export const projectFields = (workspace: Pick<Workspace, "projectStatuses" | "projectLabels">): ReadonlyArray<Property> => [
	{ key: "status", label: "Status", kind: "select", options: workspace.projectStatuses.map((st) => ({ value: st.id, label: st.name, glyph: projectStatusGlyph(workspace.projectStatuses, st) })) },
	{ key: "priority", label: "Priority", kind: "select", options: priorityOptions, empty: "No priority", emptyAs: "dash" },
	{ key: "health", label: "Health", kind: "select", empty: "No updates", readOnly: onItsPage, options: (["onTrack", "atRisk", "offTrack"] as const).map((v) => ({ value: v, label: healthLabel[v], glyph: { _tag: "Swatch" as const, color: healthColor[v] } })) },
	{ key: "lead", label: "Lead", kind: "person", readOnly: onItsPage, options: personOptions },
	{ key: "start", label: "Start", kind: "date", readOnly: onItsPage },
	{ key: "target", label: "Target", kind: "date", readOnly: onItsPage },
	{ key: "milestone", label: "Next milestone", kind: "text", readOnly: onItsPage },
	// words, so a project with no issues says so on a card too; the numeric order still sorts "9%" before "10%"
	{ key: "progress", label: "Progress", kind: "text", readOnly: onItsPage },
	{ key: "labels", label: "Labels", kind: "multiSelect", readOnly: onItsPage, options: workspace.projectLabels.labels.map((l) => ({ value: l.id, label: l.name })) },
]

/** A completed project is finished, as of the day it was marked so. */
export const projectCompletion: Completion = { key: "kind", values: ["completed"], at: "completedAt" }

/** How the list starts: every project, finished ones too, in the workspace's order; start date and labels left out. */
export const defaultProjectsView: ViewInput = { layout: "list", groupBy: "status", hidden: ["start", "labels", "milestone", "health"] }

export const projectBoardCard = [{ key: "lead", at: "corner" as const }, { key: "priority" }, { key: "health" }, { key: "target" }, { key: "milestone" }, { key: "progress" }]

/** A record per project not in the trash; `href` links each to its page. An overdue one asks for attention. */
export const projectRecords = (projects: ReadonlyArray<Project>, issues: ReadonlyArray<Item>, workspace: Pick<Workspace, "states">, now: string, href: (id: string) => string): ReadonlyArray<Item> =>
	projects.filter((p) => p.trashed !== true).map((p) => {
		const progress = projectProgress(p.id, issues, workspace.states)
		const next = nextMilestone(p, now)
		const late = isOverdue(p, now)
		return {
			id: p.id, title: p.name, href: href(p.id),
			...(p.summary === "" ? {} : { summary: p.summary }),
			...(late ? { note: "Overdue", attention: true } : {}),
			values: {
				status: p.statusId ?? p.status, kind: p.status, priority: p.priority ?? null, health: latestUpdate(p)?.health ?? null, lead: p.lead,
				start: p.start.slice(0, 10), target: p.target.slice(0, 10), completedAt: p.completedAt ?? null,
				milestone: next === undefined ? null : `◇ ${next.name}`,
				progress: progress.issues === 0 ? "No issues yet" : `${Math.round(progress.share * 100)}%`,
				labels: p.labels ?? [],
			},
		}
	})

/**
 * The saved view the projects list shows: the one `id` names, else the first. `draft` is a change not
 * saved yet, made on the view it names; it shows while that view does.
 */
export const shownProjectView = (views: ReadonlyArray<SavedView>, id: string | null, draft: { readonly view: string; readonly value: View } | null) => {
	const saved = (id === null ? undefined : views.find((v) => v.id === id)) ?? views[0]
	const view = saved !== undefined && draft?.view === saved.id ? draft.value : (saved?.view ?? viewOf(defaultProjectsView, "list"))
	return { saved, view }
}
