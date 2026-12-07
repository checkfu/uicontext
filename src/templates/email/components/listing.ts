import { Schema } from "effect"
import { inBox, type Label, matches, parseSearch, sortTime, type ThreadSummary } from "../domain/Mail.ts"
import { localDay } from "./format.ts"

// What a mailbox shows, on any host: its conversations newest first under a heading per day, the
// inbox split into Important (people) and Other, and search results grouped by where they live.

export const Split = Schema.Literals(["important", "other"])
export type Split = typeof Split.Type

/** A heading and the rows under it. */
export interface RowGroup {
	readonly key: string
	readonly label: string
	readonly rows: ReadonlyArray<ThreadSummary>
}

/** Important is mail from people; notifications, newsletters and receipts are Other. */
export const isImportant = (t: ThreadSummary) => t.kind === "person"

const bucketOf = (iso: string, now: string) => {
	const day = localDay(iso)
	const today = localDay(now)
	if (day === today) return { key: "today", label: "Today" }
	const back = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000)
	if (back === 1) return { key: "yesterday", label: "Yesterday" }
	if (back < 7) return { key: "week", label: "Previous 7 days" }
	if (day.slice(0, 7) === today.slice(0, 7)) return { key: "month", label: "Earlier this month" }
	return { key: "older", label: "Older" }
}

/** Where a search result lives, for its group. */
const whereOf = (t: ThreadSummary, now: string) =>
	t.trash ? "Trash" : t.spam ? "Spam" : inBox(t, "inbox", now) ? "Inbox" : inBox(t, "snoozed", now) ? "Snoozed" : t.sent && t.senders.length === 1 ? "Sent" : "Archived"

/** The rows of a mailbox (a system box's id or `label:<id>`) or of a search, grouped, and in one list. */
export const listMail = (
	all: ReadonlyArray<ThreadSummary>,
	options: { readonly box: string; readonly query: string | null; readonly split: Split; readonly now: string; readonly labels: ReadonlyArray<Label> },
): { readonly groups: ReadonlyArray<RowGroup>; readonly flat: ReadonlyArray<ThreadSummary> } => {
	const { box, query, now } = options
	const byTime = (a: ThreadSummary, b: ThreadSummary) => sortTime(b, now).localeCompare(sortTime(a, now))
	if (query !== null) {
		const parsed = parseSearch(query)
		const names = new Map(options.labels.map((l) => [l.id, l.name]))
		const found = all.filter((t) => matches(t, parsed, { now, labels: names, localDay })).sort(byTime)
		const order = ["Inbox", "Snoozed", "Sent", "Archived", "Spam", "Trash"]
		const groups = order.map((where) => ({ key: where, label: where, rows: found.filter((t) => whereOf(t, now) === where) })).filter((g) => g.rows.length > 0)
		return { groups, flat: groups.flatMap((g) => g.rows) }
	}
	const inThisBox = all.filter((t) => inBox(t, box, now))
	const shown = (box === "inbox" ? inThisBox.filter((t) => (options.split === "important") === isImportant(t)) : inThisBox).sort(byTime)
	const groups: Array<{ key: string; label: string; rows: Array<ThreadSummary> }> = []
	for (const t of shown) {
		const bucket = box === "snoozed" ? { key: "snoozed", label: "Coming back" } : bucketOf(sortTime(t, now), now)
		const last = groups[groups.length - 1]
		if (last?.key === bucket.key) last.rows.push(t)
		else groups.push({ ...bucket, rows: [t] })
	}
	return { groups, flat: shown }
}
