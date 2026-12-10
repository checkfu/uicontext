import type { Glyph } from "./Glyph.ts"

// Trash: records someone deleted, kept for a while so they can be restored. Each remembers when it
// was deleted; after `keepDays` it's gone for good. Archived records use the same list with no
// window: they stay until someone brings them back. The rules are here; an app keeps the records.

/** How long a deleted record can be restored, unless the app says otherwise. */
export const KEEP_DAYS = 30

const DAY = 86_400_000

/**
 * Whole days left to restore a record deleted at `deletedAt`, as of `now` (ISO times): 30 right after
 * it's deleted, 1 on its last day, 0 once it's gone.
 */
export const daysLeft = (deletedAt: string, now: string, keepDays: number = KEEP_DAYS): number => {
	const passed = Date.parse(now) - Date.parse(deletedAt)
	if (Number.isNaN(passed)) return keepDays
	return Math.max(0, Math.ceil((keepDays * DAY - Math.max(0, passed)) / DAY))
}

/** What a trash list's row shows. */
export interface TrashEntry {
	readonly id: string
	/** the record's title; null reads "Untitled" */
	readonly heading: string | null
	/** a short line such as who deleted it, or its key */
	readonly meta?: string | undefined
	readonly glyph?: Glyph | undefined
	/** when it was deleted or archived, ISO */
	readonly at: string
}

/**
 * The entries still restorable as of `now`, the most recently deleted first. With `keepDays` null,
 * every entry stays (an archive).
 */
export const restorable = <E extends Pick<TrashEntry, "at">>(entries: ReadonlyArray<E>, now: string, keepDays: number | null = KEEP_DAYS): ReadonlyArray<E> =>
	entries.filter((e) => keepDays === null || daysLeft(e.at, now, keepDays) > 0).toSorted((a, b) => b.at.localeCompare(a.at))
