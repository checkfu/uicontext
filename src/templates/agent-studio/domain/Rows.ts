import { arranged, type Arrangement } from "../../../domain/Arrangement.ts"
import { arrangeWorkspaces, statusGroupName, type WorkspaceDisplay, type WorkspaceGroup, type WorkspaceRow } from "../../../WorkspaceList.core.ts"
import { workspaceHref } from "../routes.ts"
import { homeSections } from "./Home.ts"
import { chosenWord, currentCall, diffSize, statusOf, type Workspace } from "./Workspace.ts"

// The studio's workspaces as the kit's Workspace List rows and groups, the same on both hosts: each
// row says where its agent stands, and the groups follow the person's display and their own list.

/** "3m", "2h", "4d": how long ago, for a row. */
const ago = (iso: string, now: string) => {
	const ms = Math.max(0, Date.parse(now) - Date.parse(iso))
	if (ms < 60_000) return "now"
	if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m`
	if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h`
	return `${Math.floor(ms / 86_400_000)}d`
}

const doing = { read: "Reading", search: "Searching", list: "Listing", edit: "Editing", create: "Creating", delete: "Deleting", run: "Running", fetch: "Fetching", browse: "Opening", think: "Thinking", other: "Calling" } as const

/** A workspace as its list row. */
export const rowOf = (w: Workspace, now: string, chosen?: string): WorkspaceRow => {
	const status = statusOf(w)
	const call = currentCall(w)
	const failed = w.pullRequest?.checks.find((c) => c.status === "failed")
	const size = diffSize(w)
	const activity = status === "running" && call !== undefined ? `${call.label ?? doing[call.kind]} ${call.target.split("/").at(-1) ?? call.target}`
		: status === "waiting" && w.gate !== null ? `Needs you · ${w.gate.title}`
			: status === "failed" && failed !== undefined ? `${failed.name} failed`
				: status === "conflicts" ? `Conflicts with ${w.base}`
					: status === "ready" ? `Ready to merge #${w.pullRequest?.number ?? ""}`
						: status === "merged" ? `Merged #${w.pullRequest?.number ?? ""}`
							: undefined
	// the status this person chose leads the line; an agent waiting on them still says so first
	const word = status === "waiting" ? null : chosenWord(chosen)
	const line = word === null ? activity : activity === undefined ? word : `${word} · ${activity}`
	return {
		id: w.id, title: w.title, branch: w.branch, href: workspaceHref(w.id), status,
		...(line === undefined ? {} : { activity: line }),
		unread: w.unread,
		...(w.owner === undefined ? {} : { owner: w.owner }),
		...(size.additions + size.deletions > 0 ? size : {}),
		age: ago(w.updatedAt, now),
	}
}

export interface GroupsInput {
	readonly workspaces: ReadonlyArray<Workspace>
	readonly repos: ReadonlyArray<{ readonly id: string; readonly name: string }>
	readonly arrangement: Arrangement
	readonly display: WorkspaceDisplay
	/** the groups the person folded, by id; the archive starts folded */
	readonly collapsed: Readonly<Record<string, boolean>>
	readonly now: string
}

/**
 * The list's groups. By repository it's the person's own list: what they pinned, their sections, then
 * each repository's unfiled workspaces. By status it's the status the person sees, theirs when they
 * chose one (Needs input, In review, Done…). As one list it's the display's arranging. The archived
 * come last, folded until opened.
 */
export const workspaceGroups = ({ workspaces, repos, arrangement, display, collapsed, now }: GroupsInput): ReadonlyArray<WorkspaceGroup> => {
	const active = workspaces.filter((w) => !w.archived)
	const archived = workspaces.filter((w) => w.archived)
	const layout = arranged(active, arrangement)
	const row = (w: Workspace) => rowOf(w, now, arrangement.chosen[w.id])
	const repoName = (id: string) => repos.find((r) => r.id === id)?.name ?? id
	const arrangeable = (w: Workspace) => ({ ...row(w), repo: w.repo, repoName: repoName(w.repo), activeAt: w.updatedAt, createdAt: w.createdAt })
	const folded = new Set(Object.entries(collapsed).flatMap(([id, c]) => (c ? [id] : [])))
	const ordered = (list: ReadonlyArray<Workspace>) => arrangeWorkspaces(list.map(arrangeable), { grouping: "none", ordering: display.ordering }, { statusName: statusGroupName, allName: "" })[0]?.workspaces ?? []
	const archivedGroup = archived.length > 0 ? [{ id: "archived", name: "Archived", readOnly: true, collapsed: collapsed.archived ?? true, workspaces: archived.map(row) }] : []
	if (display.grouping === "status") {
		return homeSections(workspaces, arrangement, { repo: "", view: "all", person: "" }).map((section) => section.group === "archived"
			? { ...archivedGroup[0]!, workspaces: section.rows.map(row) }
			: { id: `status:${section.group}`, name: section.name, collapsed: collapsed[`status:${section.group}`] === true, readOnly: true, workspaces: ordered(section.rows) })
	}
	return display.grouping === "none"
		? [...arrangeWorkspaces(active.map(arrangeable), display, { statusName: statusGroupName, allName: "All workspaces", collapsed: folded }), ...archivedGroup]
		: [
			...(layout.pinned.length > 0 ? [{ id: "pinned", name: "Pinned", readOnly: true, collapsed: collapsed.pinned === true, workspaces: layout.pinned.map(row) }] : []),
			...layout.sections.map(({ section, items }) => ({ id: `section:${section.id}`, name: section.name, readOnly: true, collapsed: collapsed[`section:${section.id}`] === true, workspaces: ordered(items) })),
			...repos.map((repo) => ({ id: repo.id, name: repo.name, collapsed: collapsed[repo.id] === true, workspaces: ordered(layout.rest.filter((w) => w.repo === repo.id)) })),
			...archivedGroup,
		]
}
