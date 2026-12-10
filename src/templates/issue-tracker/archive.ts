import type { Item } from "../../domain/Record.ts"
import { formatCount } from "../../domain/Format.ts"
import { daysLeft, type TrashEntry } from "../../domain/Trash.ts"
import type { WorkflowState } from "../../domain/Workflow.ts"
import { ago } from "./components/ago.ts"
import { statusGlyph } from "./domain/Issue.ts"
import { isArchived, isDeleted, type Project } from "./domain/Workspace.ts"

// The Archive's lists, on both hosts: issues archived by hand (they stay until unarchived), then
// issues and projects deleted in the last 30 days. Each row says its key and when it was put away;
// the kit's Trash List adds the days left.

const at = (issue: Item, key: "archivedAt" | "deletedAt") => String(issue.values[key] ?? "")

export const archivedEntries = (putAway: ReadonlyArray<Item>, states: ReadonlyArray<WorkflowState>, now: string): ReadonlyArray<TrashEntry> =>
	putAway.filter((i) => isArchived(i) && !isDeleted(i)).map((i) => ({
		id: i.id, heading: i.title, meta: `${i.id} · archived ${ago(at(i, "archivedAt"), now)}`, glyph: statusGlyph(states, i.values["status"]), at: at(i, "archivedAt"),
	}))

export const deletedIssueEntries = (putAway: ReadonlyArray<Item>, states: ReadonlyArray<WorkflowState>): ReadonlyArray<TrashEntry> =>
	putAway.filter(isDeleted).map((i) => ({ id: i.id, heading: i.title, meta: i.id, glyph: statusGlyph(states, i.values["status"]), at: at(i, "deletedAt") }))

export const deletedProjectEntries = (projects: ReadonlyArray<Project>): ReadonlyArray<TrashEntry> =>
	projects.flatMap((p) => (p.trashed === true && p.trashedAt !== undefined
		? [{ id: p.id, heading: p.name, glyph: { _tag: "Swatch" as const, color: p.color }, at: p.trashedAt }]
		: []))

/** What a deleted issue's page says over it. */
export const deletedBanner = (issue: Item, now: string) => {
	const left = daysLeft(at(issue, "deletedAt"), now)
	return left > 0 ? `Deleted. Restore it within ${formatCount(left, "day")}, or it's gone for good.` : "Deleted. It's gone for good soon."
}
