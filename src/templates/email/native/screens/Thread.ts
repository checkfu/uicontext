import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Icon } from "../../../../native/Icon.ts"
import { PageHeader } from "../../../../native/PageHeader.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { replyDraft, ReplyMode } from "../../components/drafts.ts"
import { bytes, fullTime } from "../../components/format.ts"
import { ChangeReceipt, displayName, Draft, type Message, Outgoing, snippetOf, systemBoxes, type Thread, ThreadChange } from "../../domain/Mail.ts"
import { GetThread } from "../../queries/GetThread.ts"
import { ChangeThreads, MarkRead } from "../commands.ts"
import { Compose } from "./Compose.ts"

// A conversation on a phone, pushed over its mailbox. Earlier messages fold to a line; a press opens
// one. The bar at the bottom archives, deletes, stars and replies; archiving or deleting goes back
// to the list with Undo in a toast.

const ThreadMessage = UiSchema.TaggedEnum({
	PressedBack: {},
	PressedMessage: { id: Schema.String },
	PressedChange: { change: ThreadChange, title: Schema.String, leaves: Schema.Boolean },
	SucceededChange: { receipt: ChangeReceipt, title: Schema.String, leaves: Schema.Boolean },
	FailedChange: { reason: Schema.String },
	PressedReply: { mode: ReplyMode },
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
})

const back = Router.Back.make().pipe(Command.asNoop)

const backLabel = (box: string, query: string | null) =>
	query !== null ? "Search" : box.startsWith("label:") ? "Label" : systemBoxes.find((b) => b.id === box)?.label ?? "Mail"

/** The newest message, and every unread one, starts open. */
const openByDefault = (thread: Thread, m: Message, index: number) => index === thread.messages.length - 1 || m.unread

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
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
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

export const ThreadScreen = Native.component({
	name: "ThreadScreen",
	props: ThreadProps,
	model: ThreadModel,
	message: ThreadMessage,
	reads: { theme: themeSource },
	queries: { thread: { query: GetThread, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: ($) => $.set({ toggled: [], replying: null, seq: 0, busy: false }).run(MarkRead.make({ id: $.props.id })),
	update: {
		PressedBack: ($) => $.run(back),
		PressedMessage: ($, { id }) => $.evolve({ toggled: (t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]) }),
		PressedChange: ($, { change, title, leaves }) =>
			$.model.busy ? $.model : $.evolve({ busy: leaves }).run(
				ChangeThreads.make({ ids: [$.props.id], change }).pipe(Command.match({
					onSuccess: (receipt) => ThreadMessage.SucceededChange({ receipt, title, leaves }),
					onFailure: (e) => ThreadMessage.FailedChange({ reason: e.reason }),
				})),
			),
		SucceededChange: ($, { receipt, title, leaves }) => {
			if (!leaves) return $.model
			return $.evolve({ busy: false }).send(ToastProvider, showToast({ id: `change:${receipt.id}`, title, variant: "success" })).run(back)
		},
		FailedChange: ($, { reason }) =>
			$.evolve({ busy: false }).send(ToastProvider, showToast({ id: `failed:${$.props.id}`, title: "Couldn't change it", description: reason, variant: "danger" })),
		PressedReply: ($, { mode }) => {
			const thread = AsyncResult.getOrElse($.queries.thread, () => null)
			const last = thread?.messages[thread.messages.length - 1]
			if (thread === null || last === undefined) return $.model
			const source = { thread: thread.id, subject: thread.subject, from: last.from, to: last.to, cc: last.cc, at: last.at, body: last.body }
			return $.evolve({ replying: replyDraft(mode, source, `r-${thread.id}-${$.model.seq}`, $.props.now, null), seq: (n) => n + 1 })
		},
		SentReply: ($, { outgoing }) =>
			$.evolve({ replying: null }).send(ToastProvider, showToast({ id: `send:${outgoing.id}`, title: "Sending…", variant: "success" })),
		ClosedReply: ($) => $.evolve({ replying: null }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { box, query, now } = h.props
		const result = h.queries.thread
		const header = (title: string) => PageHeader(h, { title, density: "compact", back: { label: backLabel(box, query), onPress: ThreadMessage.PressedBack() } })

		if (AsyncResult.isInitial(result)) {
			return h.view.style(s.screen).children(header(""), h.view.style(s.loading).children(Skeleton(h, { lines: 3 }), Skeleton(h, { shape: "rect", height: 120 })))
		}
		if (!AsyncResult.isSuccess(result)) {
			const missing = Option.exists(AsyncResult.error(result), (e) => e._tag === "MailNotFound")
			return h.view.style(s.screen).children(
				header(""),
				EmptyState(h, missing ? { title: "This conversation is gone", hint: "It may have been deleted." } : { title: "Couldn't load this conversation", hint: "Check your connection and go back." }),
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
			header(thread.subject),
			h.scroll.style(s.list).contentContainerStyle(s.content).children(thread.messages.map(message)),
			h.view.style(s.bar).children(
				h.view.style(s.tools).children(
					inInbox
						? tool("Archive", "archive", ThreadMessage.PressedChange({ change: { _tag: "Archive" }, title: "Archived", leaves: true }))
						: tool("Move to Inbox", "inbox", ThreadMessage.PressedChange({ change: { _tag: "MoveToInbox" }, title: "Moved to Inbox", leaves: true })),
					!thread.trash && tool("Delete", "trash", ThreadMessage.PressedChange({ change: { _tag: "Trash" }, title: "Moved to Trash", leaves: true })),
					tool(thread.starred ? "Unstar" : "Star", "star", ThreadMessage.PressedChange({ change: { _tag: "Star", on: !thread.starred }, title: "", leaves: false }), thread.starred),
				),
				Button(h, { label: "Reply", icon: Icon(h, "send", 16), onPress: ThreadMessage.PressedReply({ mode: "reply" }), testID: "thread-reply" }),
			),
			model.replying !== null && Compose(h, {
				key: model.replying.id,
				props: { draft: model.replying, title: "Reply" },
				onEmit: { Sent: ({ outgoing }) => ThreadMessage.SentReply({ outgoing }), Closed: () => ThreadMessage.ClosedReply() },
			}),
		)
	},
})
