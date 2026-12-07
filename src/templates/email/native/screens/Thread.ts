import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { Button } from "../../../../native/Button.ts"
import { CheckboxGroup } from "../../../../native/CheckboxGroup.ts"
import { Menu } from "../../../../native/Menu.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Icon } from "../../../../native/Icon.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { replyDraft, ReplyMode } from "../../components/drafts.ts"
import { snoozeActions, threadActions } from "../../components/actions.ts"
import { bytes, fullTime, laterTime } from "../../components/format.ts"
import { ChangeReceipt, changeSentence, displayName, Draft, type Message, Outgoing, snippetOf, type Thread, ThreadChange } from "../../domain/Mail.ts"
import { GetThread } from "../../queries/GetThread.ts"
import { ListLabels } from "../../queries/ListLabels.ts"
import { ChangeThreads, MarkRead } from "../../writes.ts"
import { ReloadMail } from "../../queries/ReloadMail.ts"
import { Compose } from "./Compose.ts"

// A conversation on a phone, pushed over its mailbox. Earlier messages fold to a line; a press opens
// one. The bar at the bottom archives, deletes, stars and replies, and More holds the rest: mark
// unread, labels, snooze, spam, reply all and forward. A change that takes the conversation out of
// its box goes back to the list, with Undo in a toast.

const ThreadMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedMessage: { id: Schema.String },
	PressedChange: { change: ThreadChange, title: Schema.String, leaves: Schema.Boolean },
	SucceededChange: { receipt: ChangeReceipt, title: Schema.String, leaves: Schema.Boolean },
	FailedChange: { reason: Schema.String },
	PressedReply: { mode: ReplyMode },
	/** a pick from the More menu: an action's id, a snooze, Labels, Reply all or Forward */
	PickedMore: { value: Schema.String },
	ChangedLabels: { labels: Schema.Array(Schema.String) },
	PressedSaveLabels: {},
	ClosedLabels: {},
	SentReply: { outgoing: Outgoing },
	ClosedReply: {},
})

const ThreadProps = Schema.Struct({
	/** the mailbox it was opened from: a system box's id or `label:<id>` */
	box: Schema.String,
	id: Schema.String,
	query: Schema.NullOr(Schema.String),
	now: Schema.String,
})

const ThreadModel = Schema.Struct({
	/** messages opened or folded by a press, beside the ones open by default */
	toggled: Schema.Array(Schema.String),
	replying: Schema.NullOr(Draft),
	seq: Schema.Number,
	busy: Schema.Boolean,
	/** the labels being picked, while the sheet is open */
	labeling: Schema.NullOr(Schema.Array(Schema.String)),
})

const back = Router.Back.make().pipe(Command.asNoop)


/** The newest message, and every unread one, starts open. */
const openByDefault = (thread: Thread, m: Message, index: number) => index === thread.messages.length - 1 || m.unread

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
	subject: { ...t.type.pageTitle, fontSize: t.font.xl, color: t.color.fg, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	content: { paddingHorizontal: t.space.lg, paddingBottom: t.space.xl, gap: t.space.md },
	card: { backgroundColor: t.color.panel, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, padding: t.space.lg, gap: t.space.sm },
	cardPressed: { backgroundColor: t.color.hover },
	head: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	from: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.semibold, color: t.color.fg, flex: 1 },
	time: { ...t.type.meta, color: t.color.muted },
	to: { ...t.type.meta, color: t.color.muted },
	body: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	folded: { ...t.type.body, color: t.color.muted },
	files: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	file: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.md, paddingVertical: t.space.xs, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	fileName: { ...t.type.meta, color: t.color.fg },
	bar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, borderTopWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	tools: { flexDirection: "row", gap: t.space.xs },
} as const))

/** Changes the conversation, and says so; one that leaves the box goes back to it. */
const changeOf = (id: string, change: ThreadChange, title: string, leaves: boolean) =>
	ChangeThreads.make({ ids: [id], change }).pipe(Command.match({
		onSuccess: (receipt) => ThreadMessage.SucceededChange({ receipt, title, leaves }),
		onFailure: (e) => ThreadMessage.FailedChange({ reason: e.reason }),
	}))

/** A reply, reply to all or forward of the newest message. */
const replyTo = (thread: Thread, mode: ReplyMode, seq: number, now: string) => {
	const last = thread.messages[thread.messages.length - 1]
	if (last === undefined) return null
	const source = { thread: thread.id, subject: thread.subject, from: last.from, to: last.to, cc: last.cc, at: last.at, body: last.body }
	return replyDraft(mode, source, `r-${thread.id}-${seq}`, now, null)
}

export const ThreadScreen = Native.component({
	name: "ThreadScreen",
	props: ThreadProps,
	model: ThreadModel,
	message: ThreadMessage,
	reads: { theme: themeSource },
	queries: { thread: { query: GetThread, args: ({ props }) => ({ id: props.id }) }, labels: { query: ListLabels, args: () => ({}) } },
}).make({
	init: ($) => $.set({ toggled: [], replying: null, seq: 0, busy: false, labeling: null }).run(MarkRead.make({ id: $.props.id })),
	update: {
		PressedRetry: ($) => $.run(ReloadMail.make()),
		PressedMessage: ($, { id }) => $.evolve({ toggled: (t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]) }),
		PressedChange: ($, { change, title, leaves }) => ($.model.busy ? $.model : $.evolve({ busy: leaves }).run(changeOf($.props.id, change, title, leaves))),
		SucceededChange: ($, { receipt, title, leaves }) => {
			// a star is its own undo; the rest say what happened, with Undo
			const told = title === "" ? $.evolve({ busy: false }) : $.evolve({ busy: false }).send(ToastProvider, showToast({ id: `change:${receipt.id}`, title, variant: "success" }))
			return leaves ? told.run(back) : told
		},
		FailedChange: ($, { reason }) =>
			$.evolve({ busy: false }).send(ToastProvider, showToast({ id: `failed:${$.props.id}`, title: "Couldn't change it", description: reason, variant: "danger" })),
		PickedMore: ($, { value }) => {
			const thread = AsyncResult.getOrElse($.queries.thread, () => null)
			if (thread === null) return $.model
			if (value === "labels") return $.evolve({ labeling: thread.labels })
			if (value === "replyAll" || value === "forward") return $.evolve({ replying: replyTo(thread, value, $.model.seq, $.props.now), seq: (n) => n + 1 })
			const action = [...threadActions(thread), ...snoozeActions($.props.now)].find((a) => a.id === value)
			if (action === undefined) return $.model
			const labels = AsyncResult.getOrElse($.queries.labels, () => [])
			const title = changeSentence(action.change, 1, (id) => labels.find((l) => l.id === id)?.name ?? id, (iso) => laterTime(iso, $.props.now))
			return $.model.busy ? $.model : $.evolve({ busy: action.leaves }).run(changeOf($.props.id, action.change, title, action.leaves))
		},
		ChangedLabels: ($, { labels }) => $.evolve({ labeling: labels }),
		PressedSaveLabels: ($) => {
			const thread = AsyncResult.getOrElse($.queries.thread, () => null)
			const picked = $.model.labeling
			if (thread === null || picked === null) return $.model
			const add = picked.filter((l) => !thread.labels.includes(l))
			const remove = thread.labels.filter((l) => !picked.includes(l))
			const closed = $.evolve({ labeling: null })
			if (add.length === 0 && remove.length === 0) return closed
			const labels = AsyncResult.getOrElse($.queries.labels, () => [])
			const labelChange = { _tag: "Labels" as const, add, remove }
			const title = changeSentence(labelChange, 1, (id) => labels.find((l) => l.id === id)?.name ?? id, (iso) => laterTime(iso, $.props.now))
			// leaving the label it was opened from takes it out of that box
			const leaves = remove.some((l) => $.props.box === `label:${l}`)
			return closed.evolve({ busy: leaves }).run(changeOf($.props.id, labelChange, title, leaves))
		},
		ClosedLabels: ($) => $.evolve({ labeling: null }),
		PressedReply: ($, { mode }) => {
			const thread = AsyncResult.getOrElse($.queries.thread, () => null)
			return thread === null ? $.model : $.evolve({ replying: replyTo(thread, mode, $.model.seq, $.props.now), seq: (n) => n + 1 })
		},
		SentReply: ($, { outgoing }) =>
			$.evolve({ replying: null }).send(ToastProvider, showToast({ id: `send:${outgoing.id}`, title: "Sending…", variant: "success" })),
		ClosedReply: ($) => $.evolve({ replying: null }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { now } = h.props
		const result = h.queries.thread

		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the conversation", fill: true, retry: ThreadMessage.PressedRetry(), copy: { MailNotFound: { sentence: "This conversation is gone.", nextStep: "It may have been deleted." } }, ready: () => null }),
			)
		}
		const thread = result.value
		const message = (m: Message, index: number) => {
			const open = openByDefault(thread, m, index) !== model.toggled.includes(m.id)
			const when = fullTime(m.at, now)
			return Pressable(h, { onPress: ThreadMessage.PressedMessage({ id: m.id }), props: { pressedStyle: s.cardPressed } })
				.key(m.id)
				.style(s.card)
				.prop("role", "button")
				.prop("accessibilityLabel", `${displayName(m.from)}, ${when}${open ? "" : `. ${snippetOf(m.body)}`}`)
				.prop("accessibilityState", { expanded: open })
				.prop("testID", `message-${m.id}`)
				.children(
					h.view.style(s.head).children(
						h.text.style(s.from).prop("numberOfLines", 1).children(displayName(m.from)),
						h.text.style(s.time).children(when),
					),
					open && m.to.length > 0 && h.text.style(s.to).prop("numberOfLines", 1).children(`to ${[...m.to, ...m.cc].map(displayName).join(", ")}`),
					open
						? h.text.style(s.body).prop("selectable", true).children(m.body)
						: h.text.style(s.folded).prop("numberOfLines", 1).children(snippetOf(m.body)),
					open && m.attachments.length > 0 && h.view.style(s.files).children(m.attachments.map((a) =>
						h.view.key(a.id).style(s.file).children(Icon(h, "files", 14), h.text.style(s.fileName).prop("numberOfLines", 1).children(`${a.name} · ${bytes(a.size)}`)))),
				)
		}
		const inInbox = thread.inbox && !thread.trash && !thread.spam
		const tool = (label: string, icon: Parameters<typeof Icon>[1], onPress: typeof ThreadMessage.Type, on = false) =>
			Button(h, { label, iconOnly: true, emphasis: "ghost", icon: Icon(h, icon, { size: 20, ...(on ? { color: theme.color.warning } : {}) }), onPress, disabled: model.busy, testID: `thread-${label.toLowerCase().replace(/\s+/gu, "-")}` },
				on ? { selected: true } : undefined)

		return h.view.style(s.screen).children(
			h.scroll.style(s.list).contentContainerStyle(s.content).children(
				h.text.style(s.subject).prop("role", "heading").children(thread.subject),
				...thread.messages.map(message),
			),
			h.view.style(s.bar).children(
				h.view.style(s.tools).children(
					inInbox
						? tool("Archive", "archive", ThreadMessage.PressedChange({ change: { _tag: "Archive" }, title: "Archived", leaves: true }))
						: tool("Move to Inbox", "inbox", ThreadMessage.PressedChange({ change: { _tag: "MoveToInbox" }, title: "Moved to Inbox", leaves: true })),
					!thread.trash && tool("Delete", "trash", ThreadMessage.PressedChange({ change: { _tag: "Trash" }, title: "Moved to Trash", leaves: true })),
					tool(thread.starred ? "Unstar" : "Star", "star", ThreadMessage.PressedChange({ change: { _tag: "Star", on: !thread.starred }, title: "", leaves: false }), thread.starred),
					Menu(h, {
						key: "more",
						props: {
							label: "More",
							iconOnly: true,
							emphasis: "ghost",
							disabled: model.busy,
							entries: [
								// the bar has archive, delete and star; the rest are here
								...threadActions(thread).filter((a) => a.id !== "archive" && a.id !== "inbox" && a.id !== "trash" && a.id !== "star")
									.map((a) => ({ _tag: "Item" as const, value: a.id, label: a.label })),
								{ _tag: "Item", value: "labels", label: "Labels…" },
								{ _tag: "Submenu", value: "snooze", label: "Snooze", entries: snoozeActions(now).map((a) => ({ _tag: "Item" as const, value: a.id, label: a.label })) },
								{ _tag: "Separator" },
								{ _tag: "Item", value: "replyAll", label: "Reply all" },
								{ _tag: "Item", value: "forward", label: "Forward" },
							],
						},
						onEmit: only({ RequestedPick: ({ value }) => ThreadMessage.PickedMore({ value }) }),
					}),
				),
				Button(h, { label: "Reply", icon: Icon(h, "send", 16), onPress: ThreadMessage.PressedReply({ mode: "reply" }), testID: "thread-reply" }),
			),
			Sheet(h, {
				key: "labels",
				open: model.labeling !== null,
				title: "Labels",
				onOpenChange: (open) => (open ? undefined : ThreadMessage.ClosedLabels()),
				children: [CheckboxGroup(h, {
					legend: "Label this conversation",
					options: AsyncResult.getOrElse(h.queries.labels, () => []).map((l) => ({ value: l.id, label: l.name })),
					value: model.labeling ?? [],
					onChange: (labels) => ThreadMessage.ChangedLabels({ labels }),
				})],
				footer: [
					Button(h, { label: "Cancel", emphasis: "ghost", onPress: ThreadMessage.ClosedLabels() }).key("cancel"),
					Button(h, { label: "Save", tone: "accent", onPress: ThreadMessage.PressedSaveLabels() }).key("save"),
				],
			}),
			model.replying !== null && Compose(h, {
				key: model.replying.id,
				props: { draft: model.replying, title: model.replying.subject.startsWith("Fwd:") ? "Forward" : "Reply" },
				onEmit: { Sent: ({ outgoing }) => ThreadMessage.SentReply({ outgoing }), Closed: () => ThreadMessage.ClosedReply() },
			}),
		)
	},
})
