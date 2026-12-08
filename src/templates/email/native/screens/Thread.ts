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
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { defaultSignature, replyDraft, ReplyMode } from "../../components/drafts.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { snoozeActions, threadActions } from "../../components/actions.ts"
import { bytes, eventSpan, fullTime, laterTime } from "../../components/format.ts"
import { type Address, ChangeReceipt, changeSentence, count, displayName, Draft, InviteResponse, isMe, Label, type Message, Outgoing, snippetOf, type Thread, ThreadChange } from "../../domain/Mail.ts"
import { GetThread } from "../../queries/GetThread.ts"
import { ListLabels } from "../../queries/ListLabels.ts"
import { BlockSender, ChangeThreads, CreateLabel, MarkRead, RespondInvite, Unsubscribe } from "../../writes.ts"
import { ReloadMail } from "../../queries/ReloadMail.ts"
import { Compose } from "./Compose.ts"
import { a11yState } from "../../../../native/AccessibilityState.ts"
import { Prose } from "../../../../native/Prose.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { TextField } from "../../../../native/TextField.ts"

// A conversation on a phone, pushed over its mailbox. Earlier messages fold to a line; a press opens
// one. The bar at the bottom archives, deletes, stars and replies, and More holds the rest: mark
// unread, labels, snooze, spam, blocking a sender, reply all and forward. A change that takes the
// conversation out of its box goes back to the list, with Undo in a toast. An invitation answers
// Going? in place, and a mailing list offers Unsubscribe; the labels sheet makes new labels.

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
	SentReply: { outgoing: Outgoing, title: Schema.String },
	ClosedReply: {},
	PickedResponse: { message: Schema.String, response: InviteResponse },
	Responded: {},
	FailedRespond: { message: Schema.String },
	PressedUnsubscribe: {},
	PressedConfirm: {},
	ClosedConfirm: {},
	Unsubscribed: { list: Schema.String },
	Blocked: { receipt: ChangeReceipt, name: Schema.String },
	TypedLabel: { name: Schema.String },
	PressedCreateLabel: {},
	CreatedLabel: { label: Label },
	FailedLabel: { reason: Schema.String },
})

const Confirm = Schema.Union([Schema.TaggedStruct("Unsubscribe", { list: Schema.String }), Schema.TaggedStruct("Block", { email: Schema.String, name: Schema.String })])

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
	/** a new label's name, typed in the labels sheet, and why it couldn't be made */
	newLabel: Schema.String,
	labelError: Schema.NullOr(Schema.String),
	/** answers to invitations, ahead of the refetch */
	responses: Schema.Record(Schema.String, InviteResponse),
	unsubscribed: Schema.Boolean,
	confirm: Schema.NullOr(Confirm),
})

/** The people who wrote in the conversation, me left out, each once. */
const senders = (thread: Thread): ReadonlyArray<Address> => {
	const seen = new Set<string>()
	return thread.messages.map((m) => m.from).filter((a) => !isMe(a) && !seen.has(a.email) && (seen.add(a.email), true))
}

const answers: ReadonlyArray<{ readonly value: InviteResponse; readonly label: string }> = [{ value: "yes", label: "Yes" }, { value: "maybe", label: "Maybe" }, { value: "no", label: "No" }]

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
	folded: { ...t.type.body, color: t.color.muted },
	files: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	file: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.md, paddingVertical: t.space.xs, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	fileName: { ...t.type.meta, color: t.color.fg },
	bar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, borderTopWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	tools: { flexDirection: "row", gap: t.space.xs },
	invite: { backgroundColor: t.color.panel, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, padding: t.space.lg, gap: t.space.md },
	inviteHead: { flexDirection: "row", gap: t.space.md },
	inviteDate: { width: 48, alignItems: "center", paddingVertical: t.space.xs, borderRadius: t.corner.control, backgroundColor: t.color.app },
	inviteMonth: { ...t.type.meta, color: t.color.danger, fontWeight: t.weight.semibold },
	inviteDay: { ...t.type.pageTitle, color: t.color.fg },
	inviteText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	inviteTitle: { ...t.type.cardTitle, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	mailingList: { gap: t.space.sm, paddingVertical: t.space.sm, alignItems: "flex-start" },
	sheet: { gap: t.space.lg },
	newLabel: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm },
	grow: { flex: 1, minWidth: 0 },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

/** Changes the conversation, and says so; one that leaves the box goes back to it. */
const changeOf = (id: string, change: ThreadChange, title: string, leaves: boolean) =>
	ChangeThreads.make({ ids: [id], change }).pipe(Command.match({
		onSuccess: (receipt) => ThreadMessage.SucceededChange({ receipt, title, leaves }),
		onFailure: (e) => ThreadMessage.FailedChange({ reason: e.reason }),
	}))

/** A reply, reply to all or forward of the newest message. */
const replyTo = (thread: Thread, mode: ReplyMode, seq: number, now: string, signature: string | null) => {
	const last = thread.messages[thread.messages.length - 1]
	if (last === undefined) return null
	const source = { thread: thread.id, subject: thread.subject, from: last.from, to: last.to, cc: last.cc, at: last.at, body: last.body }
	return replyDraft(mode, source, `r-${thread.id}-${seq}`, now, signature)
}

export const ThreadScreen = Native.component({
	name: "ThreadScreen",
	props: ThreadProps,
	model: ThreadModel,
	message: ThreadMessage,
	reads: { theme: themeSource },
	queries: { thread: { query: GetThread, args: ({ props }) => ({ id: props.id }) }, labels: { query: ListLabels, args: () => ({}) }, settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: ($) => $.set({ toggled: [], replying: null, seq: 0, busy: false, labeling: null, newLabel: "", labelError: null, responses: {}, unsubscribed: false, confirm: null }).run(MarkRead.make({ id: $.props.id })),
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
			if (value === "labels") return $.evolve({ labeling: thread.labels, newLabel: "", labelError: null })
			if (value === "unsubscribe") return thread.list === null ? $.model : $.evolve({ confirm: { _tag: "Unsubscribe", list: thread.list.name } })
			if (value.startsWith("block:")) {
				const sender = senders(thread).find((a) => `block:${a.email}` === value)
				return sender === undefined ? $.model : $.evolve({ confirm: { _tag: "Block", email: sender.email, name: displayName(sender) } })
			}
			if (value === "replyAll" || value === "forward") return $.evolve({ replying: replyTo(thread, value, $.model.seq, $.props.now, defaultSignature($.queries.settings)), seq: (n) => n + 1 })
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
		TypedLabel: ($, { name }) => $.evolve({ newLabel: name, labelError: null }),
		PressedCreateLabel: ($) => {
			const name = $.model.newLabel.trim()
			return name === "" ? $.model : $.run(CreateLabel.make({ name }).pipe(Command.match({
				onSuccess: (label) => ThreadMessage.CreatedLabel({ label }),
				onFailure: (e) => ThreadMessage.FailedLabel({ reason: e.reason }),
			})))
		},
		// a new label starts picked
		CreatedLabel: ($, { label }) => $.evolve({ newLabel: "", labelError: null, labeling: (l) => (l === null ? l : [...l, label.id]) }),
		FailedLabel: ($, { reason }) => $.evolve({ labelError: reason }),
		PickedResponse: ($, { message, response }) => $.evolve({ responses: (r) => ({ ...r, [message]: response }) }).run(RespondInvite.make({ message, response }).pipe(Command.match({
			onSuccess: () => ThreadMessage.Responded(),
			onFailure: () => ThreadMessage.FailedRespond({ message }),
		}))),
		Responded: ($) => $.model,
		FailedRespond: ($, { message }) => $.evolve({ responses: (r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== message)) })
			.send(ToastProvider, showToast({ id: `respond:${message}`, title: "Couldn't send your answer", variant: "danger" })),
		PressedUnsubscribe: ($) => {
			const thread = AsyncResult.getOrElse($.queries.thread, () => null)
			return thread?.list === null || thread === null ? $.model : $.evolve({ confirm: { _tag: "Unsubscribe", list: thread.list.name } })
		},
		ClosedConfirm: ($) => $.evolve({ confirm: null }),
		PressedConfirm: ($) => {
			const confirm = $.model.confirm
			if (confirm === null) return $.model
			if (confirm._tag === "Unsubscribe") {
				return $.evolve({ confirm: null, unsubscribed: true }).run(Unsubscribe.make({ thread: $.props.id }).pipe(Command.map(() => ThreadMessage.Unsubscribed({ list: confirm.list }))))
			}
			return $.evolve({ confirm: null, busy: true }).run(BlockSender.make({ email: confirm.email }).pipe(Command.match({
				onSuccess: (receipt) => ThreadMessage.Blocked({ receipt, name: confirm.name }),
				onFailure: (e) => ThreadMessage.FailedChange({ reason: e.reason }),
			})))
		},
		Unsubscribed: ($, { list }) => $.send(ToastProvider, showToast({ id: `unsubscribed:${list}`, title: `Unsubscribed from ${list}`, variant: "success" })),
		// blocking moves the conversation to Spam, so it goes back to its box, with Undo
		Blocked: ($, { receipt, name }) => $.evolve({ busy: false })
			.send(ToastProvider, showToast({ id: `change:${receipt.id}`, title: `Blocked ${name}`, description: "Their mail goes to Spam.", variant: "success" }))
			.run(back),
		PressedReply: ($, { mode }) => {
			const thread = AsyncResult.getOrElse($.queries.thread, () => null)
			return thread === null ? $.model : $.evolve({ replying: replyTo(thread, mode, $.model.seq, $.props.now, defaultSignature($.queries.settings)), seq: (n) => n + 1 })
		},
		SentReply: ($, { outgoing, title }) =>
			$.evolve({ replying: null }).send(ToastProvider, showToast({ id: `send:${outgoing.id}`, title, variant: "success" })),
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
			const card = Pressable(h, { onPress: ThreadMessage.PressedMessage({ id: m.id }), props: { ...pressFeedback(s.cardPressed) } })
				.style(s.card)
				.prop("role", "button")
				.prop("accessibilityLabel", `${displayName(m.from)}, ${when}${open ? "" : `. ${snippetOf(m.body)}`}`)
				.prop("accessibilityState", a11yState({ expanded: open }))
				.prop("testID", `message-${m.id}`)
				.children(
					h.view.style(s.head).children(
						h.text.style(s.from).prop("numberOfLines", 1).children(displayName(m.from)),
						h.text.style(s.time).children(when),
					),
					open && m.to.length > 0 && h.text.style(s.to).prop("numberOfLines", 1).children(`to ${[...m.to, ...m.cc].map(displayName).join(", ")}`),
					open
						? Prose(h, { key: `body-${m.id}`, props: { text: m.body, size: "reading" } })
						: h.text.style(s.folded).prop("numberOfLines", 1).children(snippetOf(m.body)),
					open && m.attachments.length > 0 && h.view.style(s.files).children(m.attachments.map((a) =>
						h.view.key(a.id).style(s.file).children(Icon(h, "files", 14), h.text.style(s.fileName).prop("numberOfLines", 1).children(`${a.name} · ${bytes(a.size)}`)))),
				)
			// the invitation sits outside the card, so its answers aren't folded into the card's button
			return h.view.key(m.id).style({ gap: theme.space.sm }).children(card, open && m.invite !== null && invitation(m))
		}
		const invitation = (m: Message) => {
			const invite = m.invite!
			const start = new Date(invite.start)
			const response = model.responses[m.id] ?? invite.response
			return h.view.style(s.invite).prop("testID", `invite-${m.id}`).children(
				h.view.style(s.inviteHead).children(
					h.view.style(s.inviteDate).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
						h.text.style(s.inviteMonth).children(formatTime(start, {}, { month: "short" })),
						h.text.style(s.inviteDay).children(formatTime(start, {}, { day: "numeric" })),
					),
					h.view.style(s.inviteText).children(
						h.text.style(s.inviteTitle).prop("role", "heading").children(invite.title),
						h.text.style(s.meta).children(eventSpan(invite.start, invite.end)),
						invite.location !== null && h.text.style(s.meta).children(invite.location),
						h.text.style(s.meta).children(`${displayName(invite.organizer)} is organizing · ${count(invite.guests, "guest", "guests")}`),
					),
				),
				SegmentedControl(h, {
					key: `going-${m.id}`,
					label: "Going?",
					fullWidth: true,
					value: response,
					options: answers,
					onChange: (value) => ThreadMessage.PickedResponse({ message: m.id, response: answers.find((x) => x.value === value)?.value ?? "maybe" }),
					testID: `going-${m.id}`,
				}),
			)
		}
		const list = thread.list !== null && !thread.list.unsubscribed && !model.unsubscribed ? thread.list : null
		const confirm = model.confirm
		const inInbox = thread.inbox && !thread.trash && !thread.spam
		const tool = (label: string, icon: Parameters<typeof Icon>[1], onPress: typeof ThreadMessage.Type, on = false) =>
			Button(h, { label, iconOnly: true, emphasis: "ghost", icon: Icon(h, icon, { size: 20, ...(on ? { color: theme.color.warning } : {}) }), onPress, disabled: model.busy, testID: `thread-${label.toLowerCase().replace(/\s+/gu, "-")}` },
				on ? { selected: true } : undefined)

		return h.view.style(s.screen).children(
			h.scroll.style(s.list).contentContainerStyle(s.content).children(
				h.text.style(s.subject).prop("role", "heading").children(thread.subject),
				...thread.messages.map(message),
				list !== null && h.view.key("list").style(s.mailingList).children(
					h.text.style(s.meta).children(`You get this because you're subscribed to ${list.name}.`),
					Button(h, { label: "Unsubscribe", size: "sm", onPress: ThreadMessage.PressedUnsubscribe(), testID: "thread-unsubscribe" }),
				),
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
								...(list === null ? [] : [{ _tag: "Item" as const, value: "unsubscribe", label: "Unsubscribe" }]),
								...senders(thread).slice(0, 3).map((a) => ({ _tag: "Item" as const, value: `block:${a.email}`, label: `Block ${displayName(a)}` })),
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
				children: [h.view.key("labels").style(s.sheet).children(
					CheckboxGroup(h, {
						legend: "Label this conversation",
						options: AsyncResult.getOrElse(h.queries.labels, () => []).map((l) => ({ value: l.id, label: l.name })),
						value: model.labeling ?? [],
						onChange: (labels) => ThreadMessage.ChangedLabels({ labels }),
					}),
					h.view.style(s.newLabel).children(
						h.view.style(s.grow).children(TextField(h, { key: "new-label", label: "New label", value: model.newLabel, placeholder: "Newsletters", autoCapitalize: "words", onChange: (name) => ThreadMessage.TypedLabel({ name }), onSubmit: ThreadMessage.PressedCreateLabel(), ...(model.labelError === null ? {} : { error: model.labelError }), testID: "new-label" })),
						Button(h, { label: "Create", disabled: model.newLabel.trim() === "", onPress: ThreadMessage.PressedCreateLabel(), testID: "create-label" }),
					),
				)],
				footer: [
					Button(h, { label: "Cancel", emphasis: "ghost", onPress: ThreadMessage.ClosedLabels() }).key("cancel"),
					Button(h, { label: "Save", tone: "accent", onPress: ThreadMessage.PressedSaveLabels() }).key("save"),
				],
			}),
			Sheet(h, {
				key: "confirm",
				open: confirm !== null,
				title: confirm?._tag === "Block" ? `Block ${confirm.name}?` : `Unsubscribe from ${confirm?.list ?? "this list"}?`,
				description: confirm?._tag === "Block" ? `Mail from ${confirm.email} will go to Spam, starting with what's here. You can undo this.` : "You'll stop getting its mail. What's already here stays.",
				onOpenChange: (open) => (open ? undefined : ThreadMessage.ClosedConfirm()),
				children: [],
				footer: [
					Button(h, { label: "Cancel", emphasis: "ghost", onPress: ThreadMessage.ClosedConfirm() }).key("cancel"),
					Button(h, { label: confirm?._tag === "Block" ? "Block" : "Unsubscribe", tone: confirm?._tag === "Block" ? "danger" : "accent", onPress: ThreadMessage.PressedConfirm(), testID: "confirm" }).key("confirm"),
				],
			}),
			model.replying !== null && Compose(h, {
				key: model.replying.id,
				props: { draft: model.replying, title: model.replying.subject.startsWith("Fwd:") ? "Forward" : "Reply", now },
				onEmit: { Sent: ({ outgoing, title }) => ThreadMessage.SentReply({ outgoing, title }), Closed: () => ThreadMessage.ClosedReply() },
			}),
		)
	},
})
