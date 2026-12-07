import type { ThreadChange } from "../domain/Mail.ts"
import { laterPresets, laterTime } from "./format.ts"

// What a person can do to a conversation, from wherever it shows: a row's actions, the open
// conversation's menu. Each says its change, and whether the conversation leaves the box it's in.

export interface ThreadAction {
	readonly id: string
	readonly label: string
	readonly change: ThreadChange
	/** it leaves the box it's shown in, and the screen says so with Undo */
	readonly leaves: boolean
	readonly danger?: boolean
}

interface Shown {
	readonly inbox: boolean
	readonly trash: boolean
	readonly spam: boolean
	readonly starred: boolean
	/** whether it's unread; left out where a conversation is open, and so read */
	readonly unread?: boolean
}

/** Archive or back to Inbox, Delete, read, star and spam, as fit where it is. */
export const threadActions = (t: Shown): ReadonlyArray<ThreadAction> => [
	t.inbox && !t.trash && !t.spam
		? { id: "archive", label: "Archive", change: { _tag: "Archive" }, leaves: true }
		: { id: "inbox", label: "Move to Inbox", change: { _tag: "MoveToInbox" }, leaves: true },
	...(t.trash ? [] : [{ id: "trash", label: "Delete", change: { _tag: "Trash" }, leaves: true, danger: true } as const]),
	t.unread === true
		? { id: "read", label: "Mark as read", change: { _tag: "Read", on: true }, leaves: false }
		: { id: "unread", label: "Mark as unread", change: { _tag: "Read", on: false }, leaves: t.unread === undefined },
	{ id: "star", label: t.starred ? "Remove star" : "Star", change: { _tag: "Star", on: !t.starred }, leaves: false },
	...(t.spam ? [] : [{ id: "spam", label: "Report spam", change: { _tag: "Spam" }, leaves: true } as const]),
]

/** Snooze until later today, tomorrow, the weekend or next week: "Tomorrow · 8:00 AM". */
export const snoozeActions = (now: string, locale = "en-US"): ReadonlyArray<ThreadAction> =>
	laterPresets(now).map((p) => ({
		id: `snooze:${p.id}`,
		label: `${p.label} · ${laterTime(p.at, now, locale).replace(/^(Today|Tomorrow), /u, "")}`,
		change: { _tag: "Snooze", until: p.at },
		leaves: true,
	}))
