import type { Comment, CommentThread } from "../../../domain/Comment.ts"
import type { Item, Value } from "../../../domain/Record.ts"
import type { MenuEntry } from "../../../Menu.core.ts"
import { issueValues } from "../domain/IssueValues.ts"
import { IssueTrackerRoute } from "../routes.ts"

// A comment's "…" menu on both hosts: a link straight to the comment, and a new issue that starts
// from what it says and links back to the issue it was on.

export const commentMenu: ReadonlyArray<MenuEntry> = [
	{ _tag: "Item", value: "copy-link", label: "Copy link" },
	{ _tag: "Item", value: "new-issue", label: "New issue from comment" },
]

/** The comment's address: its issue's page, then `#comment-<id>`; `origin` is "" on a phone. */
export const commentLink = (origin: string, issue: string, comment: string) =>
	`${origin}${IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: issue } }))}#comment-${comment}`

export const findComment = (threads: ReadonlyArray<CommentThread>, id: string): Comment | undefined =>
	threads.flatMap((t) => t.comments).find((c) => c.id === id)

/** What a new issue starts with: the comment's first line as the title, the comment quoted, same team, related back. */
export const issueFromComment = (issue: Item, comment: Comment): { readonly title: string; readonly description: string; readonly values: Readonly<Record<string, Value>> } => {
	const first = comment.body.split("\n").map((line) => line.replace(/^[>#*\-\s]+/u, "").trim()).find((line) => line !== "") ?? ""
	const sentence = /^.+?[.!?](?=\s|$)/u.exec(first)?.[0] ?? first
	const short = first.length <= 80 ? first : sentence.length <= 80 ? sentence : `${sentence.slice(0, 79).trimEnd()}…`
	const quoted = comment.body.split("\n").map((line) => `> ${line}`).join("\n")
	const team = issueValues(issue).team
	return {
		title: short,
		description: `${quoted}\n\nFrom ${comment.actor.name}’s comment on ${issue.id}.`,
		values: { ...(team === undefined ? {} : { team }), related: [issue.id] },
	}
}
