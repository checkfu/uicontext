import { checksSummary, type ChecksState, type PullRequestCheck } from "./domain/Checks.ts"

// Pull Request Overview's core, on any host. One pull request as its review page opens on it: the
// title, who opened it and which branch goes where, the issue it closes, and three facts beside the
// description: where it stands, who reviews it (people and agents apart), and what stands between it
// and a merge (its checks, and whether the branch merges cleanly). The app keeps the pull request;
// these read it.

/** Someone asked to review it: a person by default, or a review agent. */
export interface OverviewReviewer {
	readonly name: string
	readonly kind?: "person" | "agent" | undefined
	readonly state: "requested" | "approved" | "changes" | "commented"
}

/** The issue a pull request closes, from the app's issue tracker. */
export interface LinkedIssue {
	/** "FW-431" */
	readonly key: string
	readonly title: string
	readonly href?: string | undefined
	readonly state?: "open" | "done" | "closed" | undefined
}

/** Whether the branch joins its base cleanly: `conflicts` in `files` files, or `behind` by `commits`. */
export type BranchSync =
	| { readonly state: "clean" }
	| { readonly state: "checking" }
	| { readonly state: "conflicts"; readonly files: number }
	| { readonly state: "behind"; readonly commits: number }

export interface PullRequestOverviewData {
	readonly title: string
	readonly number: number
	/** where it lives on the code host; the number links there */
	readonly href?: string | undefined
	/** "fieldwork/web" */
	readonly repository?: string | undefined
	/** who opened it */
	readonly author: string
	/** the branch with the change */
	readonly head: string
	/** the branch it merges into */
	readonly base: string
	readonly state: "draft" | "open" | "merged" | "closed"
	readonly additions?: number | undefined
	readonly deletions?: number | undefined
	/** the issue it closes; null when none is linked, left out when the app has no issues */
	readonly issue?: LinkedIssue | null | undefined
	readonly reviewers: ReadonlyArray<OverviewReviewer>
	readonly checks: ReadonlyArray<PullRequestCheck>
	readonly sync?: BranchSync | undefined
}

/** People first, then agents, each in the order asked. */
export const reviewerGroups = (reviewers: ReadonlyArray<OverviewReviewer>) => ({
	people: reviewers.filter((r) => r.kind !== "agent"),
	agents: reviewers.filter((r) => r.kind === "agent"),
})

/** How far the checks are: finished of all (skipped ones count as finished), and the state of the whole. */
export const checksProgress = (checks: ReadonlyArray<PullRequestCheck>): { readonly done: number; readonly total: number; readonly state: ChecksState } => {
	const { state, counts } = checksSummary(checks)
	return { done: checks.length - counts.pending, total: checks.length, state }
}

/** What the person can do about the linked issue, given the app's handlers. */
export const issueActions = (issue: LinkedIssue | null | undefined, can: { readonly link: boolean; readonly write: boolean; readonly unlink: boolean }): ReadonlyArray<"link" | "write" | "unlink"> =>
	issue === undefined ? []
	: issue === null ? [...(can.write ? ["write" as const] : []), ...(can.link ? ["link" as const] : [])]
	: can.unlink ? ["unlink"] : []

/** The tone a reviewer's answer reads in. */
export const REVIEWER_TONES = { requested: "neutral", approved: "success", changes: "warning", commented: "info" } as const

/** The tone the pull request's state reads in. */
export const STATE_TONES = { draft: "neutral", open: "success", merged: "accent", closed: "danger" } as const

/** The issues offered to link, as a menu lists them: key, then title. */
export const issueEntries = (issues: ReadonlyArray<LinkedIssue>) =>
	issues.map((issue) => ({ _tag: "Item" as const, value: issue.key, label: `${issue.key} ${issue.title}` }))
