// What needs a person's attention across things that work on their own (agents, jobs, runs), with
// no host. Two snapshots in, the notices to send out: something started waiting on them, finished,
// or failed. A stop the person made isn't news, and neither is the thing they're looking at. The
// count for a tab title is what's waiting plus what they haven't seen.

export type WatchedState = "working" | "waiting" | "done" | "failed" | "idle"

export interface Watched {
	readonly id: string
	readonly title: string
	readonly state: WatchedState
	/** it did something the person hasn't seen */
	readonly unread?: boolean | undefined
	/** what it's waiting on, for the notice: "Run a database migration" */
	readonly waitingOn?: string | undefined
}

export type NoticeKind = "waiting" | "done" | "failed"

export interface Notice {
	/** the watched thing's id: a newer notice about it replaces the older one */
	readonly id: string
	readonly kind: NoticeKind
	readonly title: string
	readonly body: string
}

const bodyOf = (kind: NoticeKind, w: Watched) =>
	kind === "waiting" ? (w.waitingOn === undefined ? "Needs your answer." : `Needs your answer: ${w.waitingOn}`)
		: kind === "failed" ? "Failed." : "Finished."

/**
 * What changed for the person between two snapshots: each thing that moved into waiting or failed,
 * or from working into done. Things new in `after`, and the ids in `quiet` (the one open on
 * screen), say nothing.
 */
export const noticesBetween = (before: ReadonlyArray<Watched>, after: ReadonlyArray<Watched>, quiet: ReadonlyArray<string> = []): ReadonlyArray<Notice> => {
	const was = new Map(before.map((w) => [w.id, w]))
	const notices: Array<Notice> = []
	for (const w of after) {
		const prior = was.get(w.id)
		if (prior === undefined || quiet.includes(w.id) || prior.state === w.state) continue
		const kind: NoticeKind | null = w.state === "waiting" ? "waiting"
			: w.state === "failed" ? "failed"
			: prior.state === "working" && w.state === "done" ? "done"
				: null
		if (kind !== null) notices.push({ id: w.id, kind, title: w.title, body: bodyOf(kind, w) })
	}
	return notices
}

/** How many want the person: waiting on them, or done with something they haven't seen. */
export const attentionCount = (items: ReadonlyArray<Watched>) => items.filter((w) => w.state === "waiting" || w.unread === true).length

/** A tab title with the count before it: "(3) Agent studio". Over 99 reads "99+". */
export const titleWithCount = (title: string, count: number) => (count > 0 ? `(${count > 99 ? "99+" : count}) ${title}` : title)
