import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { menuRows } from "../../../../native/Menu.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Icon } from "../../../../native/Icon.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { snoozeActions, type ThreadAction, threadActions } from "../../components/actions.ts"
import { laterTime, listTime } from "../../components/format.ts"
import { isImportant, listMail, Split } from "../../components/listing.ts"
import { newDraft } from "../../components/drafts.ts"
import { ChangeReceipt, changeSentence, displayName, Draft, Outgoing, type ThreadSummary } from "../../domain/Mail.ts"
import { ListLabels } from "../../queries/ListLabels.ts"
import { ListThreads } from "../../queries/ListThreads.ts"
import { MailRoute, threadRoute } from "../../routes.ts"
import { ReloadMail } from "../../queries/ReloadMail.ts"
import { CancelScheduled, ChangeThreads } from "../../writes.ts"
import { ListOutbox } from "../../queries/ListOutbox.ts"
import { Compose } from "./Compose.ts"

// A mailbox on a phone: the inbox split into Important and Other, any other box or label, or search
// results, under a heading per day. A row opens its conversation over the list; the frame's drawer
// switches box; Compose writes a new message in a sheet. Only the rows on screen are drawn.

const MailListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedSplit: { split: Split },
	PressedRow: { id: Schema.String },
	TypedSearch: { text: Schema.String },
	SubmittedSearch: {},
	PressedCompose: {},
	SentMessage: { outgoing: Outgoing, title: Schema.String },
	ClosedCompose: {},
	/** a long press, or a screen reader's actions, on a row */
	LongPressedRow: { id: Schema.String },
	ClosedRowActions: {},
	PickedRowAction: { id: Schema.String, action: Schema.String },
	SucceededChange: { receipt: ChangeReceipt, title: Schema.String },
	FailedChange: { reason: Schema.String },
	PressedCancelSend: { id: Schema.String },
	CanceledSend: { draft: Draft },
	FailedCancelSend: { reason: Schema.String },
})

const MailListProps = Schema.Struct({
	/** a system box's id or `label:<id>` */
	box: Schema.String,
	/** the search, on the search routes */
	query: Schema.NullOr(Schema.String),
	now: Schema.String,
})

const MailListModel = Schema.Struct({
	split: Split,
	search: Schema.String,
	composing: Schema.NullOr(Draft),
	seq: Schema.Number,
	/** the conversation whose actions are open */
	acting: Schema.NullOr(Schema.String),
})

// the screen reader's actions for a row: one array per kind of row, so a render doesn't resend them
const announced = new Map<string, ReadonlyArray<{ readonly name: string; readonly label: string }>>()
const actionsFor = (t: ThreadSummary) => {
	const key = `${t.inbox}${t.trash}${t.spam}${t.starred}${t.unread}`
	const found = announced.get(key)
	if (found !== undefined) return found
	const made = threadActions(t).map((a) => ({ name: a.id, label: a.label }))
	announced.set(key, made)
	return made
}

/** A row's actions: the conversation's own, then the snoozes. */
const rowActions = (t: ThreadSummary, now: string): ReadonlyArray<ThreadAction> => [...threadActions(t), ...snoozeActions(now)]

const go = (route: MailRoute) => Router.push(MailRoute, route).pipe(Command.asNoop)


const senderLine = (t: ThreadSummary) => {
	const names = t.senders.map(displayName)
	const shown = names.length > 3 ? [names[0]!, "…", ...names.slice(-2)] : names
	return shown.join(", ") + (t.count > 1 ? ` (${t.count})` : "")
}

// sizes before a row is measured: a heading, and a row of three lines
const GROUP = 36
const ROW = 92

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	bar: { paddingHorizontal: t.space.xl, paddingBottom: t.space.md, gap: t.space.md },
	list: { flex: 1 },
	content: { paddingBottom: 96 },
	group: { ...t.type.meta, color: t.color.muted, height: GROUP, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, backgroundColor: t.color.app },
	row: { flexDirection: "row", gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	rowPressed: { backgroundColor: t.color.hover },
	dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
	dotOn: { backgroundColor: t.color.accent },
	text: { flex: 1, minWidth: 0, gap: 2 },
	top: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	from: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
	strong: { fontWeight: t.weight.semibold },
	time: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	subject: { ...t.type.body, color: t.color.fg },
	snippet: { ...t.type.body, color: t.color.muted },
	compose: { position: "absolute", end: t.space.xl, bottom: t.space.xl },
	scheduled: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
} as const))

export const MailList = Native.component({
	name: "MailList",
	props: MailListProps,
	model: MailListModel,
	message: MailListMessage,
	reads: { theme: themeSource },
	queries: {
		threads: { query: ListThreads, args: () => ({}) },
		labels: { query: ListLabels, args: () => ({}) },
		outbox: { query: ListOutbox, args: () => ({}) },
	},
}).make({
	init: ($) => ({ split: "important", search: $.props.query ?? "", composing: null, seq: 0, acting: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadMail.make()),
		PickedSplit: ($, { split }) => $.evolve({ split }),
		PressedRow: ($, { id }) => $.run(go(threadRoute($.props.box, id, $.props.query))),
		TypedSearch: ($, { text }) => $.evolve({ search: text }),
		SubmittedSearch: ($) => $.run(Router.replace(MailRoute, MailRoute.Search({ search: { q: $.model.search.trim() } })).pipe(Command.asNoop)),
		PressedCompose: ($) => $.evolve({ composing: newDraft(`d-${$.props.now}-${$.model.seq}`, $.props.now, null), seq: (n) => n + 1 }),
		SentMessage: ($, { outgoing, title }) =>
			$.evolve({ composing: null }).send(ToastProvider, showToast({ id: `send:${outgoing.id}`, title, variant: "success" })),
		ClosedCompose: ($) => $.evolve({ composing: null }),
		PressedCancelSend: ($, { id }) => $.run(CancelScheduled.make({ id }).pipe(Command.match({
			onSuccess: (draft) => MailListMessage.CanceledSend({ draft }),
			onFailure: (e) => MailListMessage.FailedCancelSend({ reason: e.reason }),
		}))),
		CanceledSend: ($, { draft }) => $.send(ToastProvider, showToast({ id: `unscheduled:${draft.id}`, title: "Send canceled", description: "It's a draft again." })),
		FailedCancelSend: ($, { reason }) => $.send(ToastProvider, showToast({ id: "unscheduled-failed", title: "Couldn't cancel the send", description: reason, variant: "danger" })),
		LongPressedRow: ($, { id }) => $.evolve({ acting: id }),
		ClosedRowActions: ($) => $.evolve({ acting: null }),
		PickedRowAction: ($, { id, action }) => {
			const thread = AsyncResult.getOrElse($.queries.threads, () => []).find((t) => t.id === id)
			const picked = thread === undefined ? undefined : rowActions(thread, $.props.now).find((a) => a.id === action)
			if (picked === undefined) return $.evolve({ acting: null })
			const labels = AsyncResult.getOrElse($.queries.labels, () => [])
			const title = changeSentence(picked.change, 1, (l) => labels.find((x) => x.id === l)?.name ?? l, (iso) => laterTime(iso, $.props.now))
			return $.evolve({ acting: null }).run(ChangeThreads.make({ ids: [id], change: picked.change }).pipe(Command.match({
				onSuccess: (receipt) => MailListMessage.SucceededChange({ receipt, title }),
				onFailure: (e) => MailListMessage.FailedChange({ reason: e.reason }),
			})))
		},
		// the list has it already; the toast says what happened, with Undo
		SucceededChange: ($, { receipt, title }) => $.send(ToastProvider, showToast({ id: `change:${receipt.id}`, title, variant: "success" })),
		FailedChange: ($, { reason }) => $.evolve({ seq: (n) => n + 1 }).send(ToastProvider, showToast({ id: `failed:${$.model.seq}`, title: "Couldn't change it", description: reason, variant: "danger" })),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { box, query, now } = h.props
		const labels = AsyncResult.getOrElse(h.queries.labels, () => [])
		const threads = h.queries.threads
		const all = AsyncResult.getOrElse(threads, () => [])
		const { groups } = listMail(all, { box, query: query === "" ? null : query, split: model.split, now, labels })
		const searching = query !== null
		const unread = (important: boolean) => all.filter((t) => t.unread && t.inbox && !t.trash && !t.spam && isImportant(t) === important).length

		const row = (t: ThreadSummary) =>
			Pressable(h, { onPress: MailListMessage.PressedRow({ id: t.id }), onLongPress: MailListMessage.LongPressedRow({ id: t.id }), props: { pressedStyle: s.rowPressed } })
				.style(s.row)
				.prop("role", "button")
				// a screen reader offers the same actions as the long press
				.prop("accessibilityActions", actionsFor(t))
				.on("accessibilityAction", ({ actionName }) => MailListMessage.PickedRowAction({ id: t.id, action: actionName }))
				.prop("accessibilityLabel", [t.unread ? "Unread" : undefined, senderLine(t), t.subject, t.snippet, listTime(t.at, now)].filter((x) => x !== undefined && x !== "").join(". "))
				.prop("testID", `mail-row-${t.id}`)
				.children(
					h.view.style({ ...s.dot, ...(t.unread ? s.dotOn : {}) }),
					h.view.style(s.text).children(
						h.view.style(s.top).children(
							h.text.style({ ...s.from, ...(t.unread ? s.strong : {}) }).prop("numberOfLines", 1).children(senderLine(t)),
							t.starred && Icon(h, "star", { size: 13, color: theme.color.warning }),
							h.text.style(s.time).children(listTime(t.at, now)),
						),
						h.text.style({ ...s.subject, ...(t.unread ? s.strong : {}) }).prop("numberOfLines", 1).children(t.subject),
						h.text.style(s.snippet).prop("numberOfLines", 2).children(t.snippet),
					),
				)

		const acting = model.acting === null ? undefined : all.find((t) => t.id === model.acting)
		const actions = acting === undefined ? [] : rowActions(acting, now)

		// the headings and rows in one list, each heading pinned while its rows pass under it
		const entries = groups.flatMap((g) => [{ key: `g-${g.key}`, group: g.label } as const, ...g.rows.map((t) => ({ key: t.id, thread: t }) as const)])
		// scheduled mail is the outbox's, not conversations: each says when it goes, with Cancel send
		const outbox = AsyncResult.getOrElse(h.queries.outbox, () => []).filter((o) => o.at > now)
		const scheduled = () => !AsyncResult.isSuccess(h.queries.outbox)
			? QueryView(h, h.queries.outbox, { label: "Loading scheduled mail", fill: true, retry: MailListMessage.PressedRetry(), ready: () => null })
			: outbox.length === 0
				? EmptyState(h, { title: "Nothing scheduled", hint: "Choose Send later when you write a message." })
				: h.scroll.style(s.list).contentContainerStyle(s.content).children(...outbox.map((o) => {
						const to = `To ${o.draft.to.map(displayName).join(", ")}`
						const goes = `${o.draft.subject || "(no subject)"} · goes ${laterTime(o.at, now).replace(/^(Today|Tomorrow)/u, (w) => w.toLowerCase())}`
						return h.view.key(o.id).style(s.scheduled).prop("testID", `scheduled-${o.id}`).children(
							h.view.style(s.text).prop("accessible", true).prop("accessibilityLabel", `${to}. ${goes}`).children(
								h.text.style({ ...s.from, ...s.strong }).prop("numberOfLines", 1).children(to),
								h.text.style(s.snippet).prop("numberOfLines", 2).children(goes),
							),
							Button(h, { label: "Cancel send", size: "sm", onPress: MailListMessage.PressedCancelSend({ id: o.id }), testID: `cancel-send-${o.id}` }),
						)
					}))
		const body = box === "scheduled" && !searching ? scheduled() : !AsyncResult.isSuccess(threads)
			? QueryView(h, threads, { label: "Loading mail", fill: true, retry: MailListMessage.PressedRetry(), ready: () => null })
			: entries.length === 0
				? EmptyState(h, searching
					? { title: query === "" ? "Search your mail" : "Nothing found", hint: query === "" ? "Words, people, or from: and has:attachment." : "Try fewer words, or search all mail." }
					: box === "inbox" ? { title: "You're all caught up", hint: "New mail shows here." } : { title: "Nothing here" })
				: VirtualList(h, {
					key: `${box}:${query ?? ""}:${model.split}`,
					props: {
						keys: entries.map((e) => e.key),
						itemSize: ROW,
						sizes: entries.map((e) => ("group" in e ? GROUP : ROW)),
						sticky: entries.flatMap((e, i) => ("group" in e ? [i] : [])),
						initialCount: 16,
					},
					view: (list) =>
						list.list(h.scroll.style(s.list).contentContainerStyle(s.content)).children(
							list.items.map((index) => {
								const entry = entries[index]!
								return "group" in entry
									? list.item({ element: h.view.key(entry.key), index }).children(h.text.style(s.group).prop("role", "heading").children(entry.group))
									: list.item({ element: h.view.key(entry.key), index }).children(row(entry.thread))
							}),
						),
				})

		return h.view.style(s.screen).children(
			h.view.style(s.bar).children(
				searching && TextField(h, { key: "search", label: "Search mail", value: model.search, placeholder: "from:priya has:attachment", onChange: (text) => MailListMessage.TypedSearch({ text }), onSubmit: MailListMessage.SubmittedSearch(), returnKey: "search", autoCapitalize: "none", testID: "mail-search" }),
				box === "inbox" && !searching && SegmentedControl(h, {
					value: model.split,
					label: "Inbox",
					fullWidth: true,
					options: [
						{ value: "important", label: unread(true) > 0 ? `Important ${unread(true)}` : "Important" },
						{ value: "other", label: unread(false) > 0 ? `Other ${unread(false)}` : "Other" },
					],
					onChange: (value) => MailListMessage.PickedSplit({ split: value === "other" ? "other" : "important" }),
				}),
			),
			body,
			h.view.style(s.compose).children(
				Button(h, { label: "Compose", tone: "primary", size: "lg", icon: Icon(h, "pencil", { size: 16, color: theme.color.accentFg }), onPress: MailListMessage.PressedCompose() }),
			),
			Sheet(h, {
				key: "row-actions",
				open: acting !== undefined,
				title: acting?.subject ?? "",
				onOpenChange: (open) => (open ? undefined : MailListMessage.ClosedRowActions()),
				children: [menuRows(h, [
					...actions.filter((a) => a.change._tag !== "Snooze").map((a) => ({ _tag: "Item" as const, value: a.id, label: a.label, ...(a.danger === true ? { tone: "danger" as const } : {}) })),
					{ _tag: "Label" as const, label: "Snooze until" },
					...actions.filter((a) => a.change._tag === "Snooze").map((a) => ({ _tag: "Item" as const, value: a.id, label: a.label })),
				], { pick: (action) => (acting === undefined ? undefined : MailListMessage.PickedRowAction({ id: acting.id, action })), openSubmenu: () => MailListMessage.ClosedRowActions() })],
			}),
			model.composing !== null && Compose(h, {
				key: model.composing.id,
				props: { draft: model.composing, title: "New message", now },
				onEmit: { Sent: ({ outgoing, title }) => MailListMessage.SentMessage({ outgoing, title }), Closed: () => MailListMessage.ClosedCompose() },
			}),
		)
	},
})
