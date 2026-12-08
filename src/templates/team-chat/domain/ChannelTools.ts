import { Schema } from "effect"
import { Block } from "../../../Blocks.ts"
import { formatTime } from "../../../domain/Time.ts"

// What sits beside a channel's talk: its Canvas (one doc the channel writes together) and its List
// (a small tracker: tasks with a status, a priority, an owner and a due date).

/** A channel's canvas: its blocks, and who changed it last. */
export const CanvasDoc = /* @__PURE__ */ Schema.Struct({
	conversation: Schema.String,
	title: Schema.String,
	blocks: Schema.Array(Block),
	/** ISO time of the last edit */
	updatedAt: Schema.String,
	/** the name of who made it */
	updatedBy: Schema.String,
})
export type CanvasDoc = typeof CanvasDoc.Type

export const ListStatus = /* @__PURE__ */ Schema.Literals(["todo", "doing", "blocked", "done"])
export type ListStatus = typeof ListStatus.Type

export const ListPriority = /* @__PURE__ */ Schema.Literals(["p0", "p1", "p2"])
export type ListPriority = typeof ListPriority.Type

export const ListItem = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	status: ListStatus,
	priority: ListPriority,
	/** a person's id, or nobody yet */
	owner: Schema.NullOr(Schema.String),
	/** a calendar day, YYYY-MM-DD */
	due: Schema.NullOr(Schema.String),
})
export type ListItem = typeof ListItem.Type

/** A channel's list: its items in order. */
export const ChannelListDoc = /* @__PURE__ */ Schema.Struct({
	conversation: Schema.String,
	title: Schema.String,
	items: Schema.Array(ListItem),
	updatedAt: Schema.String,
})
export type ChannelListDoc = typeof ChannelListDoc.Type

export const ListView = /* @__PURE__ */ Schema.Literals(["table", "board"])
export type ListView = typeof ListView.Type

export const statuses: ReadonlyArray<ListStatus> = ListStatus.literals
export const priorities: ReadonlyArray<ListPriority> = ListPriority.literals

export const statusLabel: Readonly<Record<ListStatus, string>> = { todo: "Not started", doing: "In progress", blocked: "Blocked", done: "Done" }
export const priorityLabel: Readonly<Record<ListPriority, string>> = { p0: "P0", p1: "P1", p2: "P2" }

/** The items under each status, in the order the statuses go, every status present. */
export const groupByStatus = (items: ReadonlyArray<ListItem>): ReadonlyArray<{ readonly status: ListStatus; readonly items: ReadonlyArray<ListItem> }> =>
	statuses.map((status) => ({ status, items: items.filter((i) => i.status === status) }))

/** A new item at the end of a channel's list: not yet prioritized, owned by who added it. `n` keeps ids apart. */
export const newListItem = (conversation: string, items: ReadonlyArray<ListItem>, n: number, title: string, status: ListStatus, owner: string | null): ListItem =>
	({ id: `${conversation}-item-${items.length + 1}-${n}`, title: title.trim(), status, priority: "p2", owner, due: null })

/** The calendar day of an ISO instant, in UTC: "2026-12-03". */
export const dayOf = (iso: string) => iso.slice(0, 10)

/** Due before today, and not done. */
export const isOverdue = (item: ListItem, now: string) => item.due !== null && item.status !== "done" && item.due < dayOf(now)

/** "Dec 3" for a YYYY-MM-DD day. */
export const formatDue = (due: string) => {
	const date = new Date(`${due}T00:00:00.000Z`)
	return Number.isNaN(date.getTime()) ? due : formatTime(date, {}, { month: "short", day: "numeric", timeZone: "UTC" })
}
