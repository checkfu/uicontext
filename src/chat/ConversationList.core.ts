import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import type { ConversationSummary } from "../domain/Chat.ts"

// What a list of conversations shares across hosts: the requests a row makes of the app, the date
// headings the chats sit under, and the search over their titles. The browser's list is
// ./ConversationList.ts; the phone's is ../native/ConversationList.ts.

export const ConversationListEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedRename: { id: Schema.String, title: Schema.String },
	RequestedPin: { id: Schema.String, pinned: Schema.Boolean },
	/** file it under `project`, or take it out of any with null */
	RequestedMove: { id: Schema.String, project: Schema.NullOr(Schema.String) },
	RequestedShare: { id: Schema.String },
	RequestedDelete: { id: Schema.String },
})

/** What a row offers. */
export const RowAction = /* @__PURE__ */ Schema.Literals(["rename", "pin", "unpin", "share", "delete"])

const DAY = 86_400_000
const dayFormats = new Map<string, Intl.DateTimeFormat>()
/** The calendar day an instant falls on in `timeZone`, as days since the epoch. */
const dayNumber = (iso: string, timeZone: string | undefined) => {
	const key = timeZone ?? ""
	let format = dayFormats.get(key)
	if (format === undefined) {
		format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
		dayFormats.set(key, format)
	}
	return Math.floor(Date.parse(`${format.format(new Date(iso))}T00:00:00Z`) / DAY)
}

/**
 * The heading a conversation sits under: "Today", "Yesterday", "Previous 7 days", "Previous 30 days",
 * a month of this year ("October"), or an earlier year ("2025").
 */
export const dateGroupOf = (iso: string, now: string, timeZone?: string): string => {
	if (Number.isNaN(Date.parse(iso))) return "Older"
	const days = dayNumber(now, timeZone) - dayNumber(iso, timeZone)
	if (days <= 0) return "Today"
	if (days === 1) return "Yesterday"
	if (days < 7) return "Previous 7 days"
	if (days < 30) return "Previous 30 days"
	const then = new Date(iso)
	const year = (date: Date) => new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric" }).format(date)
	return year(then) === year(new Date(now))
		? new Intl.DateTimeFormat("en-US", { timeZone, month: "long" }).format(then)
		: year(then)
}

/** Conversations under their date headings, newest first, in the order the headings read. */
export const groupByDate = <T extends Pick<ConversationSummary, "updatedAt">>(conversations: ReadonlyArray<T>, now: string, timeZone?: string) => {
	const sorted = [...conversations].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
	const groups: Array<{ label: string; items: Array<T> }> = []
	for (const conversation of sorted) {
		const label = dateGroupOf(conversation.updatedAt, now, timeZone)
		const same = groups.find((group) => group.label === label)
		if (same !== undefined) same.items.push(conversation)
		else groups.push({ label, items: [conversation] })
	}
	return groups
}

/** Whether a conversation's title has every word of the query, in any case and any order. */
export const matchesQuery = (title: string, query: string) => {
	const words = query.toLocaleLowerCase().split(/\s+/u).filter((w) => w !== "")
	const haystack = title.toLocaleLowerCase()
	return words.every((word) => haystack.includes(word))
}

/** What a pick in the row menu asks of the app. */
export const conversationRequest = (conversation: Pick<ConversationSummary, "id">, value: string) => {
	if (value === "pin" || value === "unpin") return ConversationListEvents.RequestedPin({ id: conversation.id, pinned: value === "pin" })
	if (value === "share") return ConversationListEvents.RequestedShare({ id: conversation.id })
	if (value === "delete") return ConversationListEvents.RequestedDelete({ id: conversation.id })
	if (value === "move:none") return ConversationListEvents.RequestedMove({ id: conversation.id, project: null })
	if (value.startsWith("move:")) return ConversationListEvents.RequestedMove({ id: conversation.id, project: value.slice(5) })
	return undefined
}

