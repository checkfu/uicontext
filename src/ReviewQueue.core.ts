import type { ChecksState } from "./domain/Checks.ts"

// Review Queue's core, on any host. The pull requests that concern one person, in two lists: the
// ones waiting on their review, and the ones they opened. Each list groups by where the pull request
// stands (waiting for review, changes asked, approved, draft, merged, closed), newest change first,
// and a row carries its checks and how long since it last moved. The app keeps the pull requests;
// these sort them.

export type QueueView = "review" | "created"

/** Where a pull request stands, as the queue groups it. */
export type QueueStage = "waiting" | "changes" | "approved" | "draft" | "merged" | "closed"

/** The groups, in the order they list. */
export const QUEUE_STAGES: ReadonlyArray<QueueStage> = ["waiting", "changes", "approved", "draft", "merged", "closed"]

/** One pull request in the queue. */
export interface QueueItem {
	readonly id: string
	readonly title: string
	/** "fieldwork/web" */
	readonly repository: string
	readonly number: number
	/** who opened it */
	readonly author: string
	readonly state: "draft" | "open" | "merged" | "closed"
	/** where the reviews stand on the whole: none yet, changes asked, or approved */
	readonly review?: "none" | "changes" | "approved" | undefined
	/** who is asked to review it and hasn't yet */
	readonly requested: ReadonlyArray<string>
	/** its checks on the whole */
	readonly checks?: ChecksState | undefined
	/** when it last changed (ISO) */
	readonly updated: string
	/** changed since the person last looked */
	readonly unread?: boolean | undefined
}

export const stageOf = (item: QueueItem): QueueStage =>
	item.state === "merged" ? "merged"
	: item.state === "closed" ? "closed"
	: item.state === "draft" ? "draft"
	: item.review === "changes" ? "changes"
	: item.review === "approved" ? "approved"
	: "waiting"

/** Waiting on `me`: asked to review it, still open, and not their own. */
export const awaitsReview = (item: QueueItem, me: string): boolean =>
	item.author !== me && item.requested.includes(me) && (item.state === "open" || item.state === "draft")

/** The list a view shows. */
export const queueOf = (items: ReadonlyArray<QueueItem>, me: string, view: QueueView): ReadonlyArray<QueueItem> =>
	items.filter((item) => (view === "review" ? awaitsReview(item, me) : item.author === me))

/** How many each view lists: the review count is what's waiting on `me`. */
export const queueCounts = (items: ReadonlyArray<QueueItem>, me: string): Readonly<Record<QueueView, number>> => ({
	review: queueOf(items, me, "review").length,
	created: queueOf(items, me, "created").filter((item) => item.state === "open" || item.state === "draft").length,
})

export interface QueueGroup {
	readonly stage: QueueStage
	readonly items: ReadonlyArray<QueueItem>
}

/** A view's pull requests by stage, in `QUEUE_STAGES` order, newest change first; empty stages left out. */
export const queueGroups = (items: ReadonlyArray<QueueItem>, me: string, view: QueueView): ReadonlyArray<QueueGroup> => {
	const listed = queueOf(items, me, view)
	return QUEUE_STAGES.flatMap((stage) => {
		const inStage = listed.filter((item) => stageOf(item) === stage).sort((a, b) => (a.updated === b.updated ? 0 : a.updated < b.updated ? 1 : -1))
		return inStage.length === 0 ? [] : [{ stage, items: inStage }]
	})
}

/** The rows a view draws, with folded groups' rows left out: the order keys move through. */
export const queueRows = (groups: ReadonlyArray<QueueGroup>, folded: ReadonlyArray<QueueStage>): ReadonlyArray<QueueItem> =>
	groups.flatMap((group) => (folded.includes(group.stage) ? [] : group.items))

/** The row `by` steps from `id` (or the first, when nothing is picked), staying at the ends. */
export const stepRow = (rows: ReadonlyArray<QueueItem>, id: string | null, by: 1 | -1): string | null => {
	if (rows.length === 0) return null
	const at = id === null ? -1 : rows.findIndex((row) => row.id === id)
	if (at === -1) return rows[by === 1 ? 0 : rows.length - 1]!.id
	return rows[Math.max(0, Math.min(rows.length - 1, at + by))]!.id
}

/** The checks' mark on a 16-pixel grid: a tick, a cross, or a dot while they run. */
export const CHECK_MARKS: Readonly<Record<Exclude<ChecksState, "none">, string>> = {
	passed: "M3.5 8.5l3 3 6-7",
	failed: "M4.5 4.5l7 7M11.5 4.5l-7 7",
	pending: "M8 5.75a2.25 2.25 0 1 1 0 4.5 2.25 2.25 0 1 1 0-4.5z",
}

/** A pull request's mark on a 16-pixel grid: two branches meeting. */
export const PULL_MARK = "M5 4.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z M5 11.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z M14 11.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z M3.5 6v4 M12.5 10V7a2 2 0 0 0-2-2H8.5 M10 3.5 8.5 5 10 6.5"
