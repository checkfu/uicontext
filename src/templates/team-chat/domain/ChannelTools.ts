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

// --- AI on a canvas ---------------------------------------------------------------------------------
// The reader asks the AI to write on a canvas: what to write, and whether to read the conversation too.
// The draft is the reader's alone; nothing reaches the canvas until they edit it, pick where it goes
// and confirm, and then their own save makes the change.

/** Writing until it's all in (or stopped); a draft until it's confirmed or thrown away. */
export const CanvasDraftStatus = /* @__PURE__ */ Schema.Literals(["writing", "draft", "applied", "discarded", "failed"])
export type CanvasDraftStatus = typeof CanvasDraftStatus.Type

export const CanvasDraft = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	conversation: Schema.String,
	/** what the reader asked for */
	prompt: Schema.String,
	/** the AI read the conversation's messages too */
	fromConversation: Schema.Boolean,
	status: CanvasDraftStatus,
	/** written so far while writing, then the draft as the AI wrote it */
	text: Schema.String,
	/** ISO time it was asked for */
	at: Schema.String,
	/** for "failed": why */
	reason: Schema.optional(Schema.String),
	/** for "applied": where it went */
	note: Schema.optional(Schema.String),
})
export type CanvasDraft = typeof CanvasDraft.Type

/** Where a confirmed draft goes: over the whole canvas, or after what's there. */
export const CanvasDestination = /* @__PURE__ */ Schema.Literals(["append", "replace"])
export type CanvasDestination = typeof CanvasDestination.Type
export const canvasDestinationLabel: Readonly<Record<CanvasDestination, string>> = { append: "Add to the canvas", replace: "Replace the canvas" }

/** The most a prompt may hold. */
export const CANVAS_PROMPT_MAX = 1000

/** A short title for a draft: its prompt's first line, cut at a word. */
export const canvasDraftTitle = (prompt: string) => {
	const line = prompt.trim().split("\n")[0] ?? ""
	if (line.length <= 60) return line === "" ? "AI draft" : line
	const cut = line.slice(0, 60)
	return `${cut.slice(0, cut.lastIndexOf(" ") > 30 ? cut.lastIndexOf(" ") : 60)}…`
}

// --- AI fill of a list column -------------------------------------------------------------------------
// The reader asks the AI to fill one column (status, priority, owner or due) of a channel's list from
// what people said. It proposes a value per item, each with the messages it rests on. Nothing changes
// until the reader applies a proposal, one at a time or all at once; applying sets that one column of
// that one item and nothing else.

export const FillColumn = /* @__PURE__ */ Schema.Literals(["status", "priority", "owner", "due"])
export type FillColumn = typeof FillColumn.Type
export const fillColumns: ReadonlyArray<FillColumn> = FillColumn.literals
export const fillColumnLabel: Readonly<Record<FillColumn, string>> = { status: "Status", priority: "Priority", owner: "Owner", due: "Due" }

/** A message a proposal rests on. */
export const FillCite = /* @__PURE__ */ Schema.Struct({ message: Schema.String, conversation: Schema.String, who: Schema.String, text: Schema.String })
export type FillCite = typeof FillCite.Type

export const FillProposal = /* @__PURE__ */ Schema.Struct({
	/** the item's id */
	item: Schema.String,
	/** the column's new value: a status, a priority, a person's id or a day */
	value: Schema.String,
	/** pending until the reader applies or skips it */
	status: Schema.Literals(["pending", "applied", "skipped"]),
	cites: Schema.Array(FillCite),
})
export type FillProposal = typeof FillProposal.Type

export const ListFill = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	conversation: Schema.String,
	column: FillColumn,
	/** reading until the proposals are in; ready until every one is settled or the fill is thrown away */
	status: Schema.Literals(["reading", "ready", "done", "discarded"]),
	proposals: Schema.Array(FillProposal),
	/** how many messages it read */
	read: Schema.Number,
	at: Schema.String,
})
export type ListFill = typeof ListFill.Type

/** The item with one column set to `value`. */
export const withColumn = (item: ListItem, column: FillColumn, value: string): ListItem => {
	switch (column) {
		case "status": return { ...item, status: statuses.find((s) => s === value) ?? item.status }
		case "priority": return { ...item, priority: priorities.find((p) => p === value) ?? item.priority }
		case "owner": return { ...item, owner: value === "" ? null : value }
		case "due": return { ...item, due: /^\d{4}-\d{2}-\d{2}$/u.test(value) ? value : item.due }
	}
}

/** A column's value as the list shows it: "In progress", "P0", a name, "Dec 3"; "None" when empty. */
export const columnLabel = (column: FillColumn, value: string | null, nameOf: (id: string) => string | null): string => {
	if (value === null || value === "") return "None"
	switch (column) {
		case "status": { const status = statuses.find((x) => x === value); return status === undefined ? value : statusLabel[status] }
		case "priority": { const priority = priorities.find((x) => x === value); return priority === undefined ? value : priorityLabel[priority] }
		case "owner": return nameOf(value) ?? value
		case "due": return formatDue(value)
	}
}

/** The item's value in one column, as text. */
export const columnOf = (item: ListItem, column: FillColumn): string | null => (column === "status" ? item.status : column === "priority" ? item.priority : column === "owner" ? item.owner : item.due)

/** The proposals still waiting on the reader. */
export const pendingProposals = (fill: ListFill) => fill.proposals.filter((p) => p.status === "pending")
