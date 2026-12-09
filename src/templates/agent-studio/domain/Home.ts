import type { Arrangement } from "../../../domain/Arrangement.ts"
import { CHOSEN_STATUSES, type ChosenStatus, chosenWords, diffSize, statusOf, usageOf, type Workspace } from "./Workspace.ts"

// Home's list: every workspace the person can read, grouped by the status they see, each with its pull
// request, unread mark, cost and last activity. Filter by repository, status and who started it. Pure over
// the workspaces and this person's arrangement, so web, Native and tests group and filter the same way.

/** What a workspace shows as its status: the person's choice, or one worked out from the agent and the pull request. */
export type ShownStatus = "needs-input" | ChosenStatus

/** Home's groups, in order: each status, then the archived ones last. */
export const HOME_GROUPS = ["needs-input", ...CHOSEN_STATUSES, "archived"] as const
export type HomeGroup = (typeof HOME_GROUPS)[number]

export const groupWords: Readonly<Record<HomeGroup, string>> = { "needs-input": "Needs input", ...chosenWords, archived: "Archived" }

/**
 * The status when nobody chose one. An agent waiting is "needs input"; a merged pull request is done, and an
 * archived workspace whose pull request closed unmerged is canceled; an open one is in review; once an agent
 * has worked on it, in progress; before that, backlog.
 */
export const derivedStatus = (w: Workspace): ShownStatus => {
	const live = statusOf(w)
	const pr = w.pullRequest?.state ?? null
	if (live === "waiting" && !w.archived) return "needs-input"
	if (pr === "merged") return "done"
	if (w.archived && pr === "closed") return "canceled"
	if (pr === "open") return "in-review"
	if (w.turns.length > 0 || live === "running" || live === "setup" || pr === "draft") return "in-progress"
	return "backlog"
}

/** What the person sees: their choice, except that an agent waiting on them always shows, so a choice never hides a question. */
export const shownStatus = (w: Workspace, a: Arrangement): ShownStatus => {
	const derived = derivedStatus(w)
	if (derived === "needs-input") return derived
	const chosen = CHOSEN_STATUSES.find((s) => s === a.chosen[w.id])
	return chosen ?? derived
}

/** What the status filter asks for: the open ones, everything, or one group. */
export type HomeView = "active" | "all" | HomeGroup
export const HOME_VIEWS: ReadonlyArray<HomeView> = ["active", ...HOME_GROUPS, "all"]
export const viewWords = (view: HomeView) => (view === "active" ? "Open" : view === "all" ? "Everything" : groupWords[view])
export const isHomeView = (value: string): value is HomeView => HOME_VIEWS.some((v) => v === value)

export interface HomeFilter {
	/** a repository id, or "" for all */
	readonly repo: string
	readonly view: HomeView
	/** who started it: "me", someone's name, or "" for everyone */
	readonly person: string
}

export const noFilter: HomeFilter = { repo: "", view: "active", person: "" }

/** Who started a workspace, as the person filter knows them: "me" for this person's own. */
export const starterOf = (w: Pick<Workspace, "owner">) => w.owner ?? "me"

const passes = (w: Workspace, group: HomeGroup, f: HomeFilter) =>
	(f.repo === "" || w.repo === f.repo) &&
	(f.person === "" || starterOf(w) === f.person) &&
	(f.view === "all" || (f.view === "active" ? !w.archived : f.view === group))

export interface HomeSection {
	readonly group: HomeGroup
	readonly name: string
	readonly rows: ReadonlyArray<Workspace>
}

/** The sections for a filter: one per group with a row, in order; pinned ones first, as pinned, then newest first. */
export const homeSections = (workspaces: ReadonlyArray<Workspace>, a: Arrangement, f: HomeFilter = noFilter): ReadonlyArray<HomeSection> => {
	const rows = workspaces.flatMap((w) => {
		const group: HomeGroup = w.archived ? "archived" : shownStatus(w, a)
		return passes(w, group, f) ? [{ w, group }] : []
	})
	return HOME_GROUPS.flatMap((group) => {
		const inGroup = rows.filter((r) => r.group === group).map((r) => r.w)
		if (inGroup.length === 0) return []
		const pinned = a.pinned.flatMap((id) => inGroup.find((w) => w.id === id) ?? [])
		const rest = inGroup.filter((w) => !a.pinned.includes(w.id)).toSorted((x, y) => Date.parse(y.updatedAt) - Date.parse(x.updatedAt))
		return [{ group, name: groupWords[group], rows: [...pinned, ...rest] }]
	})
}

/** The repositories the workspaces are in, as first seen. */
export const reposIn = (workspaces: ReadonlyArray<Workspace>) => [...new Set(workspaces.map((w) => w.repo))]

/** Who started them: "me" first, then the others as first seen. */
export const startersIn = (workspaces: ReadonlyArray<Workspace>) => {
	const all = [...new Set(workspaces.map(starterOf))]
	return all.includes("me") ? ["me", ...all.filter((p) => p !== "me")] : all
}

/** Dollars as a row shows them: "$0.42", "<$0.01", or "$0". */
export const costWords = (dollars: number) => (dollars <= 0 ? "$0" : dollars < 0.01 ? "<$0.01" : `$${dollars.toFixed(2)}`)

/** The pull request as a row says it: "#512 open", or "No pull request". */
export const pullRequestWords = (w: Pick<Workspace, "pullRequest">) => (w.pullRequest === null ? "No pull request" : `#${w.pullRequest.number} ${w.pullRequest.state}`)

/** What a row shows besides its title: where, the pull request, who, the cost and the change size. */
export const homeRowFacts = (w: Workspace) => ({ cost: costWords(usageOf(w).cost), pullRequest: pullRequestWords(w), ...diffSize(w) })

/** What the picks can be asked to do: only archived ones restore, only open ones archive or mark read. */
export const homeChoices = (picked: ReadonlyArray<Workspace>) => ({
	archive: picked.some((w) => !w.archived),
	restore: picked.some((w) => w.archived),
	markRead: picked.some((w) => !w.archived && w.unread),
})
