import * as Native from "@effect/ui-native/Native"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Command, Router, Subscription, UiSchema } from "effect/ui"
import { Duration, Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { ChannelMessage, NotifyLevel, toggleReaction } from "../../../../Channel.core.ts"
import { Actor } from "../../../../domain/Actor.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../locale/key.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { AvatarGroup } from "../../../../native/AvatarGroup.ts"
import { formatCount, formatList } from "../../../../domain/Format.ts"
import { Button } from "../../../../native/Button.ts"
import { GroupedRow, GroupedSection } from "../../../../native/GroupedList.ts"
import { Icon } from "../../../../native/Icon.ts"
import { Composer } from "../../../../native/Composer.ts"
import { CheckboxGroup } from "../../../../native/CheckboxGroup.ts"
import { DatePicker } from "../../../../native/DatePicker.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { TimePicker } from "../../../../native/TimePicker.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { TextField } from "../../../../native/TextField.ts"
import { Channel } from "../../../../native/Channel.ts"
import { ChatScreen, ConversationView } from "../../../../native/Conversation.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { ChannelChange, ChannelEdit, channelChangeNote, channelEditOf, channelEditProblem, channelNameOf, typingIn, agentsIn, chatCommands, shortcutsOf, slashIn, slashPost, type Conversation, conversationLabel, forwardTargets, type ConversationDetail, MessagesTag, type Person, SavedTag, ScheduledTag, ToolsTag, WorkspaceTag } from "../../domain/Chat.ts"
import { RunSlash } from "../../queries/Slash.ts"
import { AnswerWorkflowForm, CancelWorkflowRun, GetWorkflowForms, GetWorkflows, RunWorkflow } from "../../queries/Workflows.ts"
import { WorkflowForm } from "../../../../native/WorkflowForm.ts"
import { ChangeChannel } from "../../queries/ChangeChannel.ts"
import { fromLocalInput, sendLaterChoices, timeProblem, toLocalInput, whenPhrase } from "../../domain/Schedule.ts"
import { GetScheduled } from "../../queries/GetScheduled.ts"
import { GetDraft, KeepDraft } from "../../queries/SaveDraft.ts"
import { ActOnCard } from "../../queries/ActOnMessage.ts"
import { TranslateConversation } from "../../queries/Translate.ts"
import { SetNotify, SetPush } from "../../queries/Notify.ts"
import { chatEvents } from "../../queries/ChatEvents.ts"
import { GetConversation } from "../../queries/GetConversation.ts"
import { GetMe } from "../../queries/GetMe.ts"
import { FollowThread } from "../../queries/FollowThread.ts"
import { GetThread } from "../../queries/GetThread.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { TeamChatRoute } from "../../routes.ts"
import { sharedFiles } from "../../domain/Files.ts"
import { presenceLine } from "../../domain/Presence.ts"
import { Chat } from "../../services/Chat.ts"
import { Loaded } from "../Loaded.ts"
import { ChannelTools } from "./ChannelTools.ts"

// A conversation on a phone, or a thread in one: the native Channel, newest at the bottom, with the
// composer pinned above the keyboard. A message's replies open its thread as a screen of its own; a
// long press offers reactions, save, pin, edit, mark unread and delete. What the reader sends shows at
// once until it's stored; an agent named with "@" answers where it was asked. A conversation with an
// agent reads as bubbles. A channel has Canvas and List tabs beside its messages, and Send's menu
// sends a message later.

export const ConversationScreenMessage = UiSchema.TaggedEnum({
	Sent: { text: Schema.String, broadcast: Schema.Boolean },
	/** a slash command settled: what happened, or why not */
	RanSlash: { note: Schema.NullOr(Schema.String), reason: Schema.NullOr(Schema.String) },
	Drafted: { text: Schema.String },
	PressedThread: { id: Schema.String },
	/** the reader scrolled to the top of what's loaded */
	ReachedEarlier: {},
	/** the reader scrolled to the end of a window around a linked message */
	ReachedLater: {},
	PressedFollow: { on: Schema.Boolean },
	PressedRetry: {},
	PressedResend: { id: Schema.String },
	Reacted: { message: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	SettledReaction: { key: Schema.Number },
	Edited: { id: Schema.String, body: Schema.String },
	Deleted: { id: Schema.String },
	Saved: { id: Schema.String, on: Schema.Boolean },
	Pinned: { id: Schema.String, on: Schema.Boolean },
	PressedForward: { id: Schema.String },
	PressedMessageAction: { id: Schema.String, action: Schema.String },
	PressedTranslate: { on: Schema.Boolean },
	PickedForwardTo: { to: Schema.String },
	ChangedForwardNote: { note: Schema.String },
	PressedSendForward: {},
	ClosedForward: {},
	Forwarded: {},
	PressedJoin: {},
	PressedDetails: {},
	PressedFiles: {},
	PickedNotify: { value: Schema.String },
	PickedPush: { value: Schema.String },
	ClosedDetails: {},
	PickedNewMembers: { people: Schema.Array(Schema.String) },
	PressedAddMembers: {},
	PressedLeave: {},
	AnsweredDetails: { left: Schema.Boolean, reason: Schema.NullOr(Schema.String) },
	PressedEditChannel: {},
	ChangedChannelEdit: { edit: ChannelEdit },
	PressedSaveChannel: {},
	PressedCancelEditChannel: {},
	PressedArchiveChannel: { archived: Schema.Boolean },
	PressedDeleteChannel: {},
	PressedConfirmDeleteChannel: {},
	ClosedDeleteChannel: {},
	/** a rename, archive or delete settled: done, or why not */
	ChangedChannel: { change: ChannelChange, name: Schema.String, reason: Schema.NullOr(Schema.String) },
	Joined: { reason: Schema.NullOr(Schema.String) },
	FailedForward: { reason: Schema.String },
	MarkedUnread: { id: Schema.String },
	Posted: { id: Schema.String },
	FailedPost: { id: Schema.String, reason: Schema.String },
	Answered: {},
	ChangedTyping: { actor: Actor, on: Schema.Boolean },
	PickedTab: { tab: Schema.String },
	RequestedSchedule: { preset: Schema.String, text: Schema.String },
	ChangedScheduleText: { text: Schema.String },
	PickedScheduleDay: { day: Schema.NullOr(Schema.String) },
	PickedScheduleTime: { time: Schema.NullOr(Schema.String) },
	PressedConfirmSchedule: {},
	ClosedSchedule: {},
	Scheduled: { id: Schema.String, at: Schema.String },
	FailedSchedule: { id: Schema.String, reason: Schema.String },
	PressedScheduled: {},
	PickedWorkflow: { id: Schema.String },
	StartedWorkflow: { run: Schema.String },
	FailedWorkflow: { reason: Schema.String },
	PressedFillWorkflowForm: { run: Schema.String },
	ClosedWorkflowForm: {},
	SubmittedWorkflowForm: { answers: Schema.Record(Schema.String, Schema.String) },
	SkippedWorkflowForm: {},
	SettledWorkflowForm: { problem: Schema.NullOr(Schema.String) },
})
type ConversationScreenMessage = typeof ConversationScreenMessage.Type

const PAGE = 60

/** Posts a message, or a reply when it has a `parent`. */
export class PostMessage extends Command.Service<PostMessage>()("team-chat/native/PostMessage", {
	args: { conversation: Schema.String, id: Schema.String, body: Schema.String, at: Schema.String, parent: Schema.optional(Schema.String), broadcast: Schema.optional(Schema.Boolean) },
	success: ConversationScreenMessage,
	mode: "queue",
	invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (post) =>
		chat.post(post).pipe(Effect.match({
			onSuccess: () => ConversationScreenMessage.Posted({ id: post.id }),
			onFailure: ({ reason }) => ConversationScreenMessage.FailedPost({ id: post.id, reason }),
		}))))
}

/** Puts a message in the queue to go out at `at`. */
export class ScheduleMessage extends Command.Service<ScheduleMessage>()("team-chat/native/ScheduleMessage", {
	args: { id: Schema.String, conversation: Schema.String, parent: Schema.NullOr(Schema.String), body: Schema.String, at: Schema.String },
	success: ConversationScreenMessage,
	invalidates: () => [ScheduledTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (message) =>
		chat.schedule(message).pipe(Effect.match({
			onSuccess: () => ConversationScreenMessage.Scheduled({ id: message.id, at: message.at }),
			onFailure: ({ reason }) => ConversationScreenMessage.FailedSchedule({ id: message.id, reason }),
		}))))
}

/** Adds people to the channel, or takes the reader out of it. */
export class ChangeChannelMembers extends Command.Service<ChangeChannelMembers>()("team-chat/native/ChangeChannelMembers", {
	args: { id: Schema.String, add: Schema.Array(Schema.String) },
	success: ConversationScreenMessage,
	invalidates: () => [MessagesTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ id, add }) => {
		const leaving = add.length === 0
		return (leaving ? chat.leave(id) : chat.addMembers(id, add)).pipe(Effect.match({
			onSuccess: () => ConversationScreenMessage.AnsweredDetails({ left: leaving, reason: null }),
			onFailure: ({ reason }) => ConversationScreenMessage.AnsweredDetails({ left: leaving, reason }),
		}))
	}))
}

/** The reader joins the public channel they're reading. */
export class JoinConversation extends Command.Service<JoinConversation>()("team-chat/native/JoinConversation", {
	args: { id: Schema.String },
	success: ConversationScreenMessage,
	invalidates: () => [MessagesTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ id }) =>
		chat.join(id).pipe(Effect.match({
			onSuccess: () => ConversationScreenMessage.Joined({ reason: null }),
			onFailure: ({ reason }) => ConversationScreenMessage.Joined({ reason }),
		}))))
}

/** Posts a note in another conversation, quoting a message. */
export class ForwardMessage extends Command.Service<ForwardMessage>()("team-chat/native/ForwardMessage", {
	args: { to: Schema.String, id: Schema.String, body: Schema.String, at: Schema.String, message: Schema.String },
	success: ConversationScreenMessage,
	invalidates: () => [MessagesTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ to, id, body, at, message }) =>
		chat.post({ conversation: to, id, body, at, forward: message }).pipe(Effect.match({
			onSuccess: () => ConversationScreenMessage.Forwarded(),
			onFailure: ({ reason }) => ConversationScreenMessage.FailedForward({ reason }),
		}))))
}

/** Asks an agent named in a message; its answer lands where the question was. */
export class AskAgent extends Command.Service<AskAgent>()("team-chat/native/AskAgent", {
	args: { conversation: Schema.String, parent: Schema.NullOr(Schema.String), agent: Schema.String, question: Schema.String, id: Schema.String, at: Schema.String },
	success: ConversationScreenMessage,
	stream: true,
	mode: "queue",
	invalidates: () => [MessagesTag, ToolsTag, SavedTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (ask) =>
		Stream.fromEffect(Effect.andThen(Effect.sleep(Duration.millis(1200)), Effect.as(chat.askAgent(ask), ConversationScreenMessage.Answered())))))
}

/** Adds or takes back the reader's reaction; `key` names it until the refetch shows it. */
export class ReactToMessage extends Command.Service<ReactToMessage>()("team-chat/native/ReactToMessage", {
	args: { key: Schema.Number, message: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	success: ConversationScreenMessage,
	mode: "queue",
	invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ key, ...reaction }) => Effect.as(chat.react(reaction), ConversationScreenMessage.SettledReaction({ key }))))
}

const Change = Schema.Union([
	Schema.TaggedStruct("Edit", { id: Schema.String, body: Schema.String }),
	Schema.TaggedStruct("Delete", { id: Schema.String }),
	Schema.TaggedStruct("Save", { message: Schema.String, on: Schema.Boolean }),
	Schema.TaggedStruct("Pin", { message: Schema.String, on: Schema.Boolean }),
	Schema.TaggedStruct("MarkUnread", { conversation: Schema.String, message: Schema.String }),
])

/** Edits, deletes, saves, pins or marks unread one of a conversation's messages. */
export class ChangeMessage extends Command.Service<ChangeMessage>()("team-chat/native/ChangeMessage", {
	args: { change: Change }, mode: "queue", invalidates: () => [MessagesTag, SavedTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ change }) => {
		switch (change._tag) {
			case "Edit": return Effect.ignore(chat.edit(change))
			case "Delete": return chat.remove(change.id)
			case "Save": return chat.save(change)
			case "Pin": return chat.pin(change)
			case "MarkUnread": return chat.markUnread(change)
		}
	}))
}

const Toggle = Schema.Struct({ key: Schema.Number, message: Schema.String, emoji: Schema.String, on: Schema.Boolean })

const Forwarding = Schema.Struct({ message: Schema.String, to: Schema.String, note: Schema.String, busy: Schema.Boolean, error: Schema.NullOr(Schema.String) })

const Tab = Schema.Literals(["messages", "canvas", "list"])

/** A custom send time being picked: the message, and the day and time on the reader's clock. */
const Scheduling = Schema.Struct({ text: Schema.String, day: Schema.NullOr(Schema.String), time: Schema.NullOr(Schema.String), tried: Schema.Boolean })

const Post = Schema.Struct({ message: ChannelMessage, parent: Schema.NullOr(Schema.String), failed: Schema.NullOr(Schema.String) })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	sheet: { gap: t.space.lg },
	aboutRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	endActions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	about: { flex: 1, gap: t.space.xs },
	detailsRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, borderBottomWidth: 1, borderColor: t.color.line },
	detailsTopic: { ...t.type.meta, color: t.color.muted, flex: 1 },
	detailsCount: { ...t.type.meta, color: t.color.muted },
	detailsHeading: { ...t.type.meta, color: t.color.fg, fontWeight: t.weight.semibold },
	member: { ...t.type.body, color: t.color.fg },
	memberRow: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingVertical: t.space.xs },
	memberWho: { flex: 1, minWidth: 0 },
	pressed: { opacity: 0.6 },
	joinBar: { gap: t.space.sm, alignItems: "center", padding: t.space.lg, borderTopWidth: 1, borderColor: t.color.line },
	joinText: { ...t.type.meta, color: t.color.muted, textAlign: "center" },
	error: { ...t.type.meta, color: t.color.danger },
	tabs: { paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, borderBottomWidth: 1, borderColor: t.color.line },
	note: { ...t.type.meta, color: t.color.muted, flex: 1 },
	link: { ...t.type.meta, color: t.color.accent, fontWeight: t.weight.medium },
	actions: { flexDirection: "row", justifyContent: "flex-end", gap: t.space.sm },
} as const))

/** The picked day and time as an instant, or null until both are picked. */
const scheduledAt = (x: typeof Scheduling.Type) => (x.day === null || x.time === null ? null : fromLocalInput(`${x.day}T${x.time}`))

const scheduleMessage = (props: { readonly id: string; readonly now: string }, sent: number, text: string, at: string) =>
	ScheduleMessage.make({ id: `${props.id}-scheduled-${Date.parse(props.now)}-${sent}`, conversation: props.id, parent: null, body: text.trim(), at })

const isDm = (conversation: Conversation) => conversation.kind === "dm" || conversation.kind === "group"

/** "#design-crit", or the people's names */
const changeChannel = (conversation: string, name: string, change: ChannelChange) =>
	ChangeChannel.make({ conversation, change }).pipe(Command.match({
		onSuccess: () => ConversationScreenMessage.ChangedChannel({ change, name, reason: null }),
		onFailure: ({ reason }) => ConversationScreenMessage.ChangedChannel({ change, name, reason }),
	}))

export const conversationTitle = (conversation: Pick<Conversation, "kind" | "name">) => (conversation.kind === "public" || conversation.kind === "private" ? `#${conversation.name}` : conversation.name)

export const ConversationScreen = Native.component({
	name: "ConversationScreen",
	props: Schema.Struct({
		id: Schema.String,
		/** the thread's first message, for a thread */
		thread: Schema.NullOr(Schema.String),
		/** the message a link led to: the screen opens there and marks it */
		focus: Schema.optional(Schema.String),
		now: Schema.String,
	}),
	model: Schema.Struct({ posts: Schema.Array(Post), typing: Schema.Array(Actor), sent: Schema.Number, toggles: Schema.Array(Toggle), reactions: Schema.Number, gone: Schema.Array(Schema.String), forwarding: Schema.NullOr(Forwarding), joining: Schema.Boolean, joinError: Schema.NullOr(Schema.String),
		details: Schema.NullOr(Schema.Struct({ adding: Schema.Array(Schema.String), busy: Schema.Boolean, error: Schema.NullOr(Schema.String), editing: Schema.NullOr(ChannelEdit), confirmDelete: Schema.Boolean })),
		/** "Unarchive" from the archived band: on its way */
		unarchiving: Schema.Boolean,
		/** notify and push levels on their way to the server: push `level` null follows the notify level */
		notify: Schema.NullOr(NotifyLevel),
		push: Schema.NullOr(Schema.Struct({ level: Schema.NullOr(NotifyLevel) })),
		/** the run whose form is open in a sheet, its answers on their way, and why they were refused */
		workflowForm: Schema.NullOr(Schema.Struct({ run: Schema.String, busy: Schema.Boolean, problem: Schema.NullOr(Schema.String) })),
		tab: Tab,
		scheduling: Schema.NullOr(Scheduling),
		/** text handed back to the composer (a custom time put off), and a count that remounts it */
		draft: Schema.Struct({ text: Schema.String, version: Schema.Number }),
		/** what was just scheduled, said above the composer; or why it couldn't be */
		note: Schema.NullOr(Schema.String),
		problem: Schema.NullOr(Schema.String),
		/** how many of the newest messages to load: a page more each time the reader reaches the top */
		limit: Schema.Number,
		/** past a linked message far back, how many newer ones to load: a page more each time the reader reaches the end */
		after: Schema.Number }),
	message: ConversationScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		detail: { query: GetConversation, args: ($) => ({ id: $.props.id, limit: $.model.limit, ...($.props.focus === undefined || $.props.thread !== null ? {} : { around: $.props.focus, after: $.model.after }) }) },
		thread: { query: GetThread, args: ($) => ($.props.thread === null ? undefined : { conversation: $.props.id, parent: $.props.thread }) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		me: { query: GetMe, args: () => ({}) },
		scheduled: { query: GetScheduled, args: ($) => ($.props.thread === null ? {} : undefined) },
		saved: { query: GetDraft, args: ($) => ($.props.thread === null ? { conversation: $.props.id } : undefined) },
		flows: { query: GetWorkflows, args: ($) => ($.props.thread === null ? {} : undefined) },
		forms: { query: GetWorkflowForms, args: ($) => ($.props.thread === null ? {} : undefined) },
	},
}).make({
	init: () => ({ posts: [], typing: [], sent: 0, toggles: [], reactions: 0, gone: [], forwarding: null, joining: false, joinError: null, details: null, unarchiving: false, notify: null, push: null, workflowForm: null,
		tab: "messages" as const, scheduling: null, draft: { text: "", version: 0 }, note: null, problem: null, limit: PAGE, after: PAGE }),
	update: {
		// the conversation's own composer keeps a draft; a thread's reply doesn't
		Drafted: ($, { text }) => ($.props.thread !== null ? $.model : $.run(KeepDraft.make({ conversation: $.props.id, text }))),
		Sent: ($, { text, broadcast }) => {
			const slash = slashIn(text)
			const posted = slash === undefined ? undefined : slashPost(slash)
			if (slash !== undefined && posted === undefined) {
				return $.evolve({ note: null, problem: null }).run(RunSlash.make({ conversation: $.props.id, command: slash.command, rest: slash.rest, at: $.props.now }).pipe(Command.match({
					onSuccess: (note) => ConversationScreenMessage.RanSlash({ note, reason: null }),
					onFailure: ({ reason }) => ConversationScreenMessage.RanSlash({ note: null, reason }),
				})))
			}
			const body = (posted ?? text).trim()
			const detail = $.queries.detail
			const me = $.queries.me
			if (body === "" || !AsyncResult.isSuccess(detail) || !AsyncResult.isSuccess(me)) return $.model
			const conversation = detail.value.conversation
			const parent = $.props.thread
			const id = `${conversation.id}-${detail.value.next}-${$.model.sent}`
			const author: Actor = { id: me.value.person.id, name: me.value.person.name, kind: "person" }
			const message: ChannelMessage = { id, actor: author, at: $.props.now, body }
			const people: ReadonlyArray<Person> = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value.people : []
			// an agent answers where it was asked: mentioned anywhere, or written to in its own conversation
			const own = conversation.kind === "app" ? people.filter((p) => p.kind === "agent" && conversation.members.includes(p.id)) : []
			const asked = [...new Map([...agentsIn(body, people), ...own].map((p) => [p.id, p] as const)).values()]
			return $.evolve({ posts: (all) => [...all, { message, parent, failed: null }], sent: (n) => n + 1 }).run(
				PostMessage.make({ conversation: conversation.id, id, body, at: $.props.now, ...(parent === null ? {} : { parent, broadcast }) }),
				...asked.map((agent, i) => AskAgent.make({ conversation: conversation.id, parent, agent: agent.id, question: body, id: `${id}-${agent.id}-${i}`, at: $.props.now })),
			)
		},
		RanSlash: ($, { note, reason }) => $.evolve({ note, problem: reason }),
		PressedResend: ($, { id }) => {
			const post = $.model.posts.find((p) => p.message.id === id)
			if (post === undefined || post.failed === null) return $.model
			const { message, parent } = post
			return $.evolve({ posts: (all) => all.map((p) => (p.message.id === id ? { ...p, failed: null } : p)) }).run(
				PostMessage.make({ conversation: $.props.id, id, body: message.body, at: message.at, ...(parent === null ? {} : { parent }) }),
			)
		},
		Reacted: ($, { message, emoji, on }) => {
			const key = $.model.reactions
			return $.evolve({ toggles: (all) => [...all, { key, message, emoji, on }], reactions: (n) => n + 1 }).run(ReactToMessage.make({ key, message, emoji, on }))
		},
		Edited: ($, { id, body }) => $.run(ChangeMessage.make({ change: { _tag: "Edit", id, body } })),
		// a message that never sent is only dropped; a stored one is deleted
		Deleted: ($, { id }) =>
			$.model.posts.some((p) => p.message.id === id)
				? $.evolve({ posts: (all) => all.filter((p) => p.message.id !== id) })
				: $.evolve({ gone: (all) => [...all, id] }).run(ChangeMessage.make({ change: { _tag: "Delete", id } })),
		Saved: ($, { id, on }) => $.run(ChangeMessage.make({ change: { _tag: "Save", message: id, on } })),
		Pinned: ($, { id, on }) => $.run(ChangeMessage.make({ change: { _tag: "Pin", message: id, on } })),
		MarkedUnread: ($, { id }) => $.run(ChangeMessage.make({ change: { _tag: "MarkUnread", conversation: $.props.id, message: id } })),
		SettledReaction: ($, { key }) => $.evolve({ toggles: (all) => all.filter((t) => t.key !== key) }),
		ChangedTyping: ($, { actor, on }) => $.evolve({ typing: (all) => [...all.filter((a) => a.id !== actor.id), ...(on ? [actor] : [])] }),
		Posted: ($, { id }) => $.evolve({ posts: (all) => all.filter((p) => p.message.id !== id) }),
		FailedPost: ($, { id, reason }) => $.evolve({ posts: (all) => all.map((p) => (p.message.id === id ? { ...p, failed: reason } : p)) }),
		Answered: ($) => $.model,
		PressedTranslate: ($, { on }) => $.run(TranslateConversation.make({ conversation: $.props.id, on })),
		PressedMessageAction: ($, { id, action }) => $.run(ActOnCard.make({ message: id, action, at: $.props.now })),
		PressedForward: ($, { id }) => $.evolve({ forwarding: { message: id, to: "", note: "", busy: false, error: null } }),
		PickedForwardTo: ($, { to }) => $.evolve({ forwarding: (f) => (f === null ? null : { ...f, to, error: null }) }),
		ChangedForwardNote: ($, { note }) => $.evolve({ forwarding: (f) => (f === null ? null : { ...f, note }) }),
		PressedSendForward: ($) => {
			const f = $.model.forwarding
			if (f === null || f.busy) return $.model
			if (f.to === "") return $.evolve({ forwarding: { ...f, error: "Choose where to forward it." } })
			const id = `${f.to}-fwd-${Date.parse($.props.now)}-${$.model.sent}`
			return $.evolve({ forwarding: { ...f, busy: true, error: null }, sent: (n) => n + 1 })
				.run(ForwardMessage.make({ to: f.to, id, body: f.note.trim(), at: $.props.now, message: f.message }))
		},
		ClosedForward: ($) => ($.model.forwarding?.busy === true ? $.model : $.evolve({ forwarding: null })),
		Forwarded: ($) => $.evolve({ forwarding: null }),
		PressedDetails: ($) => $.evolve({ details: { adding: [], busy: false, error: null, editing: null, confirmDelete: false } }),
		PressedFiles: ($) => $.evolve({ details: null }).run(Router.push(TeamChatRoute, TeamChatRoute.Files({ params: { id: $.props.id } })).pipe(Command.asNoop)),
		PickedNotify: ($, { value }) => {
			const level = NotifyLevel.literals.find((l) => l === value)
			return level === undefined ? $.model : $.evolve({ notify: level }).run(SetNotify.make({ conversation: $.props.id, level }))
		},
		PickedPush: ($, { value }) => {
			const level = value === "same" ? null : NotifyLevel.literals.find((l) => l === value)
			return level === undefined ? $.model : $.evolve({ push: { level } }).run(SetPush.make({ conversation: $.props.id, level }))
		},
		ClosedDetails: ($) => ($.model.details?.busy === true ? $.model : $.evolve({ details: null })),
		PickedNewMembers: ($, { people }) => $.evolve({ details: (d) => (d === null ? null : { ...d, adding: people, error: null }) }),
		PressedAddMembers: ($) => {
			const d = $.model.details
			return d === null || d.busy || d.adding.length === 0 ? $.model
				: $.evolve({ details: { ...d, busy: true, error: null } }).run(ChangeChannelMembers.make({ id: $.props.id, add: d.adding }))
		},
		PressedLeave: ($) => {
			const d = $.model.details
			return d === null || d.busy ? $.model : $.evolve({ details: { ...d, busy: true, error: null } }).run(ChangeChannelMembers.make({ id: $.props.id, add: [] }))
		},
		AnsweredDetails: ($, { left, reason }) => {
			if (reason !== null) return $.evolve({ details: (d) => (d === null ? null : { ...d, busy: false, error: reason }) })
			if (!left) return $.evolve({ details: (d) => (d === null ? null : { ...d, adding: [], busy: false }) })
			// a private channel is gone once the reader leaves it: back to the list
			const kind = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.conversation.kind : "public"
			return kind === "private" ? $.evolve({ details: null }).run(Router.replace(TeamChatRoute, TeamChatRoute.Home()).pipe(Command.asNoop)) : $.evolve({ details: null })
		},
		PressedEditChannel: ($) => {
			const c = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.conversation : undefined
			return c === undefined ? $.model : $.evolve({ details: (d) => (d === null ? null : { ...d, editing: channelEditOf(c), error: null }) })
		},
		ChangedChannelEdit: ($, { edit }) => $.evolve({ details: (d) => (d === null || d.editing === null ? d : { ...d, editing: edit, error: null }) }),
		PressedCancelEditChannel: ($) => $.evolve({ details: (d) => (d === null || d.busy ? d : { ...d, editing: null, error: null }) }),
		PressedSaveChannel: ($) => {
			const d = $.model.details
			const c = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.conversation : undefined
			const all = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value.conversations : []
			if (d === null || d.editing === null || d.busy || c === undefined) return $.model
			if (channelEditProblem(d.editing, c, all) !== null) return $.evolve({ details: { ...d, editing: { ...d.editing, tried: true } } })
			const { name, topic, purpose } = d.editing
			return $.evolve({ details: { ...d, busy: true, error: null } }).run(changeChannel($.props.id, c.name, { _tag: "Edit", name, topic, purpose }))
		},
		PressedArchiveChannel: ($, { archived }) => {
			const c = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.conversation : undefined
			if (c === undefined || $.model.details?.busy === true || $.model.unarchiving) return $.model
			const run = changeChannel($.props.id, c.name, { _tag: "Archive", archived })
			return archived ? $.evolve({ details: (d) => (d === null ? null : { ...d, busy: true, error: null }) }).run(run) : $.evolve({ unarchiving: true, problem: null }).run(run)
		},
		PressedDeleteChannel: ($) => $.evolve({ details: (d) => (d === null || d.busy ? d : { ...d, confirmDelete: true, error: null }) }),
		ClosedDeleteChannel: ($) => $.evolve({ details: (d) => (d === null ? null : { ...d, confirmDelete: false }) }),
		PressedConfirmDeleteChannel: ($) => {
			const c = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.conversation : undefined
			const d = $.model.details
			return c === undefined || d === null || d.busy ? $.model
				: $.evolve({ details: { ...d, busy: true, confirmDelete: false, error: null } }).run(changeChannel($.props.id, c.name, { _tag: "Delete" }))
		},
		ChangedChannel: ($, { change, name, reason }) => {
			if (reason !== null) return $.model.details === null ? $.evolve({ unarchiving: false, problem: reason }) : $.evolve({ unarchiving: false, details: (d) => (d === null ? null : { ...d, busy: false, error: reason }) })
			const note = channelChangeNote(change, change._tag === "Edit" ? channelNameOf(change.name) : name)
			if (change._tag === "Edit") return $.evolve({ details: (d) => (d === null ? null : { ...d, busy: false, editing: null }), note })
			const next = $.evolve({ details: null, unarchiving: false, note })
			return change._tag === "Delete" ? next.run(Router.replace(TeamChatRoute, TeamChatRoute.Home()).pipe(Command.asNoop)) : next
		},
		PressedJoin: ($) => ($.model.joining ? $.model : $.evolve({ joining: true, joinError: null }).run(JoinConversation.make({ id: $.props.id }))),
		Joined: ($, { reason }) => $.evolve({ joining: false, joinError: reason }),
		FailedForward: ($, { reason }) => $.evolve({ forwarding: (f) => (f === null ? null : { ...f, busy: false, error: reason }) }),
		PressedFollow: ($, { on }) => $.props.thread === null ? $.model : $.run(FollowThread.make({ parent: $.props.thread, on })),
		ReachedEarlier: ($) =>
			AsyncResult.isSuccess($.queries.detail) && $.queries.detail.value.more ? $.evolve({ limit: (n) => n + PAGE }) : $.model,
		ReachedLater: ($) =>
			AsyncResult.isSuccess($.queries.detail) && $.queries.detail.value.later === true ? $.evolve({ after: (n) => n + PAGE }) : $.model,
		PressedThread: ($, { id }) => $.run(Router.push(TeamChatRoute, TeamChatRoute.Thread({ params: { id: $.props.id, thread: id } })).pipe(Command.asNoop)),
		PressedRetry: ($) => $.run(ReloadChat.make()),
		PickedTab: ($, { tab }) => (Schema.is(Tab)(tab) ? $.evolve({ tab }) : $.model),
		RequestedSchedule: ($, { preset, text }) => {
			if (text.trim() === "") return $.model
			if (preset === "custom") {
				const first = toLocalInput(sendLaterChoices($.props.now)[0]?.id ?? $.props.now)
				return $.evolve({ scheduling: { text, day: first.slice(0, 10), time: first.slice(11, 16), tried: false } })
			}
			return $.evolve({ sent: (n) => n + 1, note: null, problem: null }).run(scheduleMessage($.props, $.model.sent, text, preset))
		},
		ChangedScheduleText: ($, { text }) => $.evolve({ scheduling: (x) => (x === null ? null : { ...x, text }) }),
		PickedScheduleDay: ($, { day }) => $.evolve({ scheduling: (x) => (x === null ? null : { ...x, day }) }),
		PickedScheduleTime: ($, { time }) => $.evolve({ scheduling: (x) => (x === null ? null : { ...x, time }) }),
		PressedConfirmSchedule: ($) => {
			const x = $.model.scheduling
			if (x === null) return $.model
			const at = scheduledAt(x)
			if (x.text.trim() === "" || at === null || timeProblem(at, $.props.now) !== null) return $.evolve({ scheduling: { ...x, tried: true } })
			return $.evolve({ scheduling: null, sent: (n) => n + 1, note: null, problem: null }).run(scheduleMessage($.props, $.model.sent, x.text, at))
		},
		// putting off a custom time keeps what was written: it goes back in the composer
		ClosedSchedule: ($) => {
			const x = $.model.scheduling
			return x === null ? $.model : $.evolve({ scheduling: null, draft: (d) => ({ text: x.text, version: d.version + 1 }) })
		},
		Scheduled: ($, { at }) => $.evolve({ note: `Scheduled for ${whenPhrase(at, $.props.now)}.`, problem: null }),
		FailedSchedule: ($, { reason }) => $.evolve({ note: null, problem: reason }),
		PickedWorkflow: ($, { id }) => {
			if (!shortcutsOf(AsyncResult.getOrElse($.queries.flows, () => [])).some((w) => w.id === id)) return $.model
			const run = `${$.props.id}-workflow-${id}-${$.model.sent}`
			return $.evolve({ sent: (n) => n + 1, problem: null }).run(RunWorkflow.make({ conversation: $.props.id, workflow: id, id: run, at: $.props.now }).pipe(Command.match({
				onSuccess: () => ConversationScreenMessage.StartedWorkflow({ run }),
				onFailure: ({ reason }) => ConversationScreenMessage.FailedWorkflow({ reason }),
			})))
		},
		// a run that stops on a form opens it in a sheet at once
		StartedWorkflow: ($, { run }) => $.evolve({ workflowForm: { run, busy: false, problem: null } }),
		FailedWorkflow: ($, { reason }) => $.evolve({ problem: reason }),
		PressedFillWorkflowForm: ($, { run }) => $.evolve({ workflowForm: { run, busy: false, problem: null } }),
		ClosedWorkflowForm: ($) => $.evolve({ workflowForm: null }),
		SubmittedWorkflowForm: ($, { answers }) => {
			const open = $.model.workflowForm
			if (open === null || open.busy) return $.model
			return $.evolve({ workflowForm: { ...open, busy: true, problem: null } }).run(AnswerWorkflowForm.make({ run: open.run, answers, at: $.props.now }).pipe(Command.match({
				onSuccess: () => ConversationScreenMessage.SettledWorkflowForm({ problem: null }),
				onFailure: ({ reason }) => ConversationScreenMessage.SettledWorkflowForm({ problem: reason }),
			})))
		},
		SkippedWorkflowForm: ($) => {
			const open = $.model.workflowForm
			if (open === null) return $.model
			return $.evolve({ workflowForm: null, note: "Form skipped. The workflow stopped." }).run(CancelWorkflowRun.make({ run: open.run, at: $.props.now }).pipe(Command.match({
				onSuccess: () => ConversationScreenMessage.SettledWorkflowForm({ problem: null }),
				onFailure: ({ reason }) => ConversationScreenMessage.FailedWorkflow({ reason }),
			})))
		},
		SettledWorkflowForm: ($, { problem }) => (problem === null
			? $.evolve({ workflowForm: null })
			: $.evolve({ workflowForm: (f) => (f === null ? null : { ...f, busy: false, problem }) })),
		PressedScheduled: ($) => $.run(Router.push(TeamChatRoute, TeamChatRoute.Scheduled()).pipe(Command.asNoop)),
	},
	// who's typing here, as others start and stop: in this conversation, or in this thread
	subscriptions: ({ props }) => [
		Subscription.make("team-chat-typing", `${props.id}:${props.thread ?? ""}`, () => chatEvents.pipe(
			Stream.filter(typingIn(props.id)),
			Stream.filter((event) => (event.parent ?? null) === props.thread),
			Stream.map((event) => ConversationScreenMessage.ChangedTyping({ actor: event.actor, on: event.on })),
		)),
	],
	view: (h, model) => {
		const s = styles(themeOf(h))
		const thread = h.props.thread
		const mine = model.posts.filter((p) => p.parent === thread)
		const sending = new Map(mine.map((p) => [p.message.id, p.failed] as const))
		const people = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value.people : []
		const me = AsyncResult.isSuccess(h.queries.me) ? h.queries.me.value.person : undefined
		// the reader's reactions show at once, until the refetch has them
		const reacted = (m: ChannelMessage): ChannelMessage => {
			const toggles = model.toggles.filter((t) => t.message === m.id)
			return toggles.length === 0 ? m : { ...m, reactions: toggles.reduce((all, t) => toggleReaction(all, t.emoji, t.on, me?.name), m.reactions ?? []) }
		}
		const more = AsyncResult.isSuccess(h.queries.detail) && h.queries.detail.value.more
		const later = AsyncResult.isSuccess(h.queries.detail) && h.queries.detail.value.later === true
		const timeline = (conversation: Conversation, messages: ReadonlyArray<ChannelMessage>, lastRead: string | null, readers: ConversationDetail["readers"]) => {
			const gone = new Set(model.gone)
			const all = [
				...messages.filter((m) => !sending.has(m.id) && !gone.has(m.id)),
				...mine.map((p): ChannelMessage => ({ ...p.message, delivery: p.failed === null ? "pending" : "failed" })),
			].map(reacted)
			const agent = conversation.kind === "app" && people.some((p) => p.kind === "agent" && conversation.members.includes(p.id))
			if (agent && thread === null) {
				return ConversationView(h, {
					key: "conversation",
					props: { messages: all.map(({ id, actor, body, at }) => ({ id, actor, body, at })), label: conversationTitle(conversation), ...(me === undefined ? {} : { me: me.id }) },
					onEmit: only({ RequestedAction: () => undefined }),
				})
			}
			return Channel(h, {
				key: "channel",
				props: {
					label: thread === null ? conversationTitle(conversation) : "Thread",
					messages: all,
					now: h.props.now,
					can: conversation.archived === true || (me !== undefined && !conversation.members.includes(me.id)) ? ["save", "forward"]
						: thread === null ? ["react", "reply", "edit", "delete", "save", "forward", ...(conversation.readOnly === true ? [] : ["pin" as const])] : ["react", "edit", "delete", "save", "forward"],
					...(me === undefined ? {} : { me: me.id }),
					...(thread === null && lastRead !== null ? { lastRead } : {}),
					...(thread === null && readers.length > 0 ? { readers } : {}),
					...(model.typing.length > 0 ? { typing: model.typing } : {}),
					...(thread === null ? {} : { thread: true }),
					...(h.props.focus === undefined ? {} : { focus: h.props.focus }),
					...(thread === null && more ? { earlier: true } : {}),
					...(thread === null && later ? { later: true } : {}),
				},
				onEmit: only({
					RequestedReaction: ({ message, emoji, on }) => ConversationScreenMessage.Reacted({ message, emoji, on }),
					RequestedOpenThread: ({ message }) => ConversationScreenMessage.PressedThread({ id: message }),
					RequestedEarlier: () => ConversationScreenMessage.ReachedEarlier(),
					RequestedLater: () => ConversationScreenMessage.ReachedLater(),
					RequestedRetry: ({ message }) => ConversationScreenMessage.PressedResend({ id: message }),
					RequestedEdit: ({ message, body }) => ConversationScreenMessage.Edited({ id: message, body }),
					RequestedDelete: ({ message }) => ConversationScreenMessage.Deleted({ id: message }),
					RequestedSave: ({ message, on }) => ConversationScreenMessage.Saved({ id: message, on }),
					RequestedMarkUnread: ({ message }) => ConversationScreenMessage.MarkedUnread({ id: message }),
					RequestedPin: ({ message, on }) => ConversationScreenMessage.Pinned({ id: message, on }),
					RequestedForward: ({ message }) => ConversationScreenMessage.PressedForward({ id: message }),
					RequestedAction: ({ message, action }) => ConversationScreenMessage.PressedMessageAction({ id: message, action }),
				}),
			})
		}
		const locale = localeRead(h)?.locale
		// what waits to send from here, and what just went in the queue
		const queued = AsyncResult.isSuccess(h.queries.scheduled) ? h.queries.scheduled.value.filter((x) => x.conversation === h.props.id && x.parent === null).length : 0
		const strip = thread === null && (queued > 0 || model.note !== null || model.problem !== null) && h.view.style(s.detailsRow).prop("testID", "scheduled-strip").children(
			model.problem !== null
				? h.text.style({ ...s.error, flex: 1 }).prop("role", "alert").children(model.problem)
				: h.text.style(s.note).prop("role", "status").children(model.note ?? `${queued} scheduled to send here`),
			queued > 0 && Pressable(h, { onPress: ConversationScreenMessage.PressedScheduled(), props: { ...pressFeedback(s.pressed) } })
				.prop("role", "link").prop("testID", "open-scheduled").children(h.text.style(s.link).children("View")),
		)
		// forms a workflow run here waits on the reader for; the open one is in a sheet
		const forms = thread === null ? AsyncResult.getOrElse(h.queries.forms, () => []).filter((f) => f.conversation === h.props.id) : []
		const openForm = model.workflowForm === null ? undefined : forms.find((f) => f.run === model.workflowForm!.run)
		const formStrip = forms.length > 0 && openForm === undefined && h.view.style(s.detailsRow).prop("testID", "workflow-strip").children(
			h.text.style({ ...s.note, flex: 1 }).children(forms.length === 1 ? `${forms[0]!.name} is waiting on you` : `${forms.length} workflow forms are waiting on you`),
			Pressable(h, { onPress: ConversationScreenMessage.PressedFillWorkflowForm({ run: forms[0]!.run }), props: { ...pressFeedback(s.pressed) } })
				.prop("role", "button").prop("testID", "fill-workflow-form").children(h.text.style(s.link).children("Fill out")),
		)
		const formSheet = Sheet(h, {
			key: "workflow-form",
			open: openForm !== undefined,
			title: openForm?.title ?? "",
			onOpenChange: (open) => (open ? undefined : ConversationScreenMessage.ClosedWorkflowForm()),
			children: [openForm !== undefined && h.view.style(s.sheet).children(WorkflowForm(h, {
				key: `workflow-form:${openForm.run}`,
				props: { title: openForm.title, workflow: openForm.name, fields: openForm.fields, busy: model.workflowForm?.busy === true, problem: model.workflowForm?.problem ?? null },
				onEmit: only({
					RequestedSubmit: ({ answers }) => ConversationScreenMessage.SubmittedWorkflowForm({ answers }),
					RequestedSkip: () => ConversationScreenMessage.SkippedWorkflowForm(),
					RequestedLater: () => ConversationScreenMessage.ClosedWorkflowForm(),
				}),
			}))],
		})
		// a conversation partly in another language offers to read it in English
		const opened = AsyncResult.isSuccess(h.queries.detail) ? h.queries.detail.value : undefined
		const translation = thread === null && opened !== undefined && (opened.foreign !== null || opened.translating) && h.view.style(s.detailsRow).prop("testID", "translate-strip").children(
			h.text.style(s.note).children(opened.translating ? "Translated to English." : `Some messages are in ${opened.foreign}.`),
			Pressable(h, { onPress: ConversationScreenMessage.PressedTranslate({ on: !opened.translating }), props: { ...pressFeedback(s.pressed) } })
				.prop("role", "button").prop("testID", "translate").children(h.text.style(s.link).children(opened.translating ? "Show original" : "Translate")),
		)
		const composer = (label: string) => {
			const field = Composer(h, {
				key: thread === null ? `composer-${model.draft.version}` : `reply-${thread}`,
				props: {
					label,
					placeholder: label,
					mentionables: people.map((p) => ({ id: p.id, name: p.name, kind: p.kind })),
					emoji: true,
					...(thread === null ? { commands: chatCommands, shortcuts: shortcutsOf(AsyncResult.getOrElse(h.queries.flows, () => [])).map((w) => ({ id: w.id, label: w.shortcut, description: "Workflow" })) } : {}),
					// one line beside Send at rest, so the conversation keeps the screen
					collapsible: true,
					...(thread === null ? { schedule: sendLaterChoices(h.props.now, locale) } : { broadcast: "Also send to the conversation" }),
					...(model.draft.version > 0 ? { initialDraft: model.draft.text } : thread === null && AsyncResult.isSuccess(h.queries.saved) ? { initialDraft: h.queries.saved.value } : {}),
				},
				onEmit: only({
					RequestedDraft: ({ text }) => ConversationScreenMessage.Drafted({ text }),
					RequestedSend: ({ text, broadcast }) => ConversationScreenMessage.Sent({ text, broadcast: broadcast === true }),
					RequestedSchedule: ({ preset, text }) => ConversationScreenMessage.RequestedSchedule({ preset, text }),
					RequestedPickShortcut: ({ id }) => ConversationScreenMessage.PickedWorkflow({ id }),
				}),
			})
			return strip === false && translation === false && formStrip === false ? field : h.view.children(translation, formStrip, strip, field)
		}
		const x = model.scheduling
		const at = x === null ? null : scheduledAt(x)
		const problem = x === null || !x.tried ? null : x.text.trim() === "" ? "Write a message to send." : timeProblem(at, h.props.now)
		const scheduleSheet = Sheet(h, {
			key: "schedule",
			open: x !== null,
			title: "Send later",
			onOpenChange: (open) => (open ? undefined : ConversationScreenMessage.ClosedSchedule()),
			children: [h.view.style(s.sheet).children(
				TextField(h, { label: "Message", value: x?.text ?? "", multiline: true, onChange: (text) => ConversationScreenMessage.ChangedScheduleText({ text }), testID: "schedule-text" }),
				DatePicker(h, {
					key: "schedule-day",
					props: { label: "Day", value: x?.day ?? null, today: toLocalInput(h.props.now).slice(0, 10), min: toLocalInput(h.props.now).slice(0, 10) },
					onEmit: only({ RequestedChange: ({ value }) => ConversationScreenMessage.PickedScheduleDay({ day: value }) }),
				}),
				TimePicker(h, {
					key: "schedule-time",
					props: { label: "Time", value: x?.time ?? null, step: 15, ...(locale === undefined ? {} : { locale }) },
					onEmit: only({ RequestedChange: ({ value }) => ConversationScreenMessage.PickedScheduleTime({ time: value }) }),
				}),
				problem !== null && h.text.style(s.error).prop("role", "alert").children(problem),
			)],
			footer: h.view.style(s.actions).children(
				Button(h, { label: "Cancel", emphasis: "ghost", onPress: ConversationScreenMessage.ClosedSchedule() }),
				Button(h, { label: "Schedule", tone: "primary", onPress: ConversationScreenMessage.PressedConfirmSchedule(), testID: "schedule-confirm" }),
			),
		})
		const conversations = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value.conversations : []
		const { channels, people: dms } = forwardTargets(conversations, me?.id ?? "")
		const f = model.forwarding
		const forwardSheet = Sheet(h, {
			key: "forward",
			open: f !== null,
			title: "Forward message",
			onOpenChange: (open) => (open ? undefined : ConversationScreenMessage.ClosedForward()),
			children: [h.view.style(s.sheet).children(
				RadioGroup(h, {
					label: "To",
					value: f?.to === "" ? null : f?.to ?? null,
					options: [...channels, ...dms].map((c) => ({ value: c.id, label: conversationLabel(c) })),
					onChange: (to) => ConversationScreenMessage.PickedForwardTo({ to }),
					testID: "forward-to",
				}),
				TextField(h, {
					label: "Add a note",
					optional: true,
					value: f?.note ?? "",
					multiline: true,
					onChange: (note) => ConversationScreenMessage.ChangedForwardNote({ note }),
					testID: "forward-note",
				}),
				f?.error != null && h.text.style(s.error).prop("role", "alert").children(f.error),
			)],
			footer: h.view.style(s.actions).children(
				Button(h, { label: "Cancel", emphasis: "ghost", onPress: ConversationScreenMessage.ClosedForward() }),
				Button(h, { label: "Forward", tone: "primary", busy: f?.busy === true, disabled: f === null || f.to === "", onPress: ConversationScreenMessage.PressedSendForward() }),
			),
		})
		const d = model.details
		const levels = [{ value: "all", label: "Every new message" }, { value: "mentions", label: "Mentions only" }, { value: "nothing", label: "Nothing" }]
		// what a conversation notifies about, and what it pushes to the reader's devices
		const levelPickers = (notify: NotifyLevel, push: NotifyLevel | null) => [
			RadioGroup(h, { label: "Notify me about", value: model.notify ?? notify, options: levels, onChange: (value) => ConversationScreenMessage.PickedNotify({ value }), testID: "notify-level" }),
			RadioGroup(h, {
				label: "Push notifications", value: (model.push === null ? push : model.push.level) ?? "same",
				options: [{ value: "same", label: "Same as above" }, ...levels],
				onChange: (value) => ConversationScreenMessage.PickedPush({ value }),
				testID: "push-level",
			}),
		]
		// the people in a conversation, the reader first, each with their presence and title
		const memberRows = (members: ReadonlyArray<Person>, inCall: ReadonlySet<string>) => members.map((p) => h.view.key(p.id).style(s.memberRow).children(
			Avatar(h, { id: p.id, name: p.name, size: "sm", presence: p.presence, inCall: inCall.has(p.id), decorative: true }),
			h.view.style(s.memberWho).children(
				h.text.style(s.member).prop("numberOfLines", 1).children(p.id === me?.id ? `${p.name} (you)` : p.name),
				p.title !== undefined && h.text.style(s.detailsCount).prop("numberOfLines", 1).children(p.title),
			),
		))
		const membersOf = (c: Conversation) => c.members.flatMap((id) => people.filter((p) => p.id === id))
			.sort((a, b) => (a.id === me?.id ? -1 : b.id === me?.id ? 1 : a.name.localeCompare(b.name)))
		const inCallOf = (c: Conversation) => new Set(AsyncResult.isSuccess(h.queries.workspace) && h.queries.workspace.value.call?.conversation === c.id ? h.queries.workspace.value.call.participants.map((p) => p.id) : [])
		// a DM's details: its files and what it tells the reader about; a group's also lists who's in it
		const dmSheet = (c: Conversation, files: number, notify: NotifyLevel, push: NotifyLevel | null, inCall = inCallOf(c)) => Sheet(h, {
			key: "dm-details",
			open: model.details !== null,
			title: conversationTitle(c),
			onOpenChange: (open) => (open ? undefined : ConversationScreenMessage.ClosedDetails()),
			// inset groups, as the system's details sheets are: who's in it, its files, then what it tells the reader
			ground: "grouped",
			children: [h.view.style(s.sheet).prop("testID", "dm-details").children(
				c.kind === "group" && h.view.prop("testID", "group-members").children(GroupedSection(h, {
					key: "members",
					title: formatCount(c.members.length, "person", "people"),
					avatars: true,
					rows: membersOf(c).map((p) => GroupedRow(h, {
						key: p.id,
						label: p.id === me?.id ? `${p.name} (you)` : p.name,
						...(p.title === undefined ? {} : { detail: p.title }),
						avatar: { id: p.id, name: p.name, presence: p.presence, inCall: inCall.has(p.id) },
					})),
				})),
				GroupedSection(h, { key: "files", icons: true, rows: [
					GroupedRow(h, { label: "Files", icon: "files", ...(files === 0 ? {} : { value: String(files) }), onPress: ConversationScreenMessage.PressedFiles(), testID: "dm-files" }),
				] }),
				...levelPickers(notify, push),
			)],
		})
		const detailsSheet = (c: Conversation, files: number, notify: NotifyLevel, push: NotifyLevel | null) => {
			const everyone = c.id === "general"
			const members = membersOf(c)
			const inCall = inCallOf(c)
			const others = people.filter((p) => p.kind === "person" && !c.members.includes(p.id))
			const unlisted = Math.max(0, c.memberCount - members.length)
			const e = d?.editing ?? null
			const clean = e === null ? "" : channelNameOf(e.name)
			const editProblem = e === null || !e.tried ? null : channelEditProblem(e, c, conversations)
			const edit = e !== null && h.view.style(s.sheet).prop("testID", "channel-edit").children(
				TextField(h, {
					label: "Name", value: e.name, autoCapitalize: "none", disabled: everyone, testID: "channel-edit-name",
					onChange: (name) => ConversationScreenMessage.ChangedChannelEdit({ edit: { ...e, name } }),
					...(editProblem !== null ? { error: editProblem } : everyone ? { description: "#general keeps its name." } : clean !== "" && clean !== e.name.trim() ? { description: `It will be #${clean}` } : {}),
				}),
				TextField(h, { label: "Topic", optional: true, value: e.topic, testID: "channel-edit-topic", onChange: (topic) => ConversationScreenMessage.ChangedChannelEdit({ edit: { ...e, topic } }) }),
				TextField(h, { label: "Purpose", optional: true, multiline: true, value: e.purpose, testID: "channel-edit-purpose", onChange: (purpose) => ConversationScreenMessage.ChangedChannelEdit({ edit: { ...e, purpose } }) }),
			)
			// the question replaces the sheet while it's asked, and Cancel brings the sheet back
			const confirm = ConfirmDialog(h, {
				key: "delete-channel",
				open: d?.confirmDelete === true,
				title: `Delete #${c.name}?`,
				description: "Every message and file in it goes, for everyone. This can't be undone. To keep its history, archive it instead.",
				confirmLabel: "Delete channel",
				onCancel: ConversationScreenMessage.ClosedDeleteChannel(),
				onConfirm: ConversationScreenMessage.PressedConfirmDeleteChannel(),
			})
			return [confirm, Sheet(h, {
				key: "details",
				open: d !== null && !d.confirmDelete,
				title: conversationTitle(c),
				onOpenChange: (open) => (open ? undefined : ConversationScreenMessage.ClosedDetails()),
				children: [h.view.style(s.sheet).children(
					e === null && h.view.style(s.aboutRow).children(
						h.view.style(s.about).children(
							h.text.style(s.detailsTopic).children(c.topic ?? "No topic yet."),
							c.purpose !== undefined && c.purpose !== "" && h.text.style(s.detailsTopic).children(`Purpose: ${c.purpose}`),
						),
						Button(h, { label: "Edit", size: "sm", emphasis: "ghost", onPress: ConversationScreenMessage.PressedEditChannel(), testID: "edit-channel" }),
					),
					edit,
					Button(h, { label: files === 0 ? "Files" : `Files · ${files}`, emphasis: "outline", icon: Icon(h, "files", 16), onPress: ConversationScreenMessage.PressedFiles(), testID: "channel-files" }),
					...(e === null ? levelPickers(notify, push) : []),
					h.text.style(s.detailsHeading).prop("role", "heading").children(formatCount(c.memberCount, "member")),
					h.view.children(
						...memberRows(members, inCall),
						unlisted > 0 && h.text.key("more").style(s.detailsCount).children(`and ${unlisted} more`),
					),
					!everyone && others.length > 0 && CheckboxGroup(h, {
						legend: "Add people",
						options: others.map((p) => ({ value: p.id, label: p.name, ...(p.title === undefined ? {} : { description: p.title }) })),
						value: d?.adding ?? [],
						onChange: (value) => ConversationScreenMessage.PickedNewMembers({ people: value }),
						testID: "add-people",
					}),
					!everyone && e === null && h.view.style(s.sheet).children(
						h.text.style(s.detailsHeading).prop("role", "heading").children("Archive or delete"),
						h.text.style(s.detailsCount).children("Archiving keeps the history and stops new messages. Deleting removes every message for everyone."),
						h.view.style(s.endActions).children(
							Button(h, { label: "Archive channel", size: "sm", emphasis: "outline", disabled: d?.busy === true, onPress: ConversationScreenMessage.PressedArchiveChannel({ archived: true }), testID: "archive-channel" }),
							Button(h, { label: "Delete channel", size: "sm", emphasis: "outline", tone: "danger", disabled: d?.busy === true, onPress: ConversationScreenMessage.PressedDeleteChannel(), testID: "delete-channel" }),
						),
					),
					d?.error != null && h.text.style(s.error).prop("role", "alert").children(d.error),
				)],
				footer: e !== null ? h.view.style(s.actions).children(
					Button(h, { label: "Cancel", emphasis: "ghost", disabled: d?.busy === true, onPress: ConversationScreenMessage.PressedCancelEditChannel() }),
					Button(h, { label: "Save", tone: "primary", busy: d?.busy === true, onPress: ConversationScreenMessage.PressedSaveChannel(), testID: "save-channel" }),
				) : h.view.style(s.actions).children(
					!everyone && Button(h, { label: `Leave ${conversationTitle(c)}`, tone: "danger", emphasis: "ghost", disabled: d?.busy === true, onPress: ConversationScreenMessage.PressedLeave(), testID: "leave-channel" }),
					!everyone && Button(h, { label: (d?.adding.length ?? 0) > 1 ? `Add ${d?.adding.length} people` : "Add", tone: "primary", busy: d?.busy === true, disabled: (d?.adding.length ?? 0) === 0, onPress: ConversationScreenMessage.PressedAddMembers(), testID: "add-members" }),
				),
			})] as const
		}
		const loaded = AsyncResult.isSuccess(h.queries.detail) ? h.queries.detail.value.conversation : undefined
		const channel = thread !== null || loaded === undefined || me === undefined || !loaded.members.includes(me.id)
			|| (loaded.kind !== "public" && loaded.kind !== "private") ? undefined : loaded
		const tool = channel === undefined || model.tab === "messages" ? null : model.tab
		const head = channel !== undefined && h.view.children(
			Pressable(h, { onPress: ConversationScreenMessage.PressedDetails(), props: { ...pressFeedback(s.pressed) } })
				.prop("role", "button").prop("testID", "channel-details").prop("aria-label", `${conversationTitle(channel)} details, ${channel.memberCount} members`)
				.style(s.detailsRow)
				.children(
					h.text.style(s.detailsTopic).prop("numberOfLines", 1).children(channel.topic ?? conversationTitle(channel)),
					h.text.style(s.detailsCount).children(`${channel.memberCount} members ›`),
				),
			h.view.style(s.tabs).children(SegmentedControl(h, {
				label: "Show", value: model.tab, fullWidth: true, size: "sm", testID: "channel-tabs",
				options: [{ value: "messages", label: "Messages" }, { value: "canvas", label: "Canvas" }, { value: "list", label: "List" }],
				onChange: (tab) => ConversationScreenMessage.PickedTab({ tab }),
			})),
		)
		// a thread says whether its new replies reach the reader, and lets them change that
		const shown = thread === null || !AsyncResult.isSuccess(h.queries.thread) ? undefined : h.queries.thread.value
		const follow = shown !== undefined && h.view.style(s.detailsRow).prop("testID", "thread-follow").children(
			h.text.style(s.detailsTopic).prop("numberOfLines", 1).children(shown.following ? "New replies show in Activity." : "You won't hear about new replies."),
			Button(h, {
				label: shown.following ? "Unfollow" : "Follow", size: "sm", emphasis: shown.following ? "ghost" : "outline",
				onPress: ConversationScreenMessage.PressedFollow({ on: !shown.following }), testID: shown.following ? "unfollow-thread" : "follow-thread",
			}),
		)
		return h.view.style(s.screen).prop("testID", thread === null ? `conversation-${h.props.id}` : `thread-${thread}`).children(
			forwardSheet,
			scheduleSheet,
			formSheet,
			head,
			follow,
			Loaded(h, h.queries.detail, {
				label: "Loading messages",
				failed: "Couldn't load this conversation.",
				retry: ConversationScreenMessage.PressedRetry(),
				ready: (detail) => {
					const name = conversationTitle(detail.conversation)
					const readOnly = detail.conversation.readOnly === true
					// a public channel the reader isn't in: they read it, and join to post
					const outsider = (detail.conversation.kind === "public" || detail.conversation.kind === "private") && me !== undefined && !detail.conversation.members.includes(me.id)
					if (thread === null && outsider) {
						return h.view.style(s.screen).children(
							timeline(detail.conversation, detail.messages, null, []),
							h.view.style(s.joinBar).children(
								h.text.style(s.joinText).children(`You're viewing ${name}. Join to post in it.`),
								model.joinError !== null && h.text.style(s.error).prop("role", "alert").children(model.joinError),
								Button(h, { label: `Join ${name}`, tone: "primary", emphasis: "solid", busy: model.joining, onPress: ConversationScreenMessage.PressedJoin(), testID: "join-channel" }),
							),
						)
					}
					const channelLike = detail.conversation.kind === "public" || detail.conversation.kind === "private"
					if (thread === null && detail.conversation.archived === true) {
						return h.view.style(s.screen).children(
							timeline(detail.conversation, detail.messages, null, []),
							h.view.style(s.joinBar).prop("testID", "archived-band").children(
								h.text.style(s.joinText).children("This channel is archived. Its history stays, and nobody can post in it."),
								model.note !== null && h.text.style(s.joinText).prop("role", "status").children(model.note),
								model.problem !== null && h.text.style(s.error).prop("role", "alert").children(model.problem),
								me !== undefined && detail.conversation.members.includes(me.id)
									&& Button(h, { label: "Unarchive", emphasis: "outline", busy: model.unarchiving, onPress: ConversationScreenMessage.PressedArchiveChannel({ archived: false }), testID: "unarchive-channel" }),
							),
						)
					}
					if (thread === null) {
						const field = isDm(detail.conversation) || detail.conversation.kind === "app" ? `Message ${detail.conversation.name}` : `Message ${name}`
						const body = readOnly
							? timeline(detail.conversation, detail.messages, detail.lastRead, detail.readers)
							: ChatScreen(h, { thread: timeline(detail.conversation, detail.messages, detail.lastRead, detail.readers), composer: composer(field) })
						// the channel's details row and tabs show above, and its Canvas and List below, outside the messages' load
						if (channelLike) {
							return h.view.style(model.tab === "messages" ? s.screen : {}).children(
								model.tab === "messages" ? body : null,
								// built only while open: its member list and "Add people" run to hundreds of rows
								...(model.details === null ? [] : detailsSheet(detail.conversation, sharedFiles(detail.messages).length, detail.notify, detail.push ?? null)),
							)
						}
						const ws = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value : undefined
						const files = sharedFiles(detail.messages).length
						if (detail.conversation.kind === "group" && ws !== undefined) {
							const others = membersOf(detail.conversation).filter((p) => p.id !== me?.id)
							const names = formatList(others.map((p) => p.name.split(" ")[0] ?? p.name), localeRead(h)?.locale)
							return h.view.style(s.screen).children(
								// the row opens the group's details: who's in it, its files, what it notifies and pushes
								Pressable(h, { onPress: ConversationScreenMessage.PressedDetails(), props: { ...pressFeedback(s.pressed) } })
									.prop("role", "button").prop("testID", "group-row").prop("aria-label", `${names}. Details`)
									.style(s.detailsRow).children(
										AvatarGroup(h, { key: "faces", props: { label: "In this conversation", people: others.map((p) => ({ id: p.id, name: p.name })), max: 3, size: "xs", static: true } }),
										h.text.style(s.detailsTopic).prop("numberOfLines", 1).children(formatCount(detail.conversation.members.length, "person", "people")),
										h.text.style(s.detailsCount).prop("importantForAccessibility", "no").children("Details ›"),
									),
								body,
								dmSheet(detail.conversation, files, detail.notify, detail.push ?? null),
							)
						}
						const other = detail.conversation.kind === "dm" ? ws?.people.find((p) => p.id !== me?.id && detail.conversation.members.includes(p.id)) : undefined
						if (ws === undefined || other === undefined || other.kind !== "person") return body
						const line = presenceLine(other, ws.call, ws.conversations, h.props.now, localeRead(h)?.locale)
						return h.view.style(s.screen).children(
							// the row opens the DM's details: its files, what it notifies and pushes
							Pressable(h, { onPress: ConversationScreenMessage.PressedDetails(), props: { ...pressFeedback(s.pressed) } })
								.prop("role", "button").prop("testID", "dm-presence").prop("aria-label", `${other.name}, ${line}. Details`)
								.style(s.detailsRow).children(
									Avatar(h, { id: other.id, name: other.name, size: "xs", presence: other.presence, inCall: ws.call?.participants.some((p) => p.id === other.id) === true, decorative: true }),
									h.text.style(s.detailsTopic).prop("numberOfLines", 1).prop("testID", "dm-presence-line").children(line),
									h.text.style(s.detailsCount).prop("importantForAccessibility", "no").children("Details ›"),
								),
							body,
							dmSheet(detail.conversation, sharedFiles(detail.messages).length, detail.notify, detail.push ?? null),
						)
					}
					return Loaded(h, h.queries.thread, {
						label: "Loading replies",
						failed: "Couldn't load this thread.",
						retry: ConversationScreenMessage.PressedRetry(),
						ready: ({ parent, replies }) => ChatScreen(h, { thread: timeline(detail.conversation, [parent, ...replies], null, []), composer: composer("Reply") }),
					})
				},
			}),
			tool !== null && ChannelTools(h, { key: `${tool}-${h.props.id}`, props: { id: h.props.id, tool, now: h.props.now } }),
		)
	},
})
