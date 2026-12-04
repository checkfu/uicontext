import { Command, Component, Mount, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../agent/Agent.ts"
import { Button } from "../../../Button.ts"
import { Checkbox } from "../../../Checkbox.ts"
import { DateTimePicker } from "../../../DateTimePicker.ts"
import { Dialog, DialogBody, DialogFooter, DialogHeader } from "../../../Dialog.ts"
import { Kbd } from "../../../Kbd.ts"
import { KeymapLegend } from "../../../kit/RecordKeys.ts"
import { Empty, Skeleton } from "../../../kit/States.ts"
import { sx } from "../../../Sx.ts"
import { showToast, ToastProvider } from "../../../Toast.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "../../../tokens.stylex.ts"
import { timeZone } from "../../shared/clock.ts"
import { frame } from "../../shared/Frame.ts"
import {
	applyChange,
	ChangeReceipt,
	changeSentence,
	count,
	Draft,
	inBox,
	type Label,
	leavesBox,
	MailTag,
	matches,
	parseSearch,
	searchOperators,
	searchWords,
	snippetOf,
	sortTime,
	systemBoxes,
	ThreadChange,
	type ThreadSummary,
	displayName,
} from "../domain/Mail.ts"
import { ReplyMode, ReplySource, replyDraft } from "../components/drafts.ts"
import { laterPresets, laterTime, listTime, localDay } from "../components/format.ts"
import { listStyle, MessageRows, type RowGroup } from "../components/MessageList.ts"
import { IconButton, MailIcon } from "../components/parts.ts"
import { SwipeRows } from "../components/SwipeRows.ts"
import { ThreadView } from "../components/ThreadView.ts"
import { ListContacts } from "../queries/ListContacts.ts"
import { ListDrafts } from "../queries/ListDrafts.ts"
import { ListLabels } from "../queries/ListLabels.ts"
import { ListOutbox } from "../queries/ListOutbox.ts"
import { ListThreads } from "../queries/ListThreads.ts"
import { href, listRoute, MailRoute, threadRoute } from "../routes.ts"
import { Mail, MailLive } from "../services/Mail.ts"
import { formatNumber } from "../../../domain/Format.ts"
import { pageKeys } from "../../../kit/PageKeys.ts"

// `/`, `/mail/:box`, `/label/:label`, `/search` and a conversation in any of them: the mailbox and
// the reader side by side, or one then the other on a phone. The inbox splits into Important
// (people) and Other (notifications, newsletters, receipts). Triage is the keyboard's: j/k move,
// Enter opens, e archives, # deletes, s stars, l labels, b snoozes, r/a/f reply, u goes back, /
// searches, x selects and z undoes. Every change shows at once, settles from the service, and
// offers Undo; archiving the open conversation opens the next one, so inbox zero is a run of `e`.

export const Split = Schema.Literals(["important", "other"])
export type Split = typeof Split.Type

const RowAction = Schema.Literals(["archive", "delete", "read", "unread", "snooze", "inbox"])

export const MailPageMessage = UiSchema.TaggedEnum({
	PickedSplit: { split: Split },
	PressedShortcut: { key: Schema.String },
	FocusedRow: { id: Schema.String },
	ToggledSelect: { id: Schema.String, on: Schema.Boolean, range: Schema.Boolean },
	ClickedStar: { id: Schema.String, on: Schema.Boolean },
	ClickedRowAction: { id: Schema.String, action: RowAction },
	SwipedRow: { id: Schema.String, action: Schema.Literals(["archive", "snooze"]) },
	ClickedBulk: { action: Schema.String },
	ClickedSelectAll: {},
	ClickedClearSelection: {},
	/** change conversations by id: what the keys, buttons, swipes and agents all ask for */
	RequestedChange: { ids: Schema.Array(Schema.String), change: ThreadChange },
	SucceededChange: { request: Schema.String, receipt: ChangeReceipt },
	FailedChange: { request: Schema.String, reason: Schema.String },
	SucceededUndo: {},
	FailedUndo: { reason: Schema.String },
	TypedSearch: { text: Schema.String },
	FocusedSearch: {},
	BlurredSearch: {},
	PressedSearchKey: { key: Schema.Literals(["ArrowDown", "ArrowUp", "Escape", "Tab"]) },
	PickedSuggestion: { token: Schema.String },
	SubmittedSearch: {},
	/** search for a query, operators and all */
	RequestedSearch: { query: Schema.String },
	ClickedClearSearch: {},
	PickedSnoozePreset: { at: Schema.String },
	ClickedCustomSnooze: {},
	PickedSnoozeTime: { value: Schema.NullOr(Schema.String), instant: Schema.NullOr(Schema.String) },
	SubmittedSnooze: {},
	ClosedSnooze: {},
	TypedLabelFilter: { text: Schema.String },
	ToggledLabel: { id: Schema.String, on: Schema.Boolean },
	SubmittedLabels: {},
	ClosedLabels: {},
	ClickedCreateLabel: {},
	SucceededCreateLabel: { label: Schema.Struct({ id: Schema.String, name: Schema.String, color: Schema.String }) },
	FailedCreateLabel: { reason: Schema.String },
	RequestedThreadAction: { action: Schema.String },
	ChangedThread: { change: ThreadChange },
	RepliedThread: { mode: ReplyMode, source: ReplySource },
	RequestedBlock: { email: Schema.String, name: Schema.String },
	SucceededBlock: { receipt: ChangeReceipt, name: Schema.String },
	UnsubscribedThread: { list: Schema.String },
	ClickedDraft: { id: Schema.String },
	ClickedCancelScheduled: { id: Schema.String },
	SucceededCancelSend: { draft: Draft },
	FailedCancelSend: { reason: Schema.String },
	ChangedTip: { tip: Schema.NullOr(Schema.String) },
	ClosedHelp: {},
})
type MailPageMessage = typeof MailPageMessage.Type

export const MailPageEvents = UiSchema.TaggedEnum({
	/** open a compose window with this draft */
	RequestedCompose: { draft: Draft, focus: Schema.Literals(["to", "body"]) },
})

// --- Commands ---------------------------------------------------------------------------------------

const reasonOf = (e: { readonly _tag: string; readonly reason?: string }) => e.reason ?? "That conversation is gone."

/** Changes conversations; the receipt is what Undo takes back. */
export class ChangeThreads extends Command.Service<ChangeThreads>()("email/ChangeThreads", {
	args: { request: Schema.String, ids: Schema.Array(Schema.String), change: ThreadChange },
	success: MailPageMessage,
	mode: "queue",
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ request, ids, change }) =>
		mail.change(ids, change).pipe(Effect.match({
			onSuccess: (receipt) => MailPageMessage.SucceededChange({ request, receipt }),
			onFailure: (e) => MailPageMessage.FailedChange({ request, reason: reasonOf(e) }),
		}))))
}

/** Takes the last change back (z). */
export class UndoLast extends Command.Service<UndoLast>()("email/UndoLast", {
	args: { receipt: Schema.String },
	success: MailPageMessage,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ receipt }) =>
		mail.undo(receipt).pipe(Effect.match({ onSuccess: () => MailPageMessage.SucceededUndo(), onFailure: (e) => MailPageMessage.FailedUndo({ reason: e.reason }) }))))
}

export class BlockSender extends Command.Service<BlockSender>()("email/BlockSender", {
	args: { email: Schema.String, name: Schema.String },
	success: MailPageMessage,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ email, name }) =>
		mail.block(email).pipe(Effect.match({
			onSuccess: (receipt) => MailPageMessage.SucceededBlock({ receipt, name }),
			onFailure: (e) => MailPageMessage.FailedChange({ request: `block:${email}`, reason: e.reason }),
		}))))
}

export class CreateLabel extends Command.Service<CreateLabel>()("email/CreateLabel", {
	args: { name: Schema.String },
	success: MailPageMessage,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ name }) =>
		mail.createLabel(name).pipe(Effect.match({ onSuccess: (label) => MailPageMessage.SucceededCreateLabel({ label }), onFailure: (e) => MailPageMessage.FailedCreateLabel({ reason: e.reason }) }))))
}

export class CancelScheduled extends Command.Service<CancelScheduled>()("email/CancelScheduled", {
	args: { id: Schema.String },
	success: MailPageMessage,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ id }) =>
		mail.cancelSend(id).pipe(Effect.match({ onSuccess: (draft) => MailPageMessage.SucceededCancelSend({ draft }), onFailure: (e) => MailPageMessage.FailedCancelSend({ reason: e.reason }) }))))
}

/** Moves focus to a row, and scrolls it into view. */
const FocusRow = Command.make("email/FocusRow", { args: { id: Schema.String } }, ({ id }) => Effect.as(Effect.sync(() => requestAnimationFrame(() => {
	const row = document.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`)
	if (row === null || row.offsetParent === null) return
	row.focus({ preventScroll: true })
	row.scrollIntoView({ block: "nearest" })
})), Component.noop))

const FocusSearch = Command.make("email/FocusSearch", {}, () => Effect.as(Effect.sync(() => {
	const field = document.querySelector<HTMLInputElement>("#mail-search")
	field?.focus()
	field?.select()
}), Component.noop))

/** Keeps typing in the field after a suggestion: the caret goes to the end, nothing selected. */
const ContinueSearch = Command.make("email/ContinueSearch", {}, () => Effect.as(Effect.sync(() => requestAnimationFrame(() => {
	const field = document.querySelector<HTMLInputElement>("#mail-search")
	if (field === null) return
	field.focus()
	field.setSelectionRange(field.value.length, field.value.length)
})), Component.noop))

const LeaveSearch = Command.make("email/LeaveSearch", {}, () => Effect.as(Effect.sync(() => {
	const field = document.querySelector<HTMLInputElement>("#mail-search")
	if (field !== null && document.activeElement === field) field.blur()
}), Component.noop))

const FocusLabelFilter = Command.make("email/FocusLabelFilter", {}, () => Effect.as(Effect.sync(() => requestAnimationFrame(() => document.querySelector<HTMLInputElement>("#label-filter")?.focus())), Component.noop))

const push = (route: MailRoute) => Router.push(MailRoute, route).pipe(Command.asNoop)

// --- the list ---------------------------------------------------------------------------------------

const LabelState = Schema.Literals(["on", "off", "mixed"])

const MailPageModel = Schema.Struct({
	split: Split,
	cursor: Schema.NullOr(Schema.String),
	selected: Schema.Array(Schema.String),
	search: Schema.String,
	suggesting: Schema.Boolean,
	suggestion: Schema.Number,
	/** changes shown before the service has them */
	pending: Schema.Array(Schema.Struct({ request: Schema.String, ids: Schema.Array(Schema.String), change: ThreadChange })),
	/** the last change, for z */
	receipt: Schema.NullOr(Schema.String),
	snoozing: Schema.NullOr(Schema.Struct({ ids: Schema.Array(Schema.String), custom: Schema.Boolean, value: Schema.NullOr(Schema.String), instant: Schema.NullOr(Schema.String) })),
	labeling: Schema.NullOr(Schema.Struct({ ids: Schema.Array(Schema.String), filter: Schema.String, states: Schema.Record(Schema.String, LabelState), initial: Schema.Record(Schema.String, LabelState), error: Schema.NullOr(Schema.String) })),
	help: Schema.Boolean,
	tip: Schema.NullOr(Schema.String),
	seq: Schema.Number,
})
type MailPageModel = typeof MailPageModel.Type

const MailPageProps = Schema.Struct({
	/** a system box's id or `label:<id>` */
	box: Schema.String,
	open: Schema.NullOr(Schema.String),
	/** the search, on the search routes */
	query: Schema.NullOr(Schema.String),
	now: Schema.String,
	/** the signature new messages start with */
	signature: Schema.NullOr(Schema.String),
})
type MailPageProps = typeof MailPageProps.Type

interface Listing {
	readonly groups: ReadonlyArray<RowGroup>
	readonly flat: ReadonlyArray<ThreadSummary>
	/** every row before the split and search, with pending changes */
	readonly all: ReadonlyArray<ThreadSummary>
}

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

const isImportant = (t: ThreadSummary) => t.kind === "person"

const listingOf = (model: MailPageModel, props: MailPageProps, threads: ReadonlyArray<ThreadSummary>, labels: ReadonlyArray<Label>): Listing => {
	const { now, box, query } = props
	const all = threads.map((t) => model.pending.reduce((acc, p) => (p.ids.includes(acc.id) ? applyChange(acc, p.change) : acc), t))
	const byTime = (a: ThreadSummary, b: ThreadSummary) => sortTime(b, now).localeCompare(sortTime(a, now))
	if (query !== null) {
		const parsed = parseSearch(query)
		const names = new Map(labels.map((l) => [l.id, l.name]))
		const found = all.filter((t) => matches(t, parsed, { now, labels: names, localDay })).sort(byTime)
		const order = ["Inbox", "Snoozed", "Sent", "Archived", "Spam", "Trash"]
		const groups = order.map((where) => ({ key: where, label: where, rows: found.filter((t) => whereOf(t, now) === where) })).filter((g) => g.rows.length > 0)
		return { groups, flat: groups.flatMap((g) => g.rows), all }
	}
	const inThisBox = all.filter((t) => inBox(t, box, now))
	const shown = (box === "inbox" ? inThisBox.filter((t) => (model.split === "important") === isImportant(t)) : inThisBox).sort(byTime)
	const groups: Array<{ key: string; label: string; rows: Array<ThreadSummary> }> = []
	for (const t of shown) {
		const bucket = box === "snoozed" ? { key: "snoozed", label: "Coming back" } : bucketOf(sortTime(t, now), now)
		const last = groups[groups.length - 1]
		if (last?.key === bucket.key) last.rows.push(t)
		else groups.push({ ...bucket, rows: [t] })
	}
	return { groups, flat: shown, all }
}

/** Which conversations an action is about: the selection, else the open one, else the cursor's. */
const targetsOf = (model: MailPageModel, props: MailPageProps, flat: ReadonlyArray<ThreadSummary>) => {
	if (model.selected.length > 0) return model.selected
	const one = props.open ?? model.cursor ?? flat[0]?.id
	return one === undefined || one === null ? [] : [one]
}

/** The conversation to show after `gone` leave the list: the next one down, or the one above. */
const nextAfter = (flat: ReadonlyArray<ThreadSummary>, from: string, gone: ReadonlyArray<string>) => {
	const index = flat.findIndex((t) => t.id === from)
	if (index < 0) return null
	return flat.slice(index + 1).find((t) => !gone.includes(t.id))?.id ?? [...flat.slice(0, index)].reverse().find((t) => !gone.includes(t.id))?.id ?? null
}

const boxLabel = (box: string, labels: ReadonlyArray<Label>) =>
	box.startsWith("label:") ? labels.find((l) => l.id === box.slice(6))?.name ?? "Label" : systemBoxes.find((b) => b.id === box)?.label ?? "Mail"

const empties: Record<string, { readonly title: string; readonly hint: string }> = {
	starred: { title: "No starred conversations", hint: "Star what you need to come back to. Press s on any conversation." },
	snoozed: { title: "Nothing snoozed", hint: "Snooze a conversation to have it come back when you can deal with it. Press b." },
	sent: { title: "Nothing sent yet", hint: "Messages you send show here." },
	all: { title: "No mail", hint: "Everything but spam and trash shows here." },
	spam: { title: "No spam", hint: "Mail that looks like spam lands here. Nice and quiet." },
	trash: { title: "Trash is empty", hint: "Deleted conversations wait here for 30 days." },
}

const MailAgent = Agent.contract({
	component: "MailPage",
	message: MailPageMessage,
	id: () => "email-mailbox",
	label: (_model: MailPageModel, props: MailPageProps) => (props.query !== null ? `Search: ${props.query}` : `Mailbox: ${props.box}`),
	snapshot: {
		schema: Schema.Struct({ box: Schema.String, open: Schema.NullOr(Schema.String), query: Schema.NullOr(Schema.String), split: Schema.String, selected: Schema.Array(Schema.String) }),
		from: (model, props) => ({ box: props.box, open: props.open, query: props.query, split: model.split, selected: model.selected }),
	},
	actions: {
		RequestedChange: { description: "Change conversations by id: Archive, MoveToInbox, Trash, Spam, Star { on }, Read { on }, Label { label, on }, Labels { add, remove }, or Snooze { until: ISO time }. Each can be undone." },
		RequestedSearch: { description: "Search mail. Operators: from:, to:, has:attachment, is:unread, is:starred, before:YYYY-MM-DD, after:YYYY-MM-DD, in:inbox|sent|spam|trash|anywhere, label:name" },
		PickedSplit: { description: "Show the inbox's Important (people) or Other (notifications, newsletters, receipts) conversations" },
	},
})

const MailPageDef = Html.component({
	name: "MailPage",
	props: MailPageProps,
	model: MailPageModel,
	message: MailPageMessage,
	events: MailPageEvents,
	queries: {
		threads: { query: ListThreads, args: () => ({}) },
		labels: { query: ListLabels, args: () => ({}) },
		drafts: { query: ListDrafts, args: () => ({}) },
		outbox: { query: ListOutbox, args: () => ({}) },
		contacts: { query: ListContacts, args: () => ({}) },
	},
	reads: { toast: { owner: ToastProvider, optional: true } },
	restore: (model) => ({ ...model, pending: [], snoozing: null, labeling: null, help: false, tip: null, suggesting: false }),
})

/** What the helpers below read: the Model, the props and the lists. */
interface State {
	readonly model: MailPageModel
	readonly props: MailPageProps
	readonly queries: {
		readonly threads: AsyncResult.AsyncResult<ReadonlyArray<ThreadSummary>, unknown>
		readonly labels: AsyncResult.AsyncResult<ReadonlyArray<Label>, unknown>
		readonly contacts: AsyncResult.AsyncResult<ReadonlyArray<{ readonly name: string; readonly email: string }>, unknown>
	}
}

const listing = ($: State) => listingOf($.model, $.props, AsyncResult.getOrElse($.queries.threads, () => []), AsyncResult.getOrElse($.queries.labels, () => []))

/** A fresh draft id: the page's time and a counter, so no two windows share one. */
const draftId = ($: State) => `draft-${Date.parse($.props.now).toString(36)}-${$.model.seq}`

const compose = (draft: Draft, focus: "to" | "body") => MailPageDef.update(($) =>
	$.evolve({ seq: (n) => n + 1 }).emit(MailPageEvents.RequestedCompose({ draft, focus })))

/**
 * Applies a change at once, sends it, and moves on when the open conversation leaves the list:
 * archiving what you're reading opens the next one, so the inbox empties one key at a time.
 * `close` also closes the picker the change came from.
 */
const changeThreads = (ids: ReadonlyArray<string>, c: ThreadChange, close: "snooze" | "labels" | "none" = "none") => MailPageDef.update(($) => {
	if (ids.length === 0) return $.model
	const request = `r${$.model.seq}`
	const { flat } = listing($)
	const leaving = $.props.query === null && leavesBox(c, $.props.box)
	const open = $.props.open
	const moved = $.evolve({
		pending: (p) => [...p, { request, ids, change: c }],
		seq: (n) => n + 1,
		selected: (s) => (leaving || c._tag === "Read" ? s.filter((x) => !ids.includes(x)) : s),
		snoozing: (s) => (close === "snooze" ? null : s),
		labeling: (l) => (close === "labels" ? null : l),
	}).run(ChangeThreads.make({ request, ids, change: c }).pipe(Command.afterRefetch("3 seconds")))
	if (open !== null && ids.includes(open) && (leaving || (c._tag === "Read" && !c.on))) {
		const next = c._tag === "Read" ? null : nextAfter(flat, open, ids)
		return moved.evolve({ cursor: next ?? open })
			.run(push(next === null ? listRoute($.props.box, $.props.query) : threadRoute($.props.box, next, $.props.query)))
			.run(FocusRow.make({ id: next ?? open }))
	}
	const cursor = $.model.cursor
	if (cursor !== null && ids.includes(cursor) && leaving) {
		const next = nextAfter(flat, cursor, ids)
		return next === null ? moved : moved.evolve({ cursor: next }).run(FocusRow.make({ id: next }))
	}
	return moved
})

const rowAction = (ids: ReadonlyArray<string>, action: typeof RowAction.Type) => {
	switch (action) {
		case "archive": return changeThreads(ids, { _tag: "Archive" })
		case "delete": return changeThreads(ids, { _tag: "Trash" })
		case "read": return changeThreads(ids, { _tag: "Read", on: true })
		case "unread": return changeThreads(ids, { _tag: "Read", on: false })
		case "inbox": return changeThreads(ids, { _tag: "MoveToInbox" })
		case "snooze": return openSnooze(ids)
	}
}

const openSnooze = (ids: ReadonlyArray<string>) => MailPageDef.update(($) =>
	ids.length === 0 ? $.model : $.evolve({ snoozing: { ids, custom: false, value: null, instant: null } }))

const openLabels = (ids: ReadonlyArray<string>) => MailPageDef.update(($) => {
	if (ids.length === 0) return $.model
	const labels = AsyncResult.getOrElse($.queries.labels, () => [])
	const rows = listing($).all.filter((t) => ids.includes(t.id))
	const states = Object.fromEntries(labels.map((l) => {
		const n = rows.filter((t) => t.labels.includes(l.id)).length
		return [l.id, n === 0 ? "off" : n === rows.length ? "on" : "mixed"] as const
	}))
	return $.evolve({ labeling: { ids, filter: "", states, initial: states, error: null } }).run(FocusLabelFilter.make())
})

/** j/k: in the reader, the next conversation opens; in the list, the cursor moves. */
const step = (by: 1 | -1) => MailPageDef.update(($) => {
	const { flat } = listing($)
	if (flat.length === 0) return $.model
	const from = $.props.open ?? $.model.cursor
	const index = from === null ? -1 : flat.findIndex((t) => t.id === from)
	const next = flat[index < 0 ? (by === 1 ? 0 : flat.length - 1) : Math.max(0, Math.min(flat.length - 1, index + by))]!
	if ($.props.open !== null) {
		return next.id === $.props.open ? $.model : $.evolve({ cursor: next.id }).run(push(threadRoute($.props.box, next.id, $.props.query))).run(FocusRow.make({ id: next.id }))
	}
	return $.evolve({ cursor: next.id }).run(FocusRow.make({ id: next.id }))
})

const search = (query: string) => MailPageDef.update(($) => {
	const q = query.trim()
	return $.evolve({ search: q, suggesting: false, suggestion: -1, selected: [] }).run(push(q === "" ? listRoute($.props.box, null) : MailRoute.Search({ search: { q } })))
})

const pickSuggestion = (token: string) => MailPageDef.update(($) => {
	const text = $.model.search.replace(/\S*$/u, "")
	return $.evolve({ search: `${text}${token}${token.endsWith(":") ? "" : " "}`, suggestion: -1, suggesting: true }).run(ContinueSearch.make())
})

const undoLast = MailPageDef.update(($) => ($.model.receipt === null
	? $.evolve({ seq: (n) => n + 1 }).send(ToastProvider, showToast({ id: `nothing:${$.model.seq}`, title: "Nothing to undo" }))
	: $.run(UndoLast.make({ receipt: $.model.receipt }))))

const reply = (key: "r" | "a" | "f") => MailPageDef.update(($) => {
	const id = $.props.open ?? $.model.cursor
	const t = listing($).all.find((x) => x.id === id)
	if (t === undefined) return $.model
	const source = { thread: t.id, subject: t.subject, from: t.last.from, to: t.last.to, cc: t.last.cc, at: t.last.at, body: t.last.body }
	return $.combine(compose(replyDraft(key === "r" ? "reply" : key === "a" ? "replyAll" : "forward", source, draftId($), $.props.now, $.props.signature), "body"))
})

const shortcut = (key: string) => MailPageDef.update(($) => {
	const { flat, all } = listing($)
	const targets = targetsOf($.model, $.props, flat)
	const away = $.props.box === "trash" || $.props.box === "spam"
	switch (key) {
		case "j": case "ArrowDown": return $.combine(step(1))
		case "k": case "ArrowUp": return $.combine(step(-1))
		case "o": {
			const id = $.model.cursor ?? flat[0]?.id
			return id === undefined ? $.model : $.run(push(threadRoute($.props.box, id, $.props.query)))
		}
		case "e": return $.combine(changeThreads(targets, away ? { _tag: "MoveToInbox" } : { _tag: "Archive" }))
		case "#": return $.props.box === "trash" ? $.model : $.combine(changeThreads(targets, { _tag: "Trash" }))
		case "!": return $.props.box === "spam" ? $.model : $.combine(changeThreads(targets, { _tag: "Spam" }))
		case "s": return $.combine(changeThreads(targets, { _tag: "Star", on: !all.filter((t) => targets.includes(t.id)).every((t) => t.starred) }))
		case "U": return $.combine(changeThreads(targets, { _tag: "Read", on: false }))
		case "I": return $.combine(changeThreads(targets, { _tag: "Read", on: true }))
		case "l": return $.combine(openLabels(targets))
		case "b": return away ? $.model : $.combine(openSnooze(targets))
		case "r": case "a": case "f": return $.combine(reply(key))
		case "u": return $.props.open === null ? $.model : $.evolve({ cursor: $.props.open }).run(push(listRoute($.props.box, $.props.query))).run(FocusRow.make({ id: $.props.open }))
		case "/": return $.run(FocusSearch.make())
		case "z": return $.combine(undoLast)
		case "x": {
			const id = $.model.cursor ?? $.props.open
			return id === null ? $.model : $.evolve({ selected: (s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) })
		}
		case "?": return $.evolve({ help: (v) => !v })
		case "Escape": return $.evolve({ selected: [] })
		default: return $.model
	}
})

export const MailPageNoDeps = MailPageDef.make({
	init: ($) => ({ split: "important", cursor: null, selected: [], search: $.props.query ?? "", suggesting: false, suggestion: -1, pending: [], receipt: null,
		snoozing: null, labeling: null, help: false, tip: null, seq: 0 }),
	subscriptions: ($) => [
		MailAgent($),
		pageKeys("Mail", ["j", "k", "o", "e", "#", "!", "s", "l", "b", "r", "a", "f", "u", "/", "z", "x", "U", "I", "?", "Escape"]
			.filter((key) => key !== "Escape" || $.model.selected.length > 0)
			.map((key) => ({ key, message: MailPageMessage.PressedShortcut({ key }) }))),
	],
	update: {
		PickedSplit: ($, { split }) => $.evolve({ split, selected: [], cursor: null }),
		FocusedRow: ($, { id }) => (id === $.model.cursor ? $.model : $.evolve({ cursor: id })),
		ToggledSelect: ($, { id, on, range }) => {
			if (!range || $.model.cursor === null) return $.evolve({ selected: (s) => (on ? [...s, id] : s.filter((x) => x !== id)), cursor: id })
			const { flat } = listing($)
			const a = flat.findIndex((t) => t.id === $.model.cursor)
			const b = flat.findIndex((t) => t.id === id)
			const span = flat.slice(Math.min(a, b), Math.max(a, b) + 1).map((t) => t.id)
			return $.evolve({ selected: (s) => [...new Set([...s, ...span])], cursor: id })
		},
		ClickedStar: ($, { id, on }) => $.combine(changeThreads([id], { _tag: "Star", on })),
		ClickedRowAction: ($, { id, action }) => $.combine(rowAction([id], action)),
		SwipedRow: ($, { id, action }) => $.combine(action === "archive" ? changeThreads([id], { _tag: "Archive" }) : openSnooze([id])),
		ClickedBulk: ($, { action }) => {
			const ids = $.model.selected
			if (action === "label") return $.combine(openLabels(ids))
			if (action === "spam") return $.combine(changeThreads(ids, { _tag: "Spam" }))
			return Schema.is(RowAction)(action) ? $.combine(rowAction(ids, action)) : $.model
		},
		ClickedSelectAll: ($) => $.evolve({ selected: listing($).flat.map((t) => t.id) }),
		ClickedClearSelection: ($) => $.evolve({ selected: [] }),
		RequestedChange: ($, { ids, change }) => $.combine(changeThreads(ids, change)),
		SucceededChange: ($, { request, receipt }) => {
			const labels = AsyncResult.getOrElse($.queries.labels, () => [])
			// a star and a read are their own undo; the rest say what happened and offer Undo
			const quiet = receipt.change._tag === "Star" || (receipt.change._tag === "Read" && receipt.change.on)
			const settled = $.evolve({ pending: (p) => p.filter((x) => x.request !== request), receipt: receipt.id })
			return quiet ? settled : settled.send(ToastProvider, showToast({
				id: `change:${receipt.id}`,
				title: changeSentence(receipt.change, receipt.count, (id) => labels.find((l) => l.id === id)?.name ?? "a label", (iso) => laterTime(iso, $.props.now)),
			}))
		},
		FailedChange: ($, { request, reason }) => $.evolve({ pending: (p) => p.filter((x) => x.request !== request), seq: (n) => n + 1 })
			.send(ToastProvider, showToast({ id: `failed:${$.model.seq}`, title: "Couldn’t make that change", description: reason, variant: "danger" })),
		SucceededUndo: ($) => $.evolve({ receipt: null, seq: (n) => n + 1 }).send(ToastProvider, showToast({ id: `undone:${$.model.seq}`, title: "Undone" })),
		FailedUndo: ($, { reason }) => $.evolve({ receipt: null, seq: (n) => n + 1 })
			.send(ToastProvider, showToast({ id: `undo-failed:${$.model.seq}`, title: "Couldn’t undo", description: reason, variant: "danger" })),
		PressedShortcut: ($, { key }) => $.combine(shortcut(key)),
		TypedSearch: ($, { text }) => $.evolve({ search: text, suggesting: true, suggestion: -1 }),
		FocusedSearch: ($) => $.evolve({ suggesting: true, suggestion: -1 }),
		BlurredSearch: ($) => $.evolve({ suggesting: false }),
		PressedSearchKey: ($, { key }) => {
			const options = suggestionsOf($.model.search, $)
			const n = options.length
			// Escape closes the suggestions, then leaves the field for the list, keeping what was typed
			if (key === "Escape") return $.model.suggesting && n > 0 ? $.evolve({ suggesting: false }) : $.evolve({ suggesting: false }).run(LeaveSearch.make())
			if (n === 0) return $.model
			if (key === "Tab") return $.model.suggestion < 0 ? $.model : $.combine(pickSuggestion(options[$.model.suggestion]!.token))
			const at = $.model.suggestion
			// -1 is the field itself: down from the last option or up from the first goes back to it
			const next = key === "ArrowDown" ? (at + 1 >= n ? -1 : at + 1) : (at - 1 < -1 ? n - 1 : at - 1)
			return $.evolve({ suggesting: true, suggestion: next })
		},
		PickedSuggestion: ($, { token }) => $.combine(pickSuggestion(token)),
		SubmittedSearch: ($) => {
			const options = suggestionsOf($.model.search, $)
			const picked = $.model.suggesting && $.model.suggestion >= 0 ? options[$.model.suggestion] : undefined
			return $.combine(picked !== undefined ? pickSuggestion(picked.token) : search($.model.search))
		},
		RequestedSearch: ($, { query }) => $.combine(search(query)),
		ClickedClearSearch: ($) => $.evolve({ search: "", suggesting: false }).run(push(listRoute($.props.box, null))),
		PickedSnoozePreset: ($, { at }) => $.combine(changeThreads($.model.snoozing?.ids ?? [], { _tag: "Snooze", until: at }, "snooze")),
		ClickedCustomSnooze: ($) => $.evolve({ snoozing: (s) => (s === null ? null : { ...s, custom: true }) }),
		PickedSnoozeTime: ($, { value, instant }) => $.evolve({ snoozing: (s) => (s === null ? null : { ...s, value, instant }) }),
		SubmittedSnooze: ($) => {
			const s = $.model.snoozing
			if (s === null || s.instant === null || s.instant <= $.props.now) return $.model
			return $.combine(changeThreads(s.ids, { _tag: "Snooze", until: s.instant }, "snooze"))
		},
		ClosedSnooze: ($) => $.evolve({ snoozing: null }),
		TypedLabelFilter: ($, { text }) => $.evolve({ labeling: (l) => (l === null ? null : { ...l, filter: text, error: null }) }),
		ToggledLabel: ($, { id, on }) => $.evolve({ labeling: (l) => (l === null ? null : { ...l, states: { ...l.states, [id]: on ? "on" : "off" } }) }),
		SubmittedLabels: ($) => {
			const l = $.model.labeling
			if (l === null) return $.model
			const typed = l.filter.trim()
			const labels = AsyncResult.getOrElse($.queries.labels, () => [])
			const shown = labels.filter((x) => x.name.toLowerCase().includes(typed.toLowerCase()))
			// Enter on a name no label has makes that label
			if (typed !== "" && shown.length === 0) return $.run(CreateLabel.make({ name: typed }))
			// Enter on a filtered list, with nothing ticked yet, applies the first label it shows
			const untouched = Object.entries(l.states).every(([id, state]) => l.initial[id] === state)
			if (typed !== "" && untouched && shown[0] !== undefined && l.states[shown[0].id] !== "on") {
				return $.combine(changeThreads(l.ids, { _tag: "Labels", add: [shown[0].id], remove: [] }, "labels"))
			}
			const add = Object.entries(l.states).filter(([id, s]) => s === "on" && l.initial[id] !== "on").map(([id]) => id)
			const remove = Object.entries(l.states).filter(([id, s]) => s === "off" && l.initial[id] !== "off").map(([id]) => id)
			return add.length === 0 && remove.length === 0 ? $.evolve({ labeling: null }) : $.combine(changeThreads(l.ids, { _tag: "Labels", add, remove }, "labels"))
		},
		ClosedLabels: ($) => $.evolve({ labeling: null }),
		ClickedCreateLabel: ($) => {
			const typed = $.model.labeling?.filter.trim() ?? ""
			return typed === "" ? $.model : $.run(CreateLabel.make({ name: typed }))
		},
		SucceededCreateLabel: ($, { label }) => $.evolve({
			labeling: (l) => (l === null ? null : { ...l, filter: "", states: { ...l.states, [label.id]: "on" }, initial: { ...l.initial, [label.id]: "off" } }),
		}).run(FocusLabelFilter.make()),
		FailedCreateLabel: ($, { reason }) => $.evolve({ labeling: (l) => (l === null ? null : { ...l, error: reason }) }),
		RequestedThreadAction: ($, { action }) => {
			const open = $.props.open
			if (open === null) return $.model
			switch (action) {
				case "next": return $.combine(step(1))
				case "previous": return $.combine(step(-1))
				case "label": return $.combine(openLabels([open]))
				case "spam": return $.combine(changeThreads([open], { _tag: "Spam" }))
				default: return Schema.is(RowAction)(action) ? $.combine(rowAction([open], action)) : $.model
			}
		},
		ChangedThread: ($, { change }) => ($.props.open === null ? $.model : $.combine(changeThreads([$.props.open], change))),
		RepliedThread: ($, { mode, source }) => $.combine(compose(replyDraft(mode, source, draftId($), $.props.now, $.props.signature), "body")),
		RequestedBlock: ($, { email, name }) => $.run(BlockSender.make({ email, name }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededBlock: ($, { receipt, name }) => {
			const open = $.props.open
			const next = open === null ? null : nextAfter(listing($).flat, open, [open])
			return $.evolve({ receipt: receipt.id })
				.send(ToastProvider, showToast({ id: `change:${receipt.id}`, title: `Blocked ${name}`, description: "Their mail goes to Spam." }))
				.run(push(next === null ? listRoute($.props.box, $.props.query) : threadRoute($.props.box, next, $.props.query)))
		},
		UnsubscribedThread: ($, { list }) => $.evolve({ seq: (n) => n + 1 })
			.send(ToastProvider, showToast({ id: `unsubscribed:${$.model.seq}`, title: `Unsubscribed from ${list}`, variant: "success" })),
		ClickedDraft: ($, { id }) => {
			const draft = AsyncResult.getOrElse($.queries.drafts, () => []).find((d) => d.id === id)
			return draft === undefined ? $.model : $.emit(MailPageEvents.RequestedCompose({ draft, focus: "body" }))
		},
		ClickedCancelScheduled: ($, { id }) => $.run(CancelScheduled.make({ id })),
		SucceededCancelSend: ($, { draft }) => $.evolve({ seq: (n) => n + 1 })
			.send(ToastProvider, showToast({ id: `unscheduled:${$.model.seq}`, title: "Send canceled", description: "It’s a draft again." }))
			.emit(MailPageEvents.RequestedCompose({ draft, focus: "body" })),
		FailedCancelSend: ($, { reason }) => $.evolve({ seq: (n) => n + 1 })
			.send(ToastProvider, showToast({ id: `cancel-failed:${$.model.seq}`, title: "Couldn’t cancel", description: reason, variant: "danger" })),
		ChangedTip: ($, { tip }) => $.evolve({ tip }),
		ClosedHelp: ($) => $.evolve({ help: false }),
	},
	view: (h, model) => MailView(h, model),
})

// --- search suggestions ----------------------------------------------------------------------------

interface Suggestion { readonly token: string; readonly hint: string }

/** What the search field offers for the word being typed: operators, then people, labels or mailboxes for one. */
function suggestionsOf(text: string, $: Pick<State, "queries">): ReadonlyArray<Suggestion> {
	const token = /\S*$/u.exec(text)?.[0] ?? ""
	const lower = token.toLowerCase()
	const colon = lower.indexOf(":")
	if (colon > 0) {
		const key = lower.slice(0, colon)
		const value = lower.slice(colon + 1)
		if (key === "from" || key === "to") {
			return AsyncResult.getOrElse($.queries.contacts, () => [])
				.filter((c) => (value === "" || c.name.toLowerCase().includes(value) || c.email.toLowerCase().includes(value)) && c.email.toLowerCase() !== value)
				.slice(0, 6).map((c) => ({ token: `${key}:${c.email}`, hint: c.name }))
		}
		if (key === "label") return AsyncResult.getOrElse($.queries.labels, () => []).filter((l) => l.name.toLowerCase().startsWith(value) && l.name.toLowerCase() !== value).map((l) => ({ token: `label:${l.name.toLowerCase().replace(/\s+/gu, "-")}`, hint: "Label" }))
		if (key === "in") return ["inbox", "sent", "snoozed", "starred", "archive", "spam", "trash", "anywhere"].filter((b) => b.startsWith(value) && b !== value).map((b) => ({ token: `in:${b}`, hint: "Mailbox" }))
		if (key === "is") return ["unread", "read", "starred", "snoozed"].filter((b) => b.startsWith(value) && b !== value).map((b) => ({ token: `is:${b}`, hint: "" }))
		if (key === "has") return "attachment".startsWith(value) && value !== "attachment" ? [{ token: "has:attachment", hint: "Has files attached" }] : []
		return []
	}
	return searchOperators.filter((o) => lower === "" || (o.token.startsWith(lower) && o.token !== lower)).map((o) => ({ token: o.token, hint: o.hint }))
}

// --- view -------------------------------------------------------------------------------------------

// the mailbox is one pane below this width: the list, or the conversation
const narrow = "@container mailbox (max-width: 680px)"
const styles = stylex.create({
	split: { display: "flex", flexGrow: 1, minHeight: 0, minWidth: 0, containerName: "mailbox", containerType: "inline-size" },
	listPane: { containerName: "mail-list", containerType: "inline-size", display: "flex", flexDirection: "column", width: { default: "clamp(300px, 38%, 460px)", [narrow]: "100%" }, flexShrink: 0, minHeight: 0,
		backgroundColor: color.panel, borderInlineEndWidth: { default: 1, [narrow]: 0 }, borderInlineEndStyle: "solid", borderInlineEndColor: color.line },
	hideNarrow: { display: { default: "flex", [narrow]: "none" } },
	readPane: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, backgroundColor: color.app },
	head: { display: "grid", gap: space.sm, flexShrink: 0, paddingTop: space.md, paddingInline: space.lg, paddingBottom: space.sm,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	searchForm: { position: "relative" },
	searchField: { display: "flex", alignItems: "center", gap: space.sm, height: `calc(${density.control} + 4px)`, paddingInline: space.md, borderRadius: corner.control, color: color.muted,
		backgroundColor: color.raised, boxShadow: { default: `inset 0 0 0 ${stroke.hairline} ${color.line}`, ":focus-within": `inset 0 0 0 ${stroke.hairline} ${color.focusRing}` } },
	searchInput: { flexGrow: 1, minWidth: 0, height: "100%", padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" }, outline: "none",
		"::-webkit-search-cancel-button": { display: "none" } },
	clear: { display: "grid", placeItems: "center", width: `calc(${density.control} - 8px)`, height: `calc(${density.control} - 8px)`, padding: 0, borderWidth: 0, borderRadius: `calc(${corner.control} - 2px)`, backgroundColor: "transparent", color: color.muted, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	gone: { display: "none" },
	suggestions: { position: "absolute", insetInline: 0, top: "calc(100% + 4px)", zIndex: 10, display: "grid", margin: 0, padding: space.xs, listStyle: "none",
		borderRadius: `calc(${corner.popover} - 4px)`, backgroundColor: color.overlay, boxShadow: elevation.menu, maxHeight: "20rem", overflowY: "auto", overscrollBehavior: "contain" },
	suggestion: { display: "flex", alignItems: "baseline", gap: space.md, minHeight: 36, paddingInline: space.md, paddingBlock: space.sm, borderRadius: corner.tag, cursor: "pointer", fontSize: font.sm, boxSizing: "border-box" },
	suggestionOn: { backgroundColor: color.hover },
	token: { fontFamily: font.mono, fontSize: font.xs, color: color.fg, overflowWrap: "anywhere" },
	tokenHint: { color: color.muted, fontSize: font.xs, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	title: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: 32 },
	titleText: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: "-0.01em", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	titleCount: { fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	tabs: { display: "flex", gap: space.xs },
	tab: { position: "relative", display: "inline-flex", alignItems: "center", gap: space.sm, height: density.control, paddingInline: space.md, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontFamily: "inherit", fontSize: font.sm, fontWeight: 500, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, transitionProperty: "background-color, color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
	tabOn: { color: color.fg, backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	tabCount: { minWidth: 18, height: 18, paddingInline: 5, borderRadius: corner.pill, display: "inline-grid", placeItems: "center", fontSize: font.xs, fontVariantNumeric: "tabular-nums",
		backgroundColor: color.fg, color: color.panel, boxSizing: "border-box" },
	tabCountQuiet: { backgroundColor: color.hover, color: color.muted },
	bulk: { display: "flex", alignItems: "center", gap: space.xxs, minHeight: 32, flexWrap: "wrap" },
	bulkCount: { fontSize: font.sm, fontWeight: 600, marginInlineEnd: "auto", paddingInlineEnd: space.sm, fontVariantNumeric: "tabular-nums" },
	notice: { margin: 0, fontSize: font.xs, color: color.caution },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	pad: { padding: space.xl },
	idle: { display: "grid", placeContent: "center", justifyItems: "center", gap: space.lg, flexGrow: 1, padding: space.xxl, textAlign: "center", color: color.muted },
	idleTitle: { margin: 0, fontSize: font.base, fontWeight: 600, color: color.fg },
	keys: { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: space.md, maxWidth: 420, fontSize: font.xs, color: color.faint },
	keyHint: { display: "inline-flex", alignItems: "center", gap: space.xs },
	caught: { display: "grid", justifyItems: "center", gap: space.md, paddingBlock: "15%", paddingInline: space.xl, textAlign: "center" },
	caughtMark: { display: "grid", placeItems: "center", width: 56, height: 56, borderRadius: corner.pill, backgroundColor: `color-mix(in srgb, ${color.success} 12%, transparent)`, color: color.success,
		transform: { default: "none", "@starting-style": "scale(0.9)" }, opacity: { default: 1, "@starting-style": 0 },
		transitionProperty: "transform, opacity", transitionDuration: motion.slow, transitionTimingFunction: motion.easeOut },
	caughtTitle: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: "-0.01em" },
	caughtHint: { margin: 0, fontSize: font.sm, color: color.muted, maxWidth: "34ch", lineHeight: 1.5 },
	textLink: { padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: "inherit", textDecoration: "underline", textUnderlineOffset: 3,
		textDecorationColor: color.lineStrong, cursor: "pointer", borderRadius: `calc(${corner.control} - 2px)`, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	plainRows: { margin: 0, padding: 0, listStyle: "none" },
	plainRow: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", gap: space.md, paddingBlock: space.md, paddingInline: space.lg,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	plainButton: { display: "grid", gap: 3, minWidth: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", textAlign: "start", cursor: "pointer",
		borderRadius: `calc(${corner.control} - 2px)`, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	draftTag: { color: color.danger, fontWeight: 600 },
	rowTop: { fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	rowSub: { fontSize: font.sm, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	rowTime: { fontSize: font.xs, color: color.faint, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	presets: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	preset: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: space.lg, width: "100%", minHeight: 44, paddingInline: space.md, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":focus-visible": color.hover }, color: color.fg, fontFamily: "inherit", fontSize: font.sm, fontWeight: 500, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
	presetWhen: { color: color.muted, fontWeight: 400, fontVariantNumeric: "tabular-nums" },
	form: { display: "grid", gap: space.lg },
	filter: { width: "100%", height: 36, paddingInline: space.md, borderWidth: 0, borderRadius: corner.control, backgroundColor: color.raised, boxShadow: { default: `inset 0 0 0 ${stroke.hairline} ${color.line}`, ":focus": `inset 0 0 0 ${stroke.hairline} ${color.focusRing}` },
		color: color.fg, fontFamily: "inherit", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" }, outline: "none", boxSizing: "border-box" },
	labelList: { display: "grid", gap: space.xxs, marginBlock: space.md, marginInline: 0, padding: 0, listStyle: "none", maxHeight: "18rem", overflowY: "auto", overscrollBehavior: "contain" },
	labelRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: density.row, paddingInline: space.sm },
	swatch: { width: 10, height: 10, borderRadius: corner.pill, flexShrink: 0 },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	create: { justifySelf: "start" },
})

const MailView = MailPageDef.view((h, model) => {
	const props = h.props
	const { now, box, open, query } = props
	const threads = h.queries.threads
	const labels = AsyncResult.getOrElse(h.queries.labels, () => [])
	const labelMap = new Map(labels.map((l) => [l.id, l]))
	const { groups, flat, all } = listingOf(model, props, AsyncResult.getOrElse(threads, () => []), labels)
	const loading = !AsyncResult.isSuccess(threads)
	const openRow = open === null ? undefined : all.find((t) => t.id === open)
	const position = open === null ? null : flat.findIndex((t) => t.id === open)
	const backHref = href(listRoute(box, query))
	const isPlain = query === null && (box === "drafts" || box === "scheduled")
	const tipFor = (key: string, icon: Parameters<typeof IconButton>[1]["icon"], label: string, message: MailPageMessage, shortcut?: string) =>
		IconButton(h, { key, icon, label, tip: model.tip, onTip: (tip) => MailPageMessage.ChangedTip({ tip }), onClick: message, ...(shortcut === undefined ? {} : { shortcut }) })
	const away = box === "trash" || box === "spam"

	// --- the list's header: search, then the split or the mailbox's name, or the selection's actions
	const options = model.suggesting ? suggestionsOf(model.search, h) : []
	const searchBox = h.form.attrs({ role: "search", novalidate: "", ...sx(styles.searchForm) }).on("submit", MailPageMessage.SubmittedSearch()).children(
		h.label.attrs(sx(styles.searchField)).children(
			MailIcon(h, "search", 15),
			h.span.attrs({ hidden: "" }).children("Search mail"),
			h.input.attrs({
				id: "mail-search", type: "search", name: "q", placeholder: "Search mail", autocomplete: "off", spellcheck: "false", "aria-keyshortcuts": "/",
				role: "combobox", "aria-expanded": `${options.length > 0}`, "aria-controls": "mail-search-options", "aria-autocomplete": "list",
				"aria-activedescendant": model.suggestion >= 0 && options.length > 0 ? `mail-search-option-${model.suggestion}` : undefined, ...sx(styles.searchInput),
			}).value(model.search)
				.on("input", ({ value }) => MailPageMessage.TypedSearch({ text: value }))
				.on("focus", MailPageMessage.FocusedSearch())
				.on("blur", MailPageMessage.BlurredSearch())
				.on("keydown", ({ key }) => (key === "ArrowDown" || key === "ArrowUp" || key === "Escape" || (key === "Tab" && model.suggestion >= 0) ? MailPageMessage.PressedSearchKey({ key }) : undefined), { preventDefault: true }),
			(model.search !== "" || query !== null) && h.button.attrs({ type: "button", "aria-label": "Clear search", ...sx(styles.clear) }).on("click", MailPageMessage.ClickedClearSearch()).children(MailIcon(h, "close", 14)),
		),
		h.ul.attrs({ id: "mail-search-options", role: "listbox", "aria-label": "Search suggestions", ...sx(styles.suggestions, options.length === 0 && styles.gone) }).children(
			options.map((o, i) => h.li.key(o.token).attrs({ id: `mail-search-option-${i}`, role: "option", "aria-selected": `${i === model.suggestion}`, ...sx(styles.suggestion, i === model.suggestion && styles.suggestionOn) })
				.on("mousedown", MailPageMessage.PickedSuggestion({ token: o.token }), { preventDefault: true })
				.children(h.span.attrs(sx(styles.token)).children(o.token), h.span.attrs(sx(styles.tokenHint)).children(o.hint))),
		),
	)
	const inboxRows = all.filter((t) => inBox(t, "inbox", now))
	const unread = (important: boolean) => inboxRows.filter((t) => t.unread && isImportant(t) === important).length
	const splitTab = (split: Split, label: string, n: number) => h.button.key(split).attrs({
		type: "button", role: "tab", "aria-selected": `${model.split === split}`, ...sx(styles.tab, model.split === split && styles.tabOn),
	}).on("click", MailPageMessage.PickedSplit({ split })).children(label, n > 0 && h.span.attrs({ "aria-label": `${n} unread`, ...sx(styles.tabCount, model.split !== split && styles.tabCountQuiet) }).children(formatNumber(n)))
	const parsed = query === null ? null : parseSearch(query)
	const selecting = model.selected.length > 0
	const heading = selecting
		? h.div.attrs({ role: "toolbar", "aria-label": "Selected conversations", ...sx(styles.bulk) }).children(
			h.span.attrs({ "aria-live": "polite", ...sx(styles.bulkCount) }).children(`${model.selected.length.toLocaleString("en-US")} selected`),
			model.selected.length < flat.length && tipFor("all", "check", "Select all", MailPageMessage.ClickedSelectAll()),
			away ? tipFor("bulk-inbox", "inbox", "Move to Inbox", MailPageMessage.ClickedBulk({ action: "inbox" })) : tipFor("bulk-archive", "archive", "Archive", MailPageMessage.ClickedBulk({ action: "archive" }), "e"),
			box !== "trash" && tipFor("bulk-delete", "trash", "Delete", MailPageMessage.ClickedBulk({ action: "delete" }), "#"),
			tipFor("bulk-read", "read", "Mark as read", MailPageMessage.ClickedBulk({ action: "read" }), "I"),
			!away && tipFor("bulk-snooze", "snooze", "Snooze", MailPageMessage.ClickedBulk({ action: "snooze" }), "b"),
			!away && tipFor("bulk-label", "label", "Label", MailPageMessage.ClickedBulk({ action: "label" }), "l"),
			tipFor("bulk-clear", "close", "Clear selection", MailPageMessage.ClickedClearSelection(), "Esc"),
		)
		: query !== null
			? h.div.attrs(sx(styles.title)).children(
				h.h1.attrs(sx(styles.titleText)).children("Search"),
				!loading && h.span.attrs({ "aria-live": "polite", ...sx(styles.titleCount) }).children(count(flat.length, "result")),
			)
			: box === "inbox"
				? h.div.attrs({ role: "tablist", "aria-label": "Inbox", ...sx(styles.tabs) }).children(splitTab("important", "Important", unread(true)), splitTab("other", "Other", unread(false)))
				: h.div.attrs(sx(styles.title)).children(
					h.h1.attrs(sx(styles.titleText)).children(boxLabel(box, labels)),
					!loading && h.span.attrs(sx(styles.titleCount)).children(isPlain ? "" : count(flat.length, "conversation")),
				)

	// --- the rows
	const caughtUp = () => {
		const snoozed = all.filter((t) => inBox(t, "snoozed", now)).sort((a, b) => a.snoozedUntil!.localeCompare(b.snoozedUntil!))
		const otherUnread = unread(model.split !== "important")
		return h.div.attrs({ role: "status", ...sx(styles.caught) }).children(
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.caughtMark) }).children(MailIcon(h, "check", 26)),
			h.p.attrs(sx(styles.caughtTitle)).children("You’re all caught up"),
			h.p.attrs(sx(styles.caughtHint)).children(
				otherUnread > 0
					? [`${count(otherUnread, "unread conversation")} in `, h.button.attrs({ type: "button", ...sx(styles.textLink) }).on("click", MailPageMessage.PickedSplit({ split: model.split === "important" ? "other" : "important" })).children(model.split === "important" ? "Other" : "Important"), "."]
					: snoozed.length > 0
						? [`${count(snoozed.length, "snoozed conversation")} come${snoozed.length === 1 ? "s" : ""} back, the first ${laterTime(snoozed[0]!.snoozedUntil!, now).replace(/^(\w)/u, (c) => c.toLowerCase())}. `, h.a.attrs({ href: href(MailRoute.Box({ params: { box: "snoozed" } })), ...sx(styles.textLink) }).children("See snoozed")]
						: "Nothing new. Enjoy the quiet.",
			),
		)
	}
	const rows = () => {
		if (loading) return h.div.attrs(sx(styles.pad)).children(Skeleton(h, { label: "Loading mail", shape: "rows", count: 9 }))
		if (isPlain) return box === "drafts" ? DraftRows(h, props) : ScheduledRows(h, props)
		if (flat.length === 0) {
			if (query !== null) return Empty(h, { title: "No conversations match", hint: parsed?.in === null ? "Spam and trash aren’t searched. Add in:anywhere to search them too, or try fewer words." : "Try fewer words or another operator." })
			if (box === "inbox") return caughtUp()
			const empty = empties[box] ?? { title: `Nothing labeled ${boxLabel(box, labels)}`, hint: "Press l on a conversation to label it." }
			return Empty(h, { title: empty.title, hint: empty.hint })
		}
		return h.ul.attrs({ "aria-label": query !== null ? "Search results" : `${boxLabel(box, labels)} conversations`, ...sx(listStyle.list) })
			.onMount(SwipeRows().pipe(Mount.map(({ id, action }) => MailPageMessage.SwipedRow({ id, action })))).children(MessageRows(h, {
			groups, label: query !== null ? "Search results" : `${boxLabel(box, labels)} conversations`, now, labels: labelMap, cursor: model.cursor, open, selected: model.selected, box,
			marks: query === null ? [] : searchWords(query),
			href: (id) => href(threadRoute(box, id, query)),
			onFocus: (id) => MailPageMessage.FocusedRow({ id }),
			onSelect: (id, on, range) => MailPageMessage.ToggledSelect({ id, on, range }),
			onStar: (id, on) => MailPageMessage.ClickedStar({ id, on }),
			onAction: (id, action) => MailPageMessage.ClickedRowAction({ id, action }),
		}))
	}
	const listPane = h.section.attrs({ "aria-label": query !== null ? "Search results" : boxLabel(box, labels), ...sx(styles.listPane, open !== null && styles.hideNarrow) }).children(
		h.div.attrs(sx(styles.head)).children(searchBox, heading, parsed !== null && parsed.unknown.length > 0 && h.p.attrs(sx(styles.notice)).children(`Couldn’t read ${parsed.unknown.join(", ")}. Write dates as 2026-11-30.`)),
		h.div.attrs({ "data-list-scroll": "", ...sx(styles.scroll) }).children(rows()),
	)

	// --- the reader
	const reader = open === null
		? h.div.attrs({ "aria-label": "Reading pane", ...sx(styles.readPane, styles.hideNarrow) }).children(h.div.attrs(sx(styles.idle)).children(
			MailIcon(h, "inbox", 28),
			h.p.attrs(sx(styles.idleTitle)).children(loading ? "Loading…" : flat.length === 0 ? "Nothing to read" : "Pick a conversation to read"),
			flat.length > 0 && h.div.attrs({ "aria-hidden": "true", ...sx(styles.keys) }).children(
				[["j", "next"], ["k", "previous"], ["enter", "open"], ["e", "archive"], ["c", "write"], ["?", "all shortcuts"]].map(([k, does]) =>
					h.span.key(k!).attrs(sx(styles.keyHint)).children(Kbd(h, k!), does!)),
			),
		))
		: h.div.attrs(sx(styles.readPane)).children(ThreadView(h, {
			key: open,
			props: {
				id: open, now, box: query !== null ? (openRow === undefined ? "inbox" : openRow.trash ? "trash" : openRow.spam ? "spam" : "inbox") : box, labels,
				starred: openRow?.starred ?? false, tags: openRow?.labels ?? [], inInbox: openRow === undefined ? true : inBox(openRow, "inbox", now),
				position: position === null || position < 0 ? null : { index: position, total: flat.length }, back: backHref,
			},
			onEmit: {
				RequestedChange: ({ change: c }) => MailPageMessage.ChangedThread({ change: c }),
				RequestedAction: ({ action }) => MailPageMessage.RequestedThreadAction({ action }),
				RequestedReply: ({ mode, source }) => MailPageMessage.RepliedThread({ mode, source }),
				RequestedBlock: ({ email, name }) => MailPageMessage.RequestedBlock({ email, name }),
				Unsubscribed: ({ list }) => MailPageMessage.UnsubscribedThread({ list }),
			},
		}))

	// --- the snooze and label pickers, and the shortcut sheet
	const snoozing = model.snoozing
	const presets = laterPresets(now)
	const labeling = model.labeling
	const filtered = labeling === null ? [] : labels.filter((l) => l.name.toLowerCase().includes(labeling.filter.trim().toLowerCase()))
	const exact = labeling !== null && labels.some((l) => l.name.toLowerCase() === labeling.filter.trim().toLowerCase())
	return h.div.attrs(sx(frame.page)).children(
		h.div.attrs(sx(styles.split)).children(listPane, reader),
		Dialog(h, {
			key: "snooze", open: snoozing !== null, label: "Snooze until", size: "sm", onClose: MailPageMessage.ClosedSnooze(),
			children: snoozing === null ? [] : [h.form.attrs({ novalidate: "", ...sx(styles.form) }).on("submit", MailPageMessage.SubmittedSnooze()).children(
				DialogHeader(h, { title: "Snooze until…", description: snoozing.ids.length === 1 ? "It leaves the inbox and comes back, unread, at the time you pick." : `${count(snoozing.ids.length, "conversation")} leave the inbox and come back then.` }),
				DialogBody(h, [snoozing.custom
					? DateTimePicker(h, {
						key: "snooze-when",
						props: { label: "Snooze until", hideLabel: true, value: snoozing.value as never, now, timeZone, step: 30, id: "snooze-when" },
						onEmit: { Picked: ({ value, instant }) => MailPageMessage.PickedSnoozeTime({ value, instant }) },
					})
					: h.ul.attrs(sx(styles.presets)).children(
						presets.map((p) => h.li.key(p.id).children(h.button.attrs({ type: "button", ...sx(styles.preset) }).on("click", MailPageMessage.PickedSnoozePreset({ at: p.at })).children(
							p.label, h.span.attrs(sx(styles.presetWhen)).children(laterTime(p.at, now).replace(/^(Today|Tomorrow), /u, "")),
						))),
						h.li.key("custom").children(h.button.attrs({ type: "button", ...sx(styles.preset) }).on("click", MailPageMessage.ClickedCustomSnooze()).children(
							"Pick a date and time", MailIcon(h, "calendar", 15),
						)),
					)]),
				snoozing.custom && DialogFooter(h, [
					Button(h).on("click", MailPageMessage.ClosedSnooze()).children("Cancel"),
					Button(h, { tone: "primary", type: "submit" }).attrs({ disabled: snoozing.instant === null || snoozing.instant <= now ? "" : undefined }).children("Snooze"),
				]),
			)],
		}),
		Dialog(h, {
			key: "labels", open: labeling !== null, label: "Label as", size: "sm", onClose: MailPageMessage.ClosedLabels(),
			children: labeling === null ? [] : [h.form.attrs({ novalidate: "", ...sx(styles.form) }).on("submit", MailPageMessage.SubmittedLabels()).children(
				DialogHeader(h, labeling.ids.length === 1 ? { title: "Label as…" } : { title: "Label as…", description: count(labeling.ids.length, "conversation") }),
				DialogBody(h, [
					h.input.attrs({ id: "label-filter", type: "text", placeholder: "Find or create a label", autocomplete: "off", "aria-label": "Find or create a label", ...sx(styles.filter) })
						.value(labeling.filter).on("input", ({ value }) => MailPageMessage.TypedLabelFilter({ text: value })),
					h.ul.attrs({ "aria-label": "Labels", ...sx(styles.labelList) }).children(filtered.map((l) => h.li.key(l.id).attrs(sx(styles.labelRow)).children(
						Checkbox(h, { key: l.id, checked: labeling.states[l.id] === "on", indeterminate: labeling.states[l.id] === "mixed", label: l.name,
							onToggle: (on) => MailPageMessage.ToggledLabel({ id: l.id, on }) }),
						h.span.attrs({ "aria-hidden": "true", class: sx(styles.swatch).class, style: `background-color:${l.color}` }),
					))),
					labeling.filter.trim() !== "" && !exact && Button(h, { size: "sm", style: styles.create }).on("click", MailPageMessage.ClickedCreateLabel()).children(MailIcon(h, "label", 14), `Create “${labeling.filter.trim()}”`),
					labeling.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(labeling.error),
				]),
				DialogFooter(h, [
					Button(h).on("click", MailPageMessage.ClosedLabels()).children("Cancel"),
					Button(h, { tone: "primary", type: "submit" }).children("Apply"),
				]),
			)],
		}),
		Dialog(h, {
			key: "help", open: model.help, label: "Keyboard shortcuts", size: "md", onClose: MailPageMessage.ClosedHelp(),
			children: !model.help ? [] : [
				DialogHeader(h, { title: "Keyboard shortcuts" }),
				DialogBody(h, [KeymapLegend(h, [
					{ keys: ["j", "k"], does: "Next and previous conversation" },
					{ keys: ["enter", "o"], does: "Open the conversation" },
					{ keys: ["u"], does: "Back to the list" },
					{ keys: ["e"], does: "Archive" },
					{ keys: ["#"], does: "Delete" },
					{ keys: ["!"], does: "Report spam" },
					{ keys: ["s"], does: "Star or unstar" },
					{ keys: ["l"], does: "Label" },
					{ keys: ["b"], does: "Snooze" },
					{ keys: ["shift+i", "shift+u"], does: "Mark as read, mark as unread" },
					{ keys: ["x"], does: "Select" },
					{ keys: ["r", "a", "f"], does: "Reply, reply all, forward" },
					{ keys: ["c"], does: "Write a new message" },
					{ keys: ["/"], does: "Search" },
					{ keys: ["z"], does: "Undo the last change" },
					{ keys: ["mod+enter"], does: "Send, while writing" },
				])]),
				DialogFooter(h, [Button(h, { tone: "primary" }).on("click", MailPageMessage.ClosedHelp()).children("Done")]),
			],
		}),
	)
})

const DraftRows = MailPageDef.fragment((h, props: MailPageProps) => {
	const drafts = AsyncResult.getOrElse(h.queries.drafts, () => [])
	if (drafts.length === 0) return Empty(h, { title: "No drafts", hint: "What you start writing and don’t send waits here." })
	return h.ul.attrs({ "aria-label": "Drafts", ...sx(styles.plainRows) }).children(drafts.map((d) => h.li.key(d.id).attrs(sx(styles.plainRow)).children(
		h.button.attrs({ type: "button", ...sx(styles.plainButton) }).on("click", MailPageMessage.ClickedDraft({ id: d.id })).children(
			h.span.attrs(sx(styles.rowTop)).children(h.span.attrs(sx(styles.draftTag)).children("Draft"), " · ", d.to.length === 0 ? "No recipients" : d.to.map(displayName).join(", ")),
			h.span.attrs(sx(styles.rowSub)).children(`${d.subject.trim() === "" ? "(no subject)" : d.subject} — ${snippetOf(d.body.map((b) => b.content.map((c) => c.text).join("")).join(" ")) || "No text"}`),
		),
		h.time.attrs({ datetime: d.updatedAt, ...sx(styles.rowTime) }).children(listTime(d.updatedAt, props.now)),
	)))
})

const ScheduledRows = MailPageDef.fragment((h, props: MailPageProps) => {
	const outbox = AsyncResult.getOrElse(h.queries.outbox, () => []).filter((o) => o.at > props.now)
	if (outbox.length === 0) return Empty(h, { title: "Nothing scheduled", hint: "Pick Send later beside Send to choose when a message goes." })
	return h.ul.attrs({ "aria-label": "Scheduled", ...sx(styles.plainRows) }).children(outbox.map((o) => h.li.key(o.id).attrs(sx(styles.plainRow)).children(
		h.span.attrs(sx(styles.plainButton)).children(
			h.span.attrs(sx(styles.rowTop)).children(`To ${o.draft.to.map(displayName).join(", ")}`),
			h.span.attrs(sx(styles.rowSub)).children(`${o.draft.subject || "(no subject)"} · goes ${laterTime(o.at, props.now).replace(/^(\w)/u, (c) => c.toLowerCase())}`),
		),
		Button(h, { size: "sm" }).on("click", MailPageMessage.ClickedCancelScheduled({ id: o.id })).children("Cancel send"),
	)))
})

/** The page with its queries and Commands, over the root's `Mail`. */
export const MailPage = MailPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListThreads.layer, ListLabels.layer, ListDrafts.layer, ListOutbox.layer, ListContacts.layer, ChangeThreads.layer, UndoLast.layer, BlockSender.layer, CreateLabel.layer, CancelScheduled.layer)
		.pipe(Layer.provide(MailLive)),
))
