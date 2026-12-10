import type { Item, Property } from "../../../domain/Record.ts"
import { personOptions } from "./Issue.ts"
import { healthColor, healthLabel, latestUpdate, type Project, projectProgress, type Workspace } from "./Workspace.ts"

// Projects on a board, the same on the web and a phone: a column per workspace status, and a card
// with the project's health, lead, target, next milestone and how much is done. A move between
// columns changes the status; the rest is changed on the project's page.

const onItsPage = "Change it on the project's page."

/** The first milestone not yet past, or undefined. */
export const nextMilestone = (project: Project, now: string) => project.milestones.find((m) => m.target.slice(0, 10) >= now.slice(0, 10))

/** Past its target and not finished. */
export const isOverdue = (project: Project, now: string) => project.status !== "completed" && project.target.slice(0, 10) < now.slice(0, 10)

export const projectBoardFields = (workspace: Pick<Workspace, "projectStatuses">): ReadonlyArray<Property> => [
	{ key: "status", label: "Status", kind: "select", options: workspace.projectStatuses.map((st) => ({ value: st.id, label: st.name })) },
	{ key: "health", label: "Health", kind: "select", empty: "No updates", readOnly: onItsPage, options: (["onTrack", "atRisk", "offTrack"] as const).map((v) => ({ value: v, label: healthLabel[v], glyph: { _tag: "Swatch" as const, color: healthColor[v] } })) },
	{ key: "lead", label: "Lead", kind: "person", readOnly: onItsPage, options: personOptions },
	{ key: "target", label: "Target", kind: "date", readOnly: onItsPage },
	{ key: "milestone", label: "Next milestone", kind: "text", readOnly: onItsPage },
	{ key: "progress", label: "Done", kind: "text", readOnly: onItsPage },
]

export const projectBoardCard = [{ key: "lead", at: "corner" as const }, { key: "health" }, { key: "target" }, { key: "milestone" }, { key: "progress" }]

/** A card per project not in the trash; `href` links each to its page. */
export const projectBoardRecords = (projects: ReadonlyArray<Project>, issues: ReadonlyArray<Item>, workspace: Pick<Workspace, "states">, now: string, href: (id: string) => string): ReadonlyArray<Item> =>
	projects.filter((p) => p.trashed !== true).map((p) => {
		const progress = projectProgress(p.id, issues, workspace.states)
		const next = nextMilestone(p, now)
		return {
			id: p.id, title: p.name, href: href(p.id),
			...(p.summary === "" ? {} : { summary: p.summary }),
			values: {
				status: p.statusId ?? p.status, health: latestUpdate(p)?.health ?? null, lead: p.lead, target: p.target,
				milestone: next === undefined ? null : `◇ ${next.name}`,
				progress: progress.issues === 0 ? "No issues yet" : `${progress.done} of ${progress.issues} done`,
			},
		}
	})
