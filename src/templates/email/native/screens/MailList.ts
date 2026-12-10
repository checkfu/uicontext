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
import { Icon, type IconName } from "../../../../native/Icon.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { PullToRefresh } from "../../../../native/PullToRefresh.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { snoozeActions, type ThreadAction, threadActions } from "../../components/actions.ts"
import { laterTime, listTime } from "../../components/format.ts"
import { isImportant, listMail, Split } from "../../components/listing.ts"
import { defaultSignature, newDraft } from "../../components/drafts.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ChangeReceipt, changeSentence, displayName, Draft, Outgoing, ThreadChange, type ThreadSummary } from "../../domain/Mail.ts"
import { ListLabels } from "../../queries/ListLabels.ts"
import { ListThreads } from "../../queries/ListThreads.ts"
import { MailRoute, threadRoute } from "../../routes.ts"
import { ReloadMail } from "../../queries/ReloadMail.ts"
import { CancelScheduled, ChangeThreads } from "../../writes.ts"
import { ListOutbox } from "../../queries/ListOutbox.ts"
import { Compose } from "./Compose.ts"

// A mailbox on a phone: the inbox split into Important and Other, any other box or label, or search
// results, under a heading per day. A row opens its conversation over the list; the frame's drawer
// switches box; Compose writes a new message in a sheet. A long press offers a row's actions, and
// Select there picks several conversations to archive, delete or mark read together. Only the rows
// on screen are drawn. The title and the inbox's split head the list and scroll away with it.

const MailListMessage = UiSchema.TaggedEnum({
	/** pulled the list down: everything again */
	Pulled: {},
	Refreshed: {},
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
	PressedBulk: { change: ThreadChange },
	PressedSelectAll: {},
	PressedClearSelection: {},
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
	page: Schema.optional(PageProp),
})

const MailListModel = Schema.Struct({
	split: Split,
	search: Schema.String,
	composing: Schema.NullOr(Draft),
	seq: Schema.Number,
	/** the conversation whose actions are open */
	acting: Schema.NullOr(Schema.String),
	/** the conversations picked to change together; while any are, a tap picks rather than opens */
	selected: Schema.Array(Schema.String),
	refreshing: Schema.Boolean,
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
	group: { ...t.type.meta, color: t.color.faint, fontWeight: t.weight.medium, height: GROUP, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, backgroundColor: t.color.app },
	row: { flexDirection: "row", gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.pressed },
	rowSelected: { backgroundColor: t.color.selected },
	check: { width: 16, height: 16, marginTop: 3, borderRadius: t.corner.pill, borderWidth: t.stroke.control, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
	checkOn: { backgroundColor: t.color.accent, borderColor: t.color.accent },
	selection: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.md, paddingBottom: t.space.sm },
	selectionText: { ...t.type.meta, color: t.color.fg, fontWeight: t.weight.semibold, flexGrow: 1 },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill, marginTop: 7 },
	dotOn: { backgroundColor: t.color.accent },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	top: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	from: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
	strong: { fontWeight: t.weight.semibold },
	time: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	subject: { ...t.type.body, color: t.color.fg },
	snippet: { ...t.type.body, color: t.color.muted },
	compose: { position: "absolute", end: t.space.xl, bottom: t.space.xl },
	scheduled: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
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
		settings: { query: GetSettings, args: () => ({}) },
	},
}).make({
	init: ($) => ({ split: "important", search: $.props.query ?? "", composing: null, seq: 0, acting: null, selected: [], refreshing: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadMail.make()),
		Pulled: ($) => ($.model.refreshing ? $.model : $.evolve({ refreshing: true }).run(ReloadMail.make().pipe(Command.map(() => MailListMessage.Refreshed())))),
		Refreshed: ($) => $.evolve({ refreshing: false }),
		PickedSplit: ($, { split }) => $.evolve({ split }),
		PressedRow: ($, { id }) => {
			const { selected } = $.model
			if (selected.length > 0) return $.evolve({ selected: selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id] })
			return $.run(go(threadRoute($.props.box, id, $.props.query)))
		},
		TypedSearch: ($, { text }) => $.evolve({ search: text }),
		SubmittedSearch: ($) => $.run(Router.replace(MailRoute, MailRoute.Search({ search: { q: $.model.search.trim() } })).pipe(Command.asNoop)),
		PressedCompose: ($) => $.evolve({ composing: newDraft(`d-${$.props.now}-${$.model.seq}`, $.props.now, defaultSignature($.queries.settings)), seq: (n) => n + 1 }),
		SentMessage: ($, { outgoing, title }) =>
			$.evolve({ composing: null }).send(ToastProvider, showToast({ id: `send:${outgoing.id}`, title, variant: "success" })),
		ClosedCompose: ($) => $.evolve({ composing: null }),
		PressedCancelSend: ($, { id }) => $.run(CancelScheduled.make({ id }).pipe(Command.match({
			onSuccess: (draft) => MailListMessage.CanceledSend({ draft }),
			onFailure: (e) => MailListMessage.FailedCancelSend({ reason: e.reason }),
		}))),
		CanceledSend: ($, { draft }) => $.send(ToastProvider, showToast({ id: `unscheduled:${draft.id}`, title: "Send canceled", description: "It's a draft again." })),
		FailedCancelSend: ($, { reason }) => $.send(ToastProvider, showToast({ id: "unscheduled-failed", title: "Couldn't cancel the send", description: reason, variant: "danger" })),
		// while picking, a long press picks too
		LongPressedRow: ($, { id }) => ($.model.selected.length > 0 ? $.evolve({ selected: (s) => (s.includes(id) ? s : [...s, id]) }) : $.evolve({ acting: id })),
		PressedSelectAll: ($) => {
			const { box, query, now } = $.props
			const labels = AsyncResult.getOrElse($.queries.labels, () => [])
			const { groups } = listMail(AsyncResult.getOrElse($.queries.threads, () => []), { box, query: query === "" ? null : query, split: $.model.split, now, labels })
			return $.evolve({ selected: groups.flatMap((g) => g.rows.map((t) => t.id)) })
		},
		PressedClearSelection: ($) => $.evolve({ selected: [] }),
		PressedBulk: ($, { change }) => {
			const ids = $.model.selected
			if (ids.length === 0) return $.model
			const labels = AsyncResult.getOrElse($.queries.labels, () => [])
			const title = changeSentence(change, ids.length, (l) => labels.find((x) => x.id === l)?.name ?? l, (iso) => laterTime(iso, $.props.now))
			return $.evolve({ selected: [] }).run(ChangeThreads.make({ ids, change }).pipe(Command.match({
				onSuccess: (receipt) => MailListMessage.SucceededChange({ receipt, title }),
				onFailure: (e) => MailListMessage.FailedChange({ reason: e.reason }),
			})))
		},
		ClosedRowActions: ($) => $.evolve({ acting: null }),
		PickedRowAction: ($, { id, action }) => {
			const thread = AsyncResult.getOrElse($.queries.threads, () => []).find((t) => t.id === id)
			const picked = thread === undefined ? undefined : rowActions(thread, $.props.now).find((a) => a.id === action)
			if (action === "select") return $.evolve({ acting: null, selected: [id] })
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

		const selecting = model.selected.length > 0
		const row = (t: ThreadSummary, last: boolean) => {
			const on = model.selected.includes(t.id)
			return Pressable(h, { onPress: MailListMessage.PressedRow({ id: t.id }), onLongPress: MailListMessage.LongPressedRow({ id: t.id }), props: { ...pressFeedback(s.rowPressed) } })
				.style(on ? { ...s.row, ...s.rowSelected } : s.row)
				.prop("role", selecting ? "checkbox" : "button")
				.prop("accessibilityState", selecting ? { checked: on } : undefined)
				// a screen reader offers the same actions as the long press
				.prop("accessibilityActions", actionsFor(t))
				.on("accessibilityAction", ({ actionName }) => MailListMessage.PickedRowAction({ id: t.id, action: actionName }))
				.prop("accessibilityLabel", [t.unread ? "Unread" : undefined, senderLine(t), t.subject, t.snippet, listTime(t.at, now)].filter((x) => x !== undefined && x !== "").join(". "))
				.prop("testID", `mail-row-${t.id}`)
				.children(
					selecting
						? h.view.style(on ? { ...s.check, ...s.checkOn } : s.check).children(on && Icon(h, "check", { size: 12, color: theme.color.accentFg }))
						: h.view.style({ ...s.dot, ...(t.unread ? s.dotOn : {}) }),
					h.view.style(s.text).children(
						h.view.style(s.top).children(
							h.text.style({ ...s.from, ...(t.unread ? s.strong : {}) }).prop("numberOfLines", 1).children(senderLine(t)),
							t.starred && Icon(h, "star", { size: 13, color: theme.color.warning }),
							h.text.style(s.time).children(listTime(t.at, now)),
						),
						h.text.style({ ...s.subject, ...(t.unread ? s.strong : {}) }).prop("numberOfLines", 1).children(t.subject),
						h.text.style(s.snippet).prop("numberOfLines", 2).children(t.snippet),
					),
					// from the sender's edge: the dot or check hangs in the margin
					!last && RowSeparator(h, { inset: theme.space.xl + (selecting ? 16 : 8) + theme.space.md }),
				)
		}

		const page = h.props.page
		// the title and the inbox's split, over the list and scrolling with it
		const header = h.view.key("header").children(
			LargeTitle(h, page),
			box === "inbox" && !searching && h.view.style(s.bar).children(
				SegmentedControl(h, {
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
		)

		const acting = model.acting === null ? undefined : all.find((t) => t.id === model.acting)
		const actions = acting === undefined ? [] : rowActions(acting, now)

		// the headings and rows in one list, each heading pinned while its rows pass under it
		const entries = groups.flatMap((g) => [{ key: `g-${g.key}`, group: g.label } as const, ...g.rows.map((t) => ({ key: t.id, thread: t }) as const)])
		// scheduled mail is the outbox's, not conversations: each says when it goes, with Cancel send
		const outbox = AsyncResult.getOrElse(h.queries.outbox, () => []).filter((o) => o.at > now)
		const scheduled = () => !AsyncResult.isSuccess(h.queries.outbox)
			? h.view.style(s.screen).children(header, QueryView(h, h.queries.outbox, { label: "Loading scheduled mail", fill: true, retry: MailListMessage.PressedRetry(), ready: () => null }))
			: outbox.length === 0
				? h.view.style(s.screen).children(header, EmptyState(h, { title: "Nothing scheduled", hint: "Choose Send later when you write a message." }))
				: h.scroll.style(s.list).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(header, ...outbox.map((o, i) => {
						const to = `To ${o.draft.to.map(displayName).join(", ")}`
						const goes = `${o.draft.subject || "(no subject)"} · goes ${laterTime(o.at, now).replace(/^(Today|Tomorrow)/u, (w) => w.toLowerCase())}`
						return h.view.key(o.id).style(s.scheduled).prop("testID", `scheduled-${o.id}`).children(
							h.view.style(s.text).prop("accessible", true).prop("accessibilityLabel", `${to}. ${goes}`).children(
								h.text.style({ ...s.from, ...s.strong }).prop("numberOfLines", 1).children(to),
								h.text.style(s.snippet).prop("numberOfLines", 2).children(goes),
							),
							Button(h, { label: "Cancel send", size: "sm", onPress: MailListMessage.PressedCancelSend({ id: o.id }), testID: `cancel-send-${o.id}` }),
							i < outbox.length - 1 && RowSeparator(h),
						)
					}))
		const body = box === "scheduled" && !searching ? scheduled() : !AsyncResult.isSuccess(threads)
			? h.view.style(s.screen).children(header, QueryView(h, threads, { label: "Loading mail", fill: true, retry: MailListMessage.PressedRetry(), ready: () => null }))
			: entries.length === 0
				? h.view.style(s.screen).children(header, EmptyState(h, searching
					? { title: query === "" ? "Search your mail" : "Nothing found", hint: query === "" ? "Words, people, or from: and has:attachment." : "Try fewer words, or search all mail." }
					: box === "inbox" ? { title: "You're all caught up", hint: "New mail shows here." } : { title: "Nothing here" }))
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
						list.list(h.scroll.style(s.list).contentContainerStyle(s.content).pipe(pageScroll(h, page))).children(
							PullToRefresh(h, { refreshing: model.refreshing, onRefresh: MailListMessage.Pulled() }),
							header,
							...list.items.map((index) => {
								const entry = entries[index]!
								return "group" in entry
									? list.item({ element: h.view.key(entry.key), index }).children(h.text.style(s.group).prop("role", "heading").children(entry.group))
									: list.item({ element: h.view.key(entry.key), index }).children(row(entry.thread, index === entries.length - 1 || "group" in entries[index + 1]!))
							}),
						),
				})

		// trash and spam move back to the inbox where the rest archive
		const away = box === "trash" || box === "spam"
		const picked = all.filter((t) => model.selected.includes(t.id))
		const tool = (label: string, icon: IconName, change: ThreadChange) =>
			Button(h, { label, iconOnly: true, emphasis: "ghost", icon: Icon(h, icon, { size: 20, color: theme.color.fg }), onPress: MailListMessage.PressedBulk({ change }) })
		const selectionBar = () =>
			h.view.style(s.selection).prop("role", "toolbar").prop("accessibilityLabel", "Selected conversations").children(
				Button(h, { label: "Clear selection", iconOnly: true, emphasis: "ghost", icon: Icon(h, "close", { size: 20, color: theme.color.fg }), onPress: MailListMessage.PressedClearSelection() }),
				h.text.style(s.selectionText).prop("accessibilityLiveRegion", "polite").children(`${model.selected.length} selected`),
				Button(h, { label: "All", size: "sm", emphasis: "ghost", onPress: MailListMessage.PressedSelectAll() }),
				away ? tool("Move to Inbox", "inbox", { _tag: "MoveToInbox" }) : tool("Archive", "archive", { _tag: "Archive" }),
				box !== "trash" && tool("Delete", "trash", { _tag: "Trash" }),
				picked.some((t) => t.unread) ? tool("Mark as read", "mail", { _tag: "Read", on: true }) : tool("Mark as unread", "mail", { _tag: "Read", on: false }),
			)

		return h.view.style(s.screen).children(
			selecting ? selectionBar() : searching && h.view.style(s.bar).children(
				TextField(h, { key: "search", label: "Search mail", value: model.search, placeholder: "from:priya has:attachment", onChange: (text) => MailListMessage.TypedSearch({ text }), onSubmit: MailListMessage.SubmittedSearch(), returnKey: "search", autoCapitalize: "none", testID: "mail-search" }),
			),
			body,
			!selecting && h.view.style(s.compose).children(
				Button(h, { label: "Compose", tone: "primary", size: "lg", icon: Icon(h, "pencil", { size: 16, color: theme.color.accentFg }), onPress: MailListMessage.PressedCompose() }),
			),
			Sheet(h, {
				key: "row-actions",
				open: acting !== undefined,
				title: acting?.subject ?? "",
				onOpenChange: (open) => (open ? undefined : MailListMessage.ClosedRowActions()),
				children: [menuRows(h, [
					{ _tag: "Item" as const, value: "select", label: "Select" },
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
