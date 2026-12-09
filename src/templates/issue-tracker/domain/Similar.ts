import type { Item } from "../../../domain/Record.ts"
import { mostAlike } from "../../../domain/Similarity.ts"
import { issueHref } from "../routes.ts"
import type { WorkflowState } from "../../../domain/Workflow.ts"
import { isArchived, isClosed } from "./Workspace.ts"

// Issues that read like one: likely duplicates while a new one is written, and on an issue's page.
// The kit ranks them (src/domain/Similarity.ts); the hosts draw them with SimilarList.

export interface SimilarIssue {
	readonly id: string
	readonly key: string
	readonly title: string
	readonly href: string
	readonly score: number
	readonly closed: boolean
}

/**
 * The issues most like `title` and `body`, leaving out `self`, its sub-issues and parent, the issue it
 * duplicates, duplicates of other issues and archived ones.
 */
export const similarIssues = (issues: ReadonlyArray<Item>, states: ReadonlyArray<WorkflowState>, title: string, body: string, self?: Item): ReadonlyArray<SimilarIssue> => {
	const near = new Set([self?.id, self?.values["parent"], self?.values["duplicateOf"]].filter((v): v is string => typeof v === "string"))
	const candidates = issues.filter((i) => !near.has(i.id) && (self === undefined || i.values["parent"] !== self.id) && typeof i.values["duplicateOf"] !== "string" && !isArchived(i))
	const byId = new Map(candidates.map((i) => [i.id, i]))
	return mostAlike(title, body, candidates.map((i) => ({ id: i.id, title: i.title }))).flatMap(({ id, score }) => {
		const issue = byId.get(id)
		return issue === undefined ? [] : [{ id, key: id, title: issue.title, href: issueHref(id), score, closed: isClosed(states, issue) }]
	})
}
