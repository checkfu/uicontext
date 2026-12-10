import { checksSummary } from "../../../domain/Checks.ts"
import type { QueueItem } from "../../../ReviewQueue.core.ts"
import type { PullRequestOverviewData } from "../../../PullRequestOverview.core.ts"
import { diffSize, issueUrl, ownerOf, type PullRequest, pullRequestUrl, type Reviewer, type Workspace } from "./Workspace.ts"

// The studio's pull requests as the kit's Review Queue lists them: one per workspace that opened one,
// by the workspace's id, so opening a row opens the workspace's changes.

/** Where people's reviews stand on the whole: a change asked wins over an approval. An agent's review informs; it doesn't decide. */
export const reviewOf = (reviewers: ReadonlyArray<Reviewer>): NonNullable<QueueItem["review"]> => {
	const people = reviewers.filter((r) => r.kind !== "agent")
	return people.some((r) => r.state === "changes") ? "changes" : people.some((r) => r.state === "approved") ? "approved" : "none"
}

export const queueItemsOf = (workspaces: ReadonlyArray<Workspace>, you: string): ReadonlyArray<QueueItem> =>
	workspaces.flatMap((w): ReadonlyArray<QueueItem> => {
		const pr = w.pullRequest
		if (pr === null) return []
		const reviewers = pr.reviewers ?? []
		return [{
			id: w.id,
			title: pr.title,
			repository: w.repo,
			number: pr.number,
			author: ownerOf(w, you),
			state: pr.state,
			review: reviewOf(reviewers),
			// an agent reviews when it's asked; the queue waits on people
			requested: reviewers.filter((r) => r.state === "requested" && r.kind !== "agent").map((r) => r.name),
			checks: checksSummary(pr.checks).state,
			updated: w.updatedAt,
			...(w.unread ? { unread: true } : {}),
		}]
	})

/** A workspace's pull request as the kit's Pull Request Overview reads it; `issues`: the issue tracker is connected. */
export const overviewOf = (w: Workspace, pr: PullRequest, you: string, issues: boolean): PullRequestOverviewData => {
	const size = diffSize(w)
	return {
		title: pr.title, number: pr.number, href: pullRequestUrl(w.repo, pr.number), repository: w.repo, author: ownerOf(w, you), head: w.branch, base: w.base, state: pr.state,
		additions: size.additions, deletions: size.deletions,
		reviewers: pr.reviewers ?? [], checks: pr.checks,
		// with no issue tracker connected there's no bar
		...(issues ? { issue: pr.issue == null ? null : { ...pr.issue, href: issueUrl(pr.issue.key) } } : {}),
		sync: w.conflicts.length > 0 ? { state: "conflicts", files: w.conflicts.length } : w.behind > 0 ? { state: "behind", commits: w.behind } : { state: "clean" },
	}
}
