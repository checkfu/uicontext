import { checksSummary } from "../../../domain/Checks.ts"
import type { QueueItem } from "../../../ReviewQueue.core.ts"
import { ownerOf, type Reviewer, type Workspace } from "./Workspace.ts"

// The studio's pull requests as the kit's Review Queue lists them: one per workspace that opened one,
// by the workspace's id, so opening a row opens the workspace's changes.

/** Where people's reviews stand on the whole: a change asked wins over an approval. An agent's review informs; it doesn't decide. */
export const reviewOf = (reviewers: ReadonlyArray<Reviewer>): QueueItem["review"] => {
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
