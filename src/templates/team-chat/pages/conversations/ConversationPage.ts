import { Command, Component, Router, Subscription, UiSchema } from "effect/ui"
import { CallPerson, JoinCall } from "../../queries/Calls.ts"
import { Html, HtmlSubscription } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Duration, Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Actor } from "../../../../domain/Actor.ts"
import { Block } from "../../../../Blocks.ts"
import { Button } from "../../../../Button.ts"
import { ConfirmDialog, Dialog, DialogBody } from "../../../../Dialog.ts"
import { Channel, ChannelMessage } from "../../../../Channel.ts"
import { ChannelHeader, ChannelTab, NotifyLevel } from "../../../../ChannelHeader.ts"
import { Composer, ComposerFile } from "../../../../Composer.ts"
import { ProfileCard } from "../../../../Presence.ts"
import { ChannelFiles } from "../../components/ChannelFiles.ts"
import { sharedFiles } from "../../domain/Files.ts"
import { QueryView } from "../../../../QueryView.ts"
import { toggleReaction } from "../../../../Reactions.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { ThreadPane } from "../../../../ThreadPane.ts"
import { sx, liveRegion } from "../../../../Sx.ts"
import { tint } from "../../../../tints.stylex.ts"
import { color, corner, font, motion, space, stroke, density, weight } from "../../../../tokens.stylex.ts"
import { ChannelCanvas } from "../../components/ChannelCanvas.ts"
import { ChannelList } from "../../components/ChannelList.ts"
import { ChannelDetailsDialog } from "../../components/ChannelDetailsDialog.ts"
import { ForwardDialog } from "../../components/ForwardDialog.ts"
import { ScheduleDialog } from "../../components/ScheduleDialog.ts"
import { AddUploads, ChangeUpload, simulatedTransport, uploadsLayer, WatchUploads } from "../../../../upload/Uploads.ts"
import { agentsIn, ChannelChange, ChannelEdit, channelChangeNote, channelEditOf, channelEditProblem, channelNameOf, chatCommands, Conversation, conversationLabel, shortcutsOf, slashIn, slashPost, typingIn, type ConversationDetail, MessagesTag, MeTag, Person, SavedTag, ScheduledTag, type Tools, ToolsTag, WorkspaceTag } from "../../domain/Chat.ts"
import { RunSlash } from "../../queries/Slash.ts"
import { AnswerWorkflowForm, CancelWorkflowRun, GetWorkflowForms, GetWorkflows, RunWorkflow } from "../../queries/Workflows.ts"
import { WorkflowForm } from "../../../../WorkflowForm.ts"
import { ChangeChannel } from "../../queries/ChangeChannel.ts"
import { ListItem, ListStatus, ListView, newListItem } from "../../domain/ChannelTools.ts"
import { fromLocalInput, sendLaterChoices, timeProblem, toLocalInput, whenPhrase } from "../../domain/Schedule.ts"
import { ActOnCard } from "../../queries/ActOnMessage.ts"
import { SetNotify, SetPush } from "../../queries/Notify.ts"
import { TranslateConversation } from "../../queries/Translate.ts"
import { chatEvents } from "../../queries/ChatEvents.ts"
import { GetConversation } from "../../queries/GetConversation.ts"
import { GetScheduled } from "../../queries/GetScheduled.ts"
import { FollowThread } from "../../queries/FollowThread.ts"
import { GetThread } from "../../queries/GetThread.ts"
import { GetTools } from "../../queries/GetTools.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { conversationHref, dmsHref, homeHref, messageHref, scheduledHref, TeamChatRoute } from "../../routes.ts"
import { GetDraft, threadDraftKey } from "../../queries/SaveDraft.ts"
import { Chat, ChatLive } from "../../services/Chat.ts"
import { safeArea } from "../../../../safeArea.stylex.ts"
import { iconStroke } from "../../../../IconStroke.ts"
import { only } from "../../../../Emit.ts"
import { given, localeOf, localeSource } from "../../../../Locale.ts"


// `/c/:id` and `/c/:id/t/:thread`: one conversation. It opens at the "New" line when there's
// something unread (and marks it read), loads older messages as the reader scrolls up, and keeps
// their place. Sending shows the message at once, faded until the server has it, or with Retry if it
// didn't get there. Up in an empty composer edits the reader's last message; each conversation keeps
// its own draft. Threads open beside the conversation, or as their own screen on a phone, with
// "Also send to #channel". Others typing and writing show as it happens.
//
// A channel's tabs: Messages, Canvas (a doc that lives with it), List (a light tracker), Files and
// Pins. Send's arrow schedules the message for later, or at a custom time; what waits shows over the
// composer. Mentioning an agent (@Scout, @Dispatch) gets its answer where it was asked. Summarize,
// from the header's menu, the thread or ⚡, asks the app for the side panel. A huddle going on here
// shows a LIVE band with Join.

const PAGE = 60

export const ConversationPageMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	LoadedConversation: {},
	SentComposer: { text: Schema.String, files: Schema.Array(ComposerFile) },
	AttachedComposer: { files: Schema.Array(ComposerFile), added: Schema.Array(Schema.Struct({ id: Schema.String, file: Schema.instanceOf(File) })) },
	RequestedRetryUploadComposer: { id: Schema.String },
	SentReplyComposer: { text: Schema.String, broadcast: Schema.Boolean },
	DraftedComposer: { text: Schema.String },
	RequestedEditLastComposer: {},
	FinishedEditRequest: {},
	DraftedReply: { text: Schema.String },
	/** an agent posts in this conversation as the reader */
	RequestedPost: { text: Schema.String },
	RequestedOlderChannel: {},
	RequestedNewerChannel: {},
	RequestedLatestChannel: {},
	RequestedReactionChannel: { message: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	RequestedOpenThreadChannel: { message: Schema.String },
	RequestedEditChannel: { message: Schema.String, body: Schema.String },
	RequestedDeleteChannel: { message: Schema.String },
	RequestedRetryChannel: { message: Schema.String },
	RequestedSaveChannel: { message: Schema.String, on: Schema.Boolean },
	RequestedPinChannel: { message: Schema.String, on: Schema.Boolean },
	RequestedCopyLinkChannel: { message: Schema.String },
	RequestedForwardChannel: { message: Schema.String },
	ClickedJoinChannel: {},
	RequestedMembersHeader: {},
	PickedNewMembers: { people: Schema.Array(Schema.String) },
	ClickedAddMembers: {},
	ClickedLeaveChannel: {},
	AnsweredDetails: { left: Schema.Boolean, reason: Schema.NullOr(Schema.String) },
	ClosedDetails: {},
	ClickedEditChannel: {},
	ChangedChannelEdit: { edit: ChannelEdit },
	ClickedSaveChannel: {},
	ClickedCancelEditChannel: {},
	ClickedArchiveChannel: { archived: Schema.Boolean },
	ClickedDeleteChannel: {},
	ClickedConfirmDeleteChannel: {},
	ClosedDeleteChannel: {},
	/** a rename, archive or delete settled: done, or why not */
	ChangedChannel: { change: ChannelChange, name: Schema.String, reason: Schema.NullOr(Schema.String) },
	JoinedChannel: { reason: Schema.NullOr(Schema.String) },
	/** a slash command settled: what happened, or why not */
	RanSlash: { note: Schema.NullOr(Schema.String), reason: Schema.NullOr(Schema.String) },
	UpdatedForwardTo: { value: Schema.String },
	UpdatedForwardNote: { value: Schema.String },
	ClickedConfirmForward: {},
	ClosedForwardDialog: {},
	SucceededForward: { to: Schema.String },
	FailedForward: { reason: Schema.String },
	RequestedMarkUnreadChannel: { message: Schema.String },
	RequestedActionChannel: { message: Schema.String, action: Schema.String },
	RequestedCloseThreadPane: {},
	RequestedTabHeader: { tab: ChannelTab },
	RequestedCallHeader: { video: Schema.Boolean },
	FailedCall: { reason: Schema.String },
	Rang: {},
	RequestedNotifyHeader: { level: NotifyLevel },
	RequestedPushHeader: { level: Schema.NullOr(NotifyLevel) },
	RequestedMuteHeader: { muted: Schema.Boolean },
	RequestedTranslateHeader: { on: Schema.Boolean },
	ClickedConfirmDelete: {},
	ClosedDeleteDialog: {},
	ClickedCallPerson: {},
	PressedEscape: {},
	SucceededPostMessage: { id: Schema.String },
	FailedPostMessage: { id: Schema.String, reason: Schema.String },
	SettledWrite: { id: Schema.String },
	FailedEditMessage: { message: Schema.String, reason: Schema.String },
	StartedTyping: { actor: Actor, parent: Schema.NullOr(Schema.String) },
	StoppedTyping: { actor: Actor, parent: Schema.NullOr(Schema.String) },
	RequestedScheduleComposer: { preset: Schema.String, text: Schema.String },
	PickedShortcutComposer: { id: Schema.String },
	StartedWorkflow: { run: Schema.String },
	FailedWorkflow: { reason: Schema.String },
	ClickedFillWorkflowForm: { run: Schema.String },
	ClosedWorkflowForm: {},
	SubmittedWorkflowForm: { answers: Schema.Record(Schema.String, Schema.String) },
	SkippedWorkflowForm: {},
	SettledWorkflowForm: { problem: Schema.NullOr(Schema.String) },
	UpdatedScheduleWhen: { value: Schema.String },
	UpdatedScheduleBody: { value: Schema.String },
	ClickedConfirmSchedule: {},
	ClosedScheduleDialog: {},
	SucceededScheduleMessage: { id: Schema.String },
	FailedScheduleMessage: { id: Schema.String, reason: Schema.String },
	RequestedSummaryHeader: {},
	RequestedAskHeader: {},
	ClickedSummarizeThread: {},
	ClickedFollowThread: { on: Schema.Boolean },
	ClickedJoinHuddle: {},
	ClickedCreateTool: { tool: Schema.Literals(["canvas", "list"]) },
	RequestedChangeCanvas: { blocks: Schema.Array(Block) },
	RequestedShareCanvas: {},
	/** the AI's draft was saved on the canvas */
	ChangedCanvasByAi: {},
	/** AI fill changed the list */
	ChangedListByAi: {},
	RequestedViewList: { view: ListView },
	RequestedAddList: { title: Schema.String, status: ListStatus },
	RequestedChangeList: { item: ListItem },
	RequestedRemoveList: { id: Schema.String },
	CompletedCopyLink: { ok: Schema.Boolean },
})
type ConversationPageMessage = typeof ConversationPageMessage.Type

/** What the page asks of the app: the summary panel. */
export const ConversationPageEvents = UiSchema.TaggedEnum({
	/** summarize this conversation, or a thread in it */
	RequestedRecap: { conversation: Schema.String, parent: Schema.NullOr(Schema.String) },
	/** ask the assistant about this conversation, with the thread that's open */
	RequestedAsk: { conversation: Schema.String, parent: Schema.NullOr(Schema.String) },
	/** the composer's text changed: keep it as this conversation's draft. The app saves it, so leaving mid-word loses nothing. */
	RequestedSaveDraft: { conversation: Schema.String, text: Schema.String },
	/** the reader is in this conversation's call and pressed it in the header: open the call full size */
	RequestedOpenCall: {},
})

// --- commands ----------------------------------------------------------------------------------------

/** A DM: its call button rings the person rather than starting a huddle. */
const direct = (props: { readonly id: string; readonly conversations: ReadonlyArray<{ readonly id: string; readonly kind: string }> }) =>
	props.conversations.find((c) => c.id === props.id)?.kind === "dm"

const callPerson = (props: { readonly id: string; readonly now: string }, video: boolean) =>
	CallPerson.make({ conversation: props.id, video, at: props.now }).pipe(
		Command.match({ onSuccess: () => ConversationPageMessage.Rang(), onFailure: ({ reason }) => ConversationPageMessage.FailedCall({ reason }) }),
	)

const PostArgs = {
	conversation: Schema.String,
	id: Schema.String,
	body: Schema.String,
	at: Schema.String,
	parent: Schema.optional(Schema.String),
	broadcast: Schema.optional(Schema.Boolean),
	files: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, size: Schema.Number, type: Schema.String }))),
}

export class PostMessage extends Command.Service<PostMessage>()("team-chat/PostMessage", {
	args: PostArgs, success: ConversationPageMessage, mode: "queue", invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (post) =>
		chat.post(post).pipe(Effect.match({
			onSuccess: () => ConversationPageMessage.SucceededPostMessage({ id: post.id }),
			onFailure: ({ reason }) => ConversationPageMessage.FailedPostMessage({ id: post.id, reason }),
		}))))
}

export class EditMessage extends Command.Service<EditMessage>()("team-chat/EditMessage", {
	args: { id: Schema.String, body: Schema.String }, success: ConversationPageMessage, mode: "queue", invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (edit) =>
		chat.edit(edit).pipe(Effect.match({
			onSuccess: () => ConversationPageMessage.SettledWrite({ id: `edit:${edit.id}` }),
			onFailure: ({ reason }) => ConversationPageMessage.FailedEditMessage({ message: edit.id, reason }),
		}))))
}

export class DeleteMessage extends Command.Service<DeleteMessage>()("team-chat/DeleteMessage", {
	args: { id: Schema.String }, success: ConversationPageMessage, invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ id }) => Effect.as(chat.remove(id), ConversationPageMessage.SettledWrite({ id: `delete:${id}` }))))
}

export class ReactToMessage extends Command.Service<ReactToMessage>()("team-chat/ReactToMessage", {
	args: { message: Schema.String, emoji: Schema.String, on: Schema.Boolean, key: Schema.String }, success: ConversationPageMessage, mode: "queue", invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ key, ...reaction }) => Effect.as(chat.react(reaction), ConversationPageMessage.SettledWrite({ id: key }))))
}

export class SaveMessage extends Command.Service<SaveMessage>()("team-chat/SaveMessage", {
	args: { message: Schema.String, on: Schema.Boolean }, success: ConversationPageMessage, invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (save) => Effect.as(chat.save(save), ConversationPageMessage.SettledWrite({ id: `save:${save.message}` }))))
}

export class PinMessage extends Command.Service<PinMessage>()("team-chat/PinMessage", {
	args: { message: Schema.String, on: Schema.Boolean }, success: ConversationPageMessage, invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (pin) => Effect.as(chat.pin(pin), ConversationPageMessage.SettledWrite({ id: `pin:${pin.message}` }))))
}

export class MarkRead extends Command.Service<MarkRead>()("team-chat/MarkRead", {
	args: { conversation: Schema.String, message: Schema.NullOr(Schema.String) }, mode: "switch", invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (read) => chat.markRead(read)))
}

export class MarkUnread extends Command.Service<MarkUnread>()("team-chat/MarkUnread", {
	args: { conversation: Schema.String, message: Schema.String }, invalidates: () => [WorkspaceTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (unread) => chat.markUnread(unread)))
}

export class MarkThreadRead extends Command.Service<MarkThreadRead>()("team-chat/MarkThreadRead", {
	args: { parent: Schema.String }, invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (thread) => chat.markThreadRead(thread)))
}

export class SetMuted extends Command.Service<SetMuted>()("team-chat/SetMuted", {
	args: { conversation: Schema.String, muted: Schema.Boolean }, invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (mute) => chat.setMuted(mute)))
}

export class ScheduleMessage extends Command.Service<ScheduleMessage>()("team-chat/ScheduleMessage", {
	args: { id: Schema.String, conversation: Schema.String, parent: Schema.NullOr(Schema.String), body: Schema.String, at: Schema.String },
	success: ConversationPageMessage, invalidates: () => [ScheduledTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (message) =>
		chat.schedule(message).pipe(Effect.match({
			onSuccess: () => ConversationPageMessage.SucceededScheduleMessage({ id: message.id }),
			onFailure: ({ reason }) => ConversationPageMessage.FailedScheduleMessage({ id: message.id, reason }),
		}))))
}

/** An agent the message mentions reads it for a moment, then answers where it was asked. */
export class AskAgent extends Command.Service<AskAgent>()("team-chat/AskAgent", {
	args: { conversation: Schema.String, parent: Schema.NullOr(Schema.String), agent: Actor, question: Schema.String, id: Schema.String, at: Schema.String },
	success: ConversationPageMessage, stream: true, mode: "queue", invalidates: () => [MessagesTag, ToolsTag, SavedTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ agent, ...ask }) =>
		Stream.fromEffect(Effect.as(Effect.sleep(Duration.millis(400)), ConversationPageMessage.StartedTyping({ actor: agent, parent: ask.parent }))).pipe(
			Stream.concat(Stream.fromEffect(Effect.andThen(Effect.sleep(Duration.millis(1400)), Effect.as(chat.askAgent({ ...ask, agent: agent.id }), ConversationPageMessage.StoppedTyping({ actor: agent, parent: ask.parent }))))),
		)))
}

/** Saves the canvas once the writer pauses; a newer edit cancels the wait. */
export class SaveCanvas extends Command.Service<SaveCanvas>()("team-chat/SaveCanvas", {
	args: { conversation: Schema.String, blocks: Schema.Array(Block), at: Schema.String }, mode: "switch",
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (canvas) => Effect.andThen(Effect.sleep(Duration.millis(500)), chat.saveCanvas(canvas))))
}

export class CreateTool extends Command.Service<CreateTool>()("team-chat/CreateTool", {
	args: { conversation: Schema.String, tool: Schema.Literals(["canvas", "list"]), at: Schema.String }, invalidates: () => [ToolsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (create) => chat.createTool(create)))
}

export class EditList extends Command.Service<EditList>()("team-chat/EditList", {
	args: { conversation: Schema.String, at: Schema.String, add: Schema.NullOr(ListItem), change: Schema.NullOr(ListItem), remove: Schema.NullOr(Schema.String) },
	mode: "queue", invalidates: () => [ToolsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ conversation, at, add, change, remove }) =>
		add !== null ? chat.addListItem({ conversation, item: add, at })
			: change !== null ? chat.changeListItem({ conversation, item: change, at })
			: remove !== null ? chat.removeListItem({ conversation, id: remove, at })
			: Effect.void))
}


/** Adds people to the channel, or takes the reader out of it. */
export class ChangeChannelMembers extends Command.Service<ChangeChannelMembers>()("team-chat/ChangeChannelMembers", {
	args: { id: Schema.String, add: Schema.Array(Schema.String) }, success: ConversationPageMessage, invalidates: () => [WorkspaceTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ id, add }) => {
		const leaving = add.length === 0
		return (leaving ? chat.leave(id) : chat.addMembers(id, add)).pipe(Effect.match({
			onSuccess: () => ConversationPageMessage.AnsweredDetails({ left: leaving, reason: null }),
			onFailure: ({ reason }) => ConversationPageMessage.AnsweredDetails({ left: leaving, reason }),
		}))
	}))
}

/** The reader joins the public channel they're viewing. */
export class JoinConversation extends Command.Service<JoinConversation>()("team-chat/JoinConversation", {
	args: { id: Schema.String }, success: ConversationPageMessage, invalidates: () => [WorkspaceTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ id }) =>
		chat.join(id).pipe(Effect.match({
			onSuccess: () => ConversationPageMessage.JoinedChannel({ reason: null }),
			onFailure: ({ reason }) => ConversationPageMessage.JoinedChannel({ reason }),
		}))))
}

/** Posts a message elsewhere, quoting another. */
export class ForwardMessage extends Command.Service<ForwardMessage>()("team-chat/ForwardMessage", {
	args: { to: Schema.String, id: Schema.String, body: Schema.String, at: Schema.String, message: Schema.String },
	success: ConversationPageMessage, invalidates: () => [MessagesTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ to, id, body, at, message }) =>
		chat.post({ conversation: to, id, body, at, forward: message }).pipe(Effect.match({
			onSuccess: () => ConversationPageMessage.SucceededForward({ to }),
			onFailure: ({ reason }) => ConversationPageMessage.FailedForward({ reason }),
		}))))
}

/** Copies the address of a page in this app. */
const CopyLink = Command.make("team-chat/CopyLink", { args: { path: Schema.String } }, ({ path }) =>
	Effect.tryPromise({ try: () => navigator.clipboard.writeText(new URL(path, location.href).href), catch: () => "unavailable" as const }).pipe(
		Effect.as(ConversationPageMessage.CompletedCopyLink({ ok: true })),
		Effect.orElseSucceed(() => ConversationPageMessage.CompletedCopyLink({ ok: false })),
	))

// --- the page ----------------------------------------------------------------------------------------

const Pending = Schema.Struct({
	conversation: Schema.String,
	parent: Schema.NullOr(Schema.String),
	broadcast: Schema.Boolean,
	message: ChannelMessage,
	failed: Schema.NullOr(Schema.String),
})

const ConversationPageModel = Schema.Struct({
	/** how many messages to show; grows as the reader scrolls up */
	limit: Schema.Number,
	/** past a linked message far back, how many newer ones to show; grows as the reader scrolls down */
	after: Schema.Number,
	/** what the reader had read when they opened the conversation: the "New" line; undefined until it loads */
	unreadFrom: Schema.optional(Schema.NullOr(Schema.String)),
	/** the reader's posts the server doesn't have yet, or refused */
	posts: Schema.Array(Pending),
	reactions: Schema.Array(Schema.Struct({ key: Schema.String, message: Schema.String, emoji: Schema.String, on: Schema.Boolean })),
	edits: Schema.Array(Schema.Struct({ message: Schema.String, body: Schema.String })),
	deleted: Schema.Array(Schema.String),
	saved: Schema.Array(Schema.Struct({ message: Schema.String, on: Schema.Boolean })),
	/** pins and unpins on their way to the server */
	pinning: Schema.Array(Schema.Struct({ message: Schema.String, on: Schema.Boolean })),
	notify: Schema.NullOr(NotifyLevel),
	/** a push level on its way to the server: `level` null follows the notify level */
	push: Schema.NullOr(Schema.Struct({ level: Schema.NullOr(NotifyLevel) })),
	muted: Schema.NullOr(Schema.Boolean),
	sent: Schema.Number,
	editRequest: Schema.NullOr(Schema.Struct({ message: Schema.String, request: Schema.String })),
	/** asks the composer for the caret back, once an edit Up opened closes */
	refocus: Schema.Number,
	/** who is writing an answer, and where: the conversation (`parent` null) or a thread */
	typing: Schema.Array(Schema.Struct({ actor: Actor, parent: Schema.NullOr(Schema.String) })),
	tab: ChannelTab,
	/** the composer starts over with this text (an app's card filled it in) */
	draft: Schema.NullOr(Schema.Struct({ text: Schema.String, version: Schema.Number })),
	confirmDelete: Schema.NullOr(Schema.String),
	error: Schema.NullOr(Schema.String),
	/** "Custom time…": the text waiting for a time, and the time as typed */
	scheduling: Schema.NullOr(Schema.Struct({ text: Schema.String, when: Schema.String, tried: Schema.Boolean })),
	/** scheduled here, shown before the list catches up */
	waiting: Schema.Array(Schema.Struct({ id: Schema.String, at: Schema.String })),
	/** the canvas as the reader last edited it here */
	canvas: Schema.NullOr(Schema.Array(Block)),
	/** the list as the reader last changed it here */
	list: Schema.NullOr(Schema.Array(ListItem)),
	listView: ListView,
	note: Schema.NullOr(Schema.String),
	/** "Forward": the message, where it goes, the note, and whether it's on its way */
	/** "Join": on its way to the server */
	joining: Schema.Boolean,
	/** the channel's details dialog: people picked to add, a change on its way, the app's refusal */
	details: Schema.NullOr(Schema.Struct({
		adding: Schema.Array(Schema.String), busy: Schema.Boolean, error: Schema.NullOr(Schema.String),
		/** the name, topic and purpose being edited */
		editing: Schema.NullOr(ChannelEdit),
		/** "Delete channel" asks first */
		confirmDelete: Schema.Boolean,
	})),
	/** "Unarchive" from the archived band: on its way */
	unarchiving: Schema.Boolean,
	forwarding: Schema.NullOr(Schema.Struct({ message: Schema.String, to: Schema.String, note: Schema.String, busy: Schema.Boolean, error: Schema.NullOr(Schema.String) })),
	/** the run whose form is open, its answers on their way, and why they were refused */
	workflowForm: Schema.NullOr(Schema.Struct({ run: Schema.String, busy: Schema.Boolean, problem: Schema.NullOr(Schema.String) })),
})
type ConversationPageModel = typeof ConversationPageModel.Type

const ConversationPageProps = Schema.Struct({
	id: Schema.String,
	thread: Schema.NullOr(Schema.String),
	/** the message a link led to: the conversation opens there and marks it */
	focus: Schema.optional(Schema.String),
	/** the tab it opens on: a link to a conversation's files opens Files */
	tab: Schema.optional(ChannelTab),
	now: Schema.String,
	me: Schema.Struct({ id: Schema.String, name: Schema.String }),
	people: Schema.Array(Person),
	conversations: Schema.Array(Conversation),
	/** a DM's other person: "Away · 4:12 PM their time", under their name */
	presence: Schema.optional(Schema.String),
	/** the conversation's huddle: who's in it and whether the reader is */
	call: Schema.NullOr(Schema.Struct({ people: Schema.Number, joined: Schema.Boolean, names: Schema.Array(Schema.String), ids: Schema.optional(Schema.Array(Schema.String)) })),
})
type ConversationPageProps = typeof ConversationPageProps.Type

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, backgroundColor: color.panel },
	row: { display: "flex", flexGrow: 1, minWidth: 0, minHeight: 0 },
	timeline: { display: "grid", gridTemplateRows: "minmax(0, 1fr) auto", flexGrow: 1, minWidth: 0, minHeight: 0 },
	// on a phone an open thread is the whole screen
	hiddenNarrow: { display: { default: "grid", "@container (max-width: 639px)": "none" } },
	header: { display: "block", flexShrink: 0 },
	headerHiddenNarrow: { display: { default: "block", "@container (max-width: 639px)": "none" } },
	composer: { paddingTop: space.xs, paddingBottom: { default: space.lg, "@container (max-width: 639px)": `max(${space.md}, ${safeArea.bottom})` }, paddingInline: { default: space.lg, "@container (max-width: 639px)": space.sm } },
	joinBar: { display: "grid", justifyItems: "center", gap: space.sm, paddingBlock: space.lg, paddingInline: space.xl, textAlign: "center", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	joinText: { margin: 0, fontSize: font.sm, color: color.muted },
	readOnly: { margin: 0, paddingBlock: space.lg, paddingInline: space.xl, textAlign: "center", fontSize: font.sm, color: color.muted, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	error: { margin: 0, paddingInline: space.lg, paddingBlockEnd: space.xs, color: color.danger, fontSize: font.sm },
	loading: { padding: space.xl },
	olderFailed: { display: "flex", alignItems: "center", justifyContent: "center", gap: space.sm, margin: 0, paddingInline: space.lg, paddingBlock: space.xs, color: color.danger, fontSize: font.sm },
	panel: { overflowY: "auto", overscrollBehavior: "contain", minHeight: 0, flexGrow: 1, padding: space.xl },
	tool: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	// a huddle going on here: a quiet band over the composer with a Join button
	live: {
		display: "flex", alignItems: "center", gap: space.md, marginInline: { default: space.lg, "@container (max-width: 639px)": space.sm }, marginBlockEnd: space.sm,
		paddingInline: space.md, paddingBlock: space.sm, borderRadius: corner.card,
		backgroundColor: `color-mix(in srgb, ${color.success} 12%, ${color.panel})`,
	},
	liveIcon: { display: "grid", placeItems: "center", flexShrink: 0, inlineSize: 32, blockSize: 32, borderRadius: corner.control, backgroundColor: color.success, color: color.accentFg },
	liveText: { display: "flex", flexDirection: "column", minWidth: 0, flexGrow: 1, fontSize: font.sm },
	liveTitle: { display: "flex", alignItems: "center", gap: space.sm, fontWeight: `calc(${weight.semibold} + 50)` },
	liveTag: { paddingInline: space.xs, borderRadius: corner.tag, backgroundColor: tint.successStrong, color: color.success, fontSize: font.xs, fontWeight: weight.bold, letterSpacing: "0.04em" },
	liveWho: { color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// messages waiting to send from here: one line over the composer
	waiting: {
		display: "flex", alignItems: "center", gap: space.sm, marginInline: { default: space.lg, "@container (max-width: 639px)": space.sm }, marginBlockEnd: space.xs,
		fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums",
	},
	waitingLink: { color: color.accent, fontWeight: weight.medium, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	note: { margin: 0, marginInline: { default: space.lg, "@container (max-width: 639px)": space.sm }, marginBlockEnd: space.xs, fontSize: font.xs, color: color.success },
	// the tools, then the replies, which scroll in their own viewport so it follows new ones and keeps the reader's place
	threadBody: { display: "grid", gridTemplateRows: "auto minmax(0, 1fr)", minHeight: 0 },
	threadTools: { display: "flex", justifyContent: "flex-end", gap: space.sm, paddingInline: space.md, paddingBlockStart: space.sm },
	summarize: {
		display: "inline-flex", alignItems: "center", gap: space.xs, blockSize: { default: 28, "@media (pointer: coarse)": density.control }, paddingInline: space.sm,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control, backgroundColor: { default: color.panel, "@media (hover: hover) and (pointer: fine)": { default: color.panel, ":hover": color.hover } },
		color: color.fg, fontFamily: "inherit", fontSize: font.xs, fontWeight: weight.medium, cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` }, transitionProperty: "transform, background-color", transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	toolEmpty: { padding: space.xl },
})

const PageAgent = Agent.contract({
	component: "ConversationPage",
	message: ConversationPageMessage,
	id: () => "team-chat-conversation",
	label: (_model: ConversationPageModel, props: ConversationPageProps) => props.id,
	snapshot: {
		schema: Schema.Struct({ conversation: Schema.String, thread: Schema.NullOr(Schema.String), tab: Schema.String }),
		from: (model, props) => ({ conversation: props.id, thread: props.thread, tab: model.tab }),
	},
	actions: {
		RequestedPost: { description: "Post a message in this conversation as the reader" },
		RequestedOpenThreadChannel: { description: "Open a message's thread, by the message id", consequential: false },
	},
})

type Queries = { readonly detail: AsyncResult.AsyncResult<ConversationDetail, unknown> }
type Step = { readonly model: ConversationPageModel; readonly props: ConversationPageProps; readonly queries: Queries }

/** Where the "New" line goes in `detail` as loaded: after what the reader last read, if others wrote since; null if not. */
const unreadLineOf = (detail: ConversationDetail, me: string) => {
	const last = detail.messages.at(-1)
	return last !== undefined && last.id !== detail.lastRead && last.actor.id !== me ? detail.lastRead : null
}

const routeTo = (route: TeamChatRoute) => Router.push(TeamChatRoute, route).pipe(Command.asNoop)

const changeChannel = (conversation: string, name: string, change: ChannelChange) =>
	ChangeChannel.make({ conversation, change }).pipe(Command.match({
		onSuccess: () => ConversationPageMessage.ChangedChannel({ change, name, reason: null }),
		onFailure: ({ reason }) => ConversationPageMessage.ChangedChannel({ change, name, reason }),
	}))
const isDm = (c: Conversation | undefined) => c !== undefined && (c.kind === "dm" || c.kind === "group")

type ToolsStep = Step & { readonly queries: Queries & { readonly tools: AsyncResult.AsyncResult<Tools, unknown> } }

/** The list as the reader sees it: their own changes, or the stored one. */
const listOf = ($: ToolsStep): ReadonlyArray<ListItem> =>
	$.model.list ?? (AsyncResult.isSuccess($.queries.tools) ? $.queries.tools.value.list?.items ?? [] : [])

/** Puts the reader's text in the queue to go out at `at`; the composer has already let it go. */
const schedule = ($: Step, text: string, at: string) => {
	const id = `${$.props.id}-scheduled-${Date.parse($.props.now)}-${$.model.sent}`
	return {
		model: { ...$.model, sent: $.model.sent + 1, error: null, note: null, waiting: [...$.model.waiting, { id, at }] },
		commands: [ScheduleMessage.make({ id, conversation: $.props.id, parent: null, body: text.trim(), at })],
	}
}

/** A composer file's id on the upload list: the composer's ids start over when it does (a new conversation or draft). */
const uploadId = ($: Pick<Step, "model" | "props">, file: string) => `${$.props.id}:${$.model.draft?.version ?? 0}:${file}`

/** Posts the reader's message (or thread reply): it shows at once, and settles when the server has it. */
const post = ($: Step, text: string, options: { readonly parent: string | null; readonly broadcast: boolean; readonly files: ReadonlyArray<ComposerFile> }) => {
	const body = text.trim()
	if ((body === "" && options.files.length === 0) || !AsyncResult.isSuccess($.queries.detail)) return undefined
	const detail = $.queries.detail.value
	const id = `${detail.conversation.id}-${detail.next}-${$.model.sent}`
	const files = options.files.map(({ id: fileId, name, size, type }) => ({ id: fileId, name, size, type }))
	const message: ChannelMessage = {
		id, actor: { id: $.props.me.id, name: $.props.me.name, kind: "person" }, at: $.props.now, body,
		...(files.length === 0 ? {} : { attachments: files }),
	}
	// an agent answers where it was asked: mentioned anywhere, or written to in its own conversation
	const own = detail.conversation.kind === "app" ? $.props.people.filter((p) => p.kind === "agent" && detail.conversation.members.includes(p.id)) : []
	const asked = [...new Map([...agentsIn(body, $.props.people), ...own].map((p) => [p.id, p] as const)).values()]
	const asks = asked.map((agent, i) => AskAgent.make({
		conversation: detail.conversation.id,
		// the answer goes where the question was: the channel, the thread, or the agent's own conversation
		parent: options.parent,
		agent: { id: agent.id, name: agent.name, kind: "agent" },
		question: body,
		id: `${id}-${agent.id}-${i}`,
		at: $.props.now,
	}))
	return {
		model: {
			...$.model,
			sent: $.model.sent + 1,
			error: null,
			posts: [...$.model.posts, { conversation: detail.conversation.id, parent: options.parent, broadcast: options.broadcast, message, failed: null }],
		},
		commands: [
			// the stored list has the message by the time the pending copy goes, so it never blinks out
			PostMessage.make({ conversation: detail.conversation.id, id, body, at: $.props.now, ...(options.parent === null ? {} : { parent: options.parent, broadcast: options.broadcast }), ...(files.length === 0 ? {} : { files }) }).pipe(Command.afterRefetch("3 seconds")),
			...asks,
		],
	}
}

export const ConversationPageNoDeps = Html.component({
	name: "ConversationPage",
	props: ConversationPageProps,
	model: ConversationPageModel,
	message: ConversationPageMessage,
	events: ConversationPageEvents,
	reads: { locale: localeSource },
	queries: {
		detail: {
			query: GetConversation,
			args: ({ props, model }) => ({ id: props.id, limit: model.limit, ...(props.focus === undefined || props.thread !== null ? {} : { around: props.focus, after: model.after }) }),
		},
		thread: { query: GetThread, args: ({ props }) => (props.thread === null ? undefined : { conversation: props.id, parent: props.thread }) },
		reply: { query: GetDraft, args: ({ props }) => (props.thread === null ? undefined : { conversation: threadDraftKey(props.id, props.thread) }) },
		tools: { query: GetTools, args: ({ props }) => ({ conversation: props.id }) },
		scheduled: { query: GetScheduled, args: () => ({}) },
		uploads: { query: WatchUploads, args: () => ({}) },
		flows: { query: GetWorkflows, args: () => ({}) },
		forms: { query: GetWorkflowForms, args: () => ({}) },
	},
	restore: (model) => ({ ...model, typing: [], confirmDelete: null, error: null, scheduling: null, note: null, forwarding: null, joining: false, details: null, unarchiving: false, workflowForm: null }),
}).make({
	init: ($) => ({
		limit: PAGE, after: PAGE, posts: [], reactions: [], edits: [], deleted: [], saved: [], pinning: [], notify: null, push: null, muted: null, sent: 0, editRequest: null, refocus: 0,
		typing: [], tab: $.props.tab ?? "messages", draft: null, confirmDelete: null, error: null,
		scheduling: null, waiting: [], canvas: null, list: null, listView: "table" as const, note: null, forwarding: null, joining: false, details: null, unarchiving: false, workflowForm: null,
	}),
	subscriptions: ($) => {
		// each time the newest message changes (on load, hydrated or fetched, and as messages arrive)
		const detail = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value : undefined
		const newest = detail === undefined ? undefined : `${detail.conversation.id}:${detail.messages.at(-1)?.id ?? ""}:${detail.lastRead ?? ""}`
		return [
			newest !== undefined && Subscription.make("team-chat-loaded", newest, () => Stream.make(ConversationPageMessage.LoadedConversation())),
			PageAgent($),
			// who's typing here, as others start and stop
			Subscription.make("team-chat-typing", $.props.id, () => chatEvents.pipe(
				Stream.filter(typingIn($.props.id)),
				Stream.map(({ actor, on, parent }) => (on ? ConversationPageMessage.StartedTyping({ actor, parent: parent ?? null }) : ConversationPageMessage.StoppedTyping({ actor, parent: parent ?? null }))),
			)),
			// Escape marks the conversation read: the "New" line goes
			$.props.thread === null && $.model.unreadFrom !== undefined && $.model.unreadFrom !== null &&
				HtmlSubscription.onDocument("keydown", ({ key, defaultPrevented, modal, composing, editable }) =>
					key === "Escape" && !defaultPrevented && !modal && !composing && !editable ? ConversationPageMessage.PressedEscape() : undefined),
		]
	},
	update: {
		LoadedConversation: ($) => {
			if (!AsyncResult.isSuccess($.queries.detail)) return $.model
			const detail = $.queries.detail.value
			const last = detail.messages.at(-1)
			const unread = last !== undefined && last.id !== detail.lastRead && last.actor.id !== $.props.me.id
			const read = unread ? [MarkRead.make({ conversation: detail.conversation.id, message: last.id })] : []
			// the "New" line is where the reader was when they opened the conversation; it stays while they read,
			// and the messages since it stay loaded once marking them read lets the server send fewer
			if ($.model.unreadFrom !== undefined) return read.length > 0 ? $.run(...read) : $.model
			const line = unreadLineOf(detail, $.props.me.id)
			const at = line === null ? -1 : detail.messages.findLastIndex((m) => m.id === line)
			return $.evolve({ unreadFrom: line, limit: (n) => (at === -1 ? n : Math.max(n, detail.messages.length - at + PAGE)) }).run(...read)
		},
		PressedEscape: ($) => $.evolve({ unreadFrom: null }),
		ClickedRetry: ($) => $.run(ReloadChat.make()),
		RequestedNewerChannel: ($) =>
			AsyncResult.isSuccess($.queries.detail) && $.queries.detail.value.later === true ? $.evolve({ after: (n) => n + PAGE }) : $.model,
		// the newest, from a window around a link: the conversation without the link
		RequestedLatestChannel: ($) => $.run(routeTo(TeamChatRoute.Conversation({ params: { id: $.props.id } }))),
		RequestedOlderChannel: ($) =>
			AsyncResult.isSuccess($.queries.detail) && $.queries.detail.value.more ? $.evolve({ limit: (n) => n + PAGE }) : $.model,
		SentComposer: ($, { text, files }) => {
			const slash = files.length === 0 ? slashIn(text) : undefined
			const posted = slash === undefined ? undefined : slashPost(slash)
			if (slash !== undefined && posted === undefined) {
				return $.evolve({ note: null, error: null }).run(RunSlash.make({ conversation: $.props.id, command: slash.command, rest: slash.rest, at: $.props.now }).pipe(Command.match({
					onSuccess: (note) => ConversationPageMessage.RanSlash({ note, reason: null }),
					onFailure: ({ reason }) => ConversationPageMessage.RanSlash({ note: null, reason }),
				})))
			}
			const next = post($, posted ?? text, { parent: null, broadcast: false, files })
			// the files are the message's now: off the upload list
			return next === undefined ? $.model : $.set(next.model).run(...next.commands, ...files.map((f) => ChangeUpload.make({ id: uploadId($, f.id), action: "remove" })))
		},
		// new files go up at once; a file taken off the composer stops
		AttachedComposer: ($, { files, added }) => {
			const kept = new Set(files.map((f) => uploadId($, f.id)))
			const dropped = AsyncResult.getOrElse($.queries.uploads, () => []).filter((u) => u.id.startsWith(uploadId($, "")) && !kept.has(u.id))
			return $.run(
				...(added.length === 0 ? [] : [AddUploads.make({ files: added.map((a) => a.file), ids: added.map((a) => uploadId($, a.id)) })]),
				...dropped.map((u) => ChangeUpload.make({ id: u.id, action: "remove" })),
			)
		},
		RequestedRetryUploadComposer: ($, { id }) => $.run(ChangeUpload.make({ id: uploadId($, id), action: "retry" })),
		RequestedPost: ($, { text }) => {
			const next = post($, text, { parent: null, broadcast: false, files: [] })
			return next === undefined ? $.model : $.set(next.model).run(...next.commands)
		},
		SentReplyComposer: ($, { text, broadcast }) => {
			if ($.props.thread === null) return $.model
			const next = post($, text, { parent: $.props.thread, broadcast, files: [] })
			return next === undefined ? $.model : $.set(next.model).run(...next.commands)
		},
		SucceededPostMessage: ($, { id }) => $.evolve({ posts: (all) => all.filter((p) => p.message.id !== id) }),
		FailedPostMessage: ($, { id, reason }) => $.evolve({ posts: (all) => all.map((p) => (p.message.id === id ? { ...p, failed: reason } : p)) }),
		RequestedRetryChannel: ($, { message }) => {
			const failed = $.model.posts.find((p) => p.message.id === message && p.failed !== null)
			if (failed === undefined) return $.model
			return $.evolve({ posts: (all) => all.map((p) => (p.message.id === message ? { ...p, failed: null } : p)) })
				.run(PostMessage.make({
					conversation: failed.conversation, id: message, body: failed.message.body, at: failed.message.at,
					...(failed.parent === null ? {} : { parent: failed.parent, broadcast: failed.broadcast }),
				}).pipe(Command.afterRefetch("3 seconds")))
		},
		DraftedReply: ($, { text }) =>
			$.props.thread === null ? $.model : $.emit(ConversationPageEvents.RequestedSaveDraft({ conversation: threadDraftKey($.props.id, $.props.thread), text })),
		DraftedComposer: ($, { text }) => $.emit(ConversationPageEvents.RequestedSaveDraft({ conversation: $.props.id, text })),
		RequestedEditLastComposer: ($) => {
			if (!AsyncResult.isSuccess($.queries.detail)) return $.model
			// a message still sending counts: the Channel opens it once it's stored
			const sending = $.model.posts.filter((p) => p.conversation === $.props.id && p.parent === null && p.failed === null).map((p) => p.message)
			const last = [...$.queries.detail.value.messages, ...sending].reverse().find((m) => m.actor.id === $.props.me.id && m.deleted !== true && m.card === undefined)
			return last === undefined ? $.model : $.evolve({ editRequest: { message: last.id, request: `${last.id}:${$.model.sent}` }, sent: (n) => n + 1 })
		},
		// the edit Up opened closed: the caret goes back to the composer, as it was before Up
		FinishedEditRequest: ($) => $.evolve({ editRequest: null, refocus: (n) => n + 1 }),
		RequestedEditChannel: ($, { message, body }) =>
			$.evolve({ edits: (all) => [...all.filter((e) => e.message !== message), { message, body }], editRequest: null })
				.run(EditMessage.make({ id: message, body })),
		FailedEditMessage: ($, { message, reason }) => $.evolve({ edits: (all) => all.filter((e) => e.message !== message), error: reason }),
		RequestedDeleteChannel: ($, { message }) => {
			// a message that never reached the server just goes
			if ($.model.posts.some((p) => p.message.id === message && p.failed !== null)) return $.evolve({ posts: (all) => all.filter((p) => p.message.id !== message) })
			return $.evolve({ confirmDelete: message })
		},
		ClickedConfirmDelete: ($) => {
			const message = $.model.confirmDelete
			return message === null ? $.model : $.evolve({ confirmDelete: null, deleted: (all) => [...all, message] }).run(DeleteMessage.make({ id: message }))
		},
		ClosedDeleteDialog: ($) => $.evolve({ confirmDelete: null }),
		SettledWrite: ($, { id }) => {
			if (id.startsWith("edit:")) return $.evolve({ edits: (all) => all.filter((e) => e.message !== id.slice(5)) })
			if (id.startsWith("save:")) return $.evolve({ saved: (all) => all.filter((s) => s.message !== id.slice(5)) })
			if (id.startsWith("pin:")) return $.evolve({ pinning: (all) => all.filter((s) => s.message !== id.slice(4)) })
			if (id.startsWith("delete:")) return $.model
			return $.evolve({ reactions: (all) => all.filter((r) => r.key !== id) })
		},
		RequestedReactionChannel: ($, { message, emoji, on }) => {
			const key = `react:${message}:${emoji}:${$.model.sent}`
			return $.evolve({ reactions: (all) => [...all, { key, message, emoji, on }], sent: (n) => n + 1 }).run(ReactToMessage.make({ message, emoji, on, key }))
		},
		RequestedSaveChannel: ($, { message, on }) =>
			$.evolve({ saved: (all) => [...all.filter((s) => s.message !== message), { message, on }] }).run(SaveMessage.make({ message, on })),
		// a reply's link opens its thread; anything else opens in the conversation
		RequestedCopyLinkChannel: ($, { message }) => {
			const inThread = $.props.thread !== null && message !== $.props.thread
			return $.run(CopyLink.make({ path: messageHref($.props.id, message, inThread ? $.props.thread! : undefined) }))
		},
		ClickedJoinChannel: ($) => ($.model.joining ? $.model : $.evolve({ joining: true, error: null }).run(JoinConversation.make({ id: $.props.id }))),
		RequestedMembersHeader: ($) => {
			const kind = $.props.conversations.find((c) => c.id === $.props.id)?.kind
			return kind === "public" || kind === "private" ? $.evolve({ details: { adding: [], busy: false, error: null, editing: null, confirmDelete: false } }) : $.model
		},
		PickedNewMembers: ($, { people }) => $.evolve({ details: (d) => (d === null ? null : { ...d, adding: people, error: null }) }),
		ClickedAddMembers: ($) => {
			const d = $.model.details
			return d === null || d.busy || d.adding.length === 0 ? $.model
				: $.evolve({ details: { ...d, busy: true, error: null } }).run(ChangeChannelMembers.make({ id: $.props.id, add: d.adding }))
		},
		ClickedLeaveChannel: ($) => {
			const d = $.model.details
			return d === null || d.busy ? $.model : $.evolve({ details: { ...d, busy: true, error: null } }).run(ChangeChannelMembers.make({ id: $.props.id, add: [] }))
		},
		AnsweredDetails: ($, { left, reason }) => {
			if (reason !== null) return $.evolve({ details: (d) => (d === null ? null : { ...d, busy: false, error: reason }) })
			if (!left) return $.evolve({ details: (d) => (d === null ? null : { ...d, adding: [], busy: false }), note: "Added." })
			// a private channel is gone once the reader leaves it; a public one can still be read
			const closed = $.props.conversations.find((c) => c.id === $.props.id)?.kind === "private"
			const next = $.evolve({ details: null, note: closed ? null : "You left. You can still read it." })
			return closed ? next.run(routeTo(TeamChatRoute.Home())) : next
		},
		ClosedDetails: ($) => ($.model.details?.busy === true ? $.model : $.evolve({ details: null })),
		ClickedEditChannel: ($) => {
			const c = $.props.conversations.find((x) => x.id === $.props.id)
			return c === undefined ? $.model : $.evolve({ details: (d) => (d === null ? null : { ...d, editing: channelEditOf(c), error: null }) })
		},
		ChangedChannelEdit: ($, { edit }) => $.evolve({ details: (d) => (d === null || d.editing === null ? d : { ...d, editing: edit, error: null }) }),
		ClickedCancelEditChannel: ($) => $.evolve({ details: (d) => (d === null || d.busy ? d : { ...d, editing: null, error: null }) }),
		ClickedSaveChannel: ($) => {
			const d = $.model.details
			const c = $.props.conversations.find((x) => x.id === $.props.id)
			if (d === null || d.editing === null || d.busy || c === undefined) return $.model
			if (channelEditProblem(d.editing, c, $.props.conversations) !== null) return $.evolve({ details: { ...d, editing: { ...d.editing, tried: true } } })
			const { name, topic, purpose } = d.editing
			return $.evolve({ details: { ...d, busy: true, error: null } }).run(changeChannel($.props.id, c.name, { _tag: "Edit", name, topic, purpose }))
		},
		ClickedArchiveChannel: ($, { archived }) => {
			const c = $.props.conversations.find((x) => x.id === $.props.id)
			if (c === undefined || $.model.details?.busy === true || $.model.unarchiving) return $.model
			const run = changeChannel($.props.id, c.name, { _tag: "Archive", archived })
			return archived ? $.evolve({ details: (d) => (d === null ? null : { ...d, busy: true, error: null }) }).run(run) : $.evolve({ unarchiving: true, error: null }).run(run)
		},
		ClickedDeleteChannel: ($) => $.evolve({ details: (d) => (d === null || d.busy ? d : { ...d, confirmDelete: true, error: null }) }),
		ClosedDeleteChannel: ($) => $.evolve({ details: (d) => (d === null ? null : { ...d, confirmDelete: false }) }),
		ClickedConfirmDeleteChannel: ($) => {
			const c = $.props.conversations.find((x) => x.id === $.props.id)
			const d = $.model.details
			return c === undefined || d === null || d.busy ? $.model
				: $.evolve({ details: { ...d, busy: true, confirmDelete: false, error: null } }).run(changeChannel($.props.id, c.name, { _tag: "Delete" }))
		},
		ChangedChannel: ($, { change, name, reason }) => {
			if (reason !== null) return $.model.details === null ? $.evolve({ unarchiving: false, error: reason }) : $.evolve({ unarchiving: false, details: (d) => (d === null ? null : { ...d, busy: false, error: reason }) })
			const note = channelChangeNote(change, change._tag === "Edit" ? channelNameOf(change.name) : name)
			if (change._tag === "Edit") return $.evolve({ details: (d) => (d === null ? null : { ...d, busy: false, editing: null }), note })
			const next = $.evolve({ details: null, unarchiving: false, note })
			return change._tag === "Delete" ? next.run(routeTo(TeamChatRoute.Home())) : next
		},
		RanSlash: ($, { note, reason }) => $.evolve({ note, error: reason }),
		JoinedChannel: ($, { reason }) => $.evolve({ joining: false, error: reason, note: reason === null ? "You joined." : null }),
		RequestedForwardChannel: ($, { message }) =>
			$.evolve({ forwarding: { message, to: "", note: "", busy: false, error: null }, note: null }),
		UpdatedForwardTo: ($, { value }) => $.evolve({ forwarding: (f) => (f === null ? null : { ...f, to: value, error: null }) }),
		UpdatedForwardNote: ($, { value }) => $.evolve({ forwarding: (f) => (f === null ? null : { ...f, note: value }) }),
		ClickedConfirmForward: ($) => {
			const f = $.model.forwarding
			if (f === null || f.busy) return $.model
			if (f.to === "") return $.evolve({ forwarding: { ...f, error: "Choose where to forward it." } })
			const id = `${f.to}-fwd-${Date.parse($.props.now)}-${$.model.sent}`
			return $.evolve({ forwarding: { ...f, busy: true, error: null }, sent: (n) => n + 1 })
				.run(ForwardMessage.make({ to: f.to, id, body: f.note.trim(), at: $.props.now, message: f.message }))
		},
		ClosedForwardDialog: ($) => ($.model.forwarding?.busy === true ? $.model : $.evolve({ forwarding: null })),
		SucceededForward: ($, { to }) => {
			const c = $.props.conversations.find((x) => x.id === to)
			return $.evolve({ forwarding: null, note: `Forwarded to ${c === undefined ? "the conversation" : conversationLabel(c)}.`, error: null })
		},
		FailedForward: ($, { reason }) => $.evolve({ forwarding: (f) => (f === null ? null : { ...f, busy: false, error: reason }) }),
		RequestedPinChannel: ($, { message, on }) =>
			$.evolve({ pinning: (all) => [...all.filter((s) => s.message !== message), { message, on }] }).run(PinMessage.make({ message, on })),
		RequestedMarkUnreadChannel: ($, { message }) => {
			if (!AsyncResult.isSuccess($.queries.detail)) return $.model
			const list = $.queries.detail.value.messages
			const at = list.findIndex((m) => m.id === message)
			return $.evolve({ unreadFrom: at <= 0 ? null : list[at - 1]!.id }).run(MarkUnread.make({ conversation: $.props.id, message }))
		},
		RequestedActionChannel: ($, { message, action }) => {
			if (action === "join-call") return $.run(JoinCall.make({ conversation: $.props.id, at: $.props.now }))
			if (action === "answer-standup") {
				return $.evolve({ draft: { text: "Done: \nNext: \nBlocked by: nothing", version: ($.model.draft?.version ?? 0) + 1 } })
			}
			return $.run(ActOnCard.make({ message, action, at: $.props.now }))
		},
		RequestedOpenThreadChannel: ($, { message }) =>
			$.run(routeTo(TeamChatRoute.Thread({ params: { id: $.props.id, thread: message } })), MarkThreadRead.make({ parent: message })),
		RequestedCloseThreadPane: ($) => $.run(routeTo(TeamChatRoute.Conversation({ params: { id: $.props.id } }))),
		RequestedTabHeader: ($, { tab }) => $.evolve({ tab }),
		// a DM calls the person; anywhere else it's a huddle
		RequestedCallHeader: ($, { video }) => $.props.call?.joined === true ? $.emit(ConversationPageEvents.RequestedOpenCall()) : direct($.props) ? $.run(callPerson($.props, video)) : $.run(JoinCall.make({ conversation: $.props.id, at: $.props.now })),
		FailedCall: ($, { reason }) => $.evolve({ error: reason }),
		Rang: ($) => $.model,
		ClickedCallPerson: ($) => $.run(JoinCall.make({ conversation: $.props.id, at: $.props.now })),
		RequestedNotifyHeader: ($, { level }) => $.evolve({ notify: level }).run(SetNotify.make({ conversation: $.props.id, level })),
		RequestedPushHeader: ($, { level }) => $.evolve({ push: { level } }).run(SetPush.make({ conversation: $.props.id, level })),
		RequestedMuteHeader: ($, { muted }) => $.evolve({ muted }).run(SetMuted.make({ conversation: $.props.id, muted })),
		RequestedTranslateHeader: ($, { on }) => $.run(TranslateConversation.make({ conversation: $.props.id, on })),
		// one person types in one place at a time
		StartedTyping: ($, { actor, parent }) => $.evolve({ typing: (all) => [...all.filter((x) => x.actor.id !== actor.id), { actor, parent }] }),
		StoppedTyping: ($, { actor, parent }) => $.evolve({ typing: (all) => all.filter((x) => x.actor.id !== actor.id || x.parent !== parent) }),
		RequestedScheduleComposer: ($, { preset, text }) => {
			if (text.trim() === "") return $.model
			if (preset === "custom") {
				const first = sendLaterChoices($.props.now)[0]
				return $.evolve({ scheduling: { text, when: toLocalInput(first?.id ?? $.props.now), tried: false } })
			}
			const next = schedule($, text, preset)
			return $.set(next.model).run(...next.commands)
		},
		UpdatedScheduleWhen: ($, { value }) => $.evolve({ scheduling: (s) => (s === null ? null : { ...s, when: value }) }),
		UpdatedScheduleBody: ($, { value }) => $.evolve({ scheduling: (s) => (s === null ? null : { ...s, text: value }) }),
		ClickedConfirmSchedule: ($) => {
			const s = $.model.scheduling
			if (s === null) return $.model
			const at = fromLocalInput(s.when)
			if (timeProblem(at, $.props.now) !== null || s.text.trim() === "") return $.evolve({ scheduling: { ...s, tried: true } })
			const next = schedule({ ...$, model: { ...$.model, scheduling: null } }, s.text, at!)
			return $.set(next.model).run(...next.commands)
		},
		// closing the dialog keeps what was written: it goes back in the composer
		ClosedScheduleDialog: ($) => {
			const s = $.model.scheduling
			return s === null ? $.model : $.evolve({ scheduling: null, draft: { text: s.text, version: ($.model.draft?.version ?? 0) + 1 } })
		},
		SucceededScheduleMessage: ($) => $.model,
		FailedScheduleMessage: ($, { id, reason }) => $.evolve({ waiting: (all) => all.filter((w) => w.id !== id), error: reason, note: null }),
		PickedShortcutComposer: ($, { id }) => {
			if (id === "summarize") return $.emit(ConversationPageEvents.RequestedRecap({ conversation: $.props.id, parent: null }))
			if (id === "ask") return $.emit(ConversationPageEvents.RequestedAsk({ conversation: $.props.id, parent: $.props.thread }))
			if (id === "huddle") return $.props.call?.joined === true ? $.model : $.run(JoinCall.make({ conversation: $.props.id, at: $.props.now }))
			if (id === "call" || id === "video") return $.run(callPerson($.props, id === "video"))
			if (id === "canvas" || id === "list") return $.evolve({ tab: id })
			if (id === "remind") return $.evolve({ draft: { text: "@Dispatch remind me about ", version: ($.model.draft?.version ?? 0) + 1 } })
			if (!shortcutsOf(AsyncResult.getOrElse($.queries.flows, () => [])).some((w) => w.id === id)) return $.model
			const run = `${$.props.id}-workflow-${id}-${$.model.sent}`
			return $.evolve({ sent: (n) => n + 1, error: null }).run(RunWorkflow.make({ conversation: $.props.id, workflow: id, id: run, at: $.props.now }).pipe(Command.match({
				onSuccess: () => ConversationPageMessage.StartedWorkflow({ run }),
				onFailure: ({ reason }) => ConversationPageMessage.FailedWorkflow({ reason }),
			})))
		},
		// a run that stops on a form opens it at once; one that doesn't has already posted
		StartedWorkflow: ($, { run }) => $.evolve({ workflowForm: { run, busy: false, problem: null } }),
		FailedWorkflow: ($, { reason }) => $.evolve({ error: reason }),
		ClickedFillWorkflowForm: ($, { run }) => $.evolve({ workflowForm: { run, busy: false, problem: null } }),
		ClosedWorkflowForm: ($) => $.evolve({ workflowForm: null }),
		SubmittedWorkflowForm: ($, { answers }) => {
			const open = $.model.workflowForm
			if (open === null || open.busy) return $.model
			return $.evolve({ workflowForm: { ...open, busy: true, problem: null } }).run(AnswerWorkflowForm.make({ run: open.run, answers, at: $.props.now }).pipe(Command.match({
				onSuccess: () => ConversationPageMessage.SettledWorkflowForm({ problem: null }),
				onFailure: ({ reason }) => ConversationPageMessage.SettledWorkflowForm({ problem: reason }),
			})))
		},
		SkippedWorkflowForm: ($) => {
			const open = $.model.workflowForm
			if (open === null) return $.model
			return $.evolve({ workflowForm: null, note: "Form skipped. The workflow stopped." }).run(CancelWorkflowRun.make({ run: open.run, at: $.props.now }).pipe(Command.match({
				onSuccess: () => ConversationPageMessage.SettledWorkflowForm({ problem: null }),
				onFailure: ({ reason }) => ConversationPageMessage.FailedWorkflow({ reason }),
			})))
		},
		SettledWorkflowForm: ($, { problem }) => (problem === null
			? $.evolve({ workflowForm: null })
			: $.evolve({ workflowForm: (f) => (f === null ? null : { ...f, busy: false, problem }) })),
		RequestedSummaryHeader: ($) => $.emit(ConversationPageEvents.RequestedRecap({ conversation: $.props.id, parent: null })),
		RequestedAskHeader: ($) => $.emit(ConversationPageEvents.RequestedAsk({ conversation: $.props.id, parent: $.props.thread })),
		ClickedFollowThread: ($, { on }) => $.props.thread === null ? $.model : $.run(FollowThread.make({ parent: $.props.thread, on })),
		ClickedSummarizeThread: ($) => $.props.thread === null ? $.model : $.emit(ConversationPageEvents.RequestedRecap({ conversation: $.props.id, parent: $.props.thread })),
		ClickedJoinHuddle: ($) => $.props.call?.joined === true ? $.model : $.run(JoinCall.make({ conversation: $.props.id, at: $.props.now })),
		ClickedCreateTool: ($, { tool }) => $.run(CreateTool.make({ conversation: $.props.id, tool, at: $.props.now })),
		RequestedChangeCanvas: ($, { blocks }) => $.evolve({ canvas: blocks }).run(SaveCanvas.make({ conversation: $.props.id, blocks, at: $.props.now })),
		RequestedShareCanvas: ($) => $.run(CopyLink.make({ path: conversationHref($.props.id) })),
		ChangedCanvasByAi: ($) => $.evolve({ canvas: null }),
		ChangedListByAi: ($) => $.evolve({ list: null }),
		CompletedCopyLink: ($, { ok }) => $.evolve({ note: ok ? "Link copied." : null, error: ok ? null : "Couldn’t copy the link. Copy it from the address bar instead." }),
		RequestedViewList: ($, { view }) => $.evolve({ listView: view }),
		RequestedAddList: ($, { title, status }) => {
			const items = listOf($)
			const item = newListItem($.props.id, items, $.model.sent, title, status, $.props.me.id)
			return $.evolve({ list: [...items, item], sent: (n) => n + 1 }).run(EditList.make({ conversation: $.props.id, at: $.props.now, add: item, change: null, remove: null }))
		},
		RequestedChangeList: ($, { item }) =>
			$.evolve({ list: listOf($).map((x) => (x.id === item.id ? item : x)) }).run(EditList.make({ conversation: $.props.id, at: $.props.now, add: null, change: item, remove: null })),
		RequestedRemoveList: ($, { id }) =>
			$.evolve({ list: listOf($).filter((x) => x.id !== id) }).run(EditList.make({ conversation: $.props.id, at: $.props.now, add: null, change: null, remove: id })),
	},
	view: (h, model) => {
		const props = h.props
		const { people, conversations } = props
		const result = h.queries.detail
		const summary = conversations.find((c) => c.id === props.id)
		if (AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "ConversationNotFound")) {
			return h.div.attrs(sx(styles.page)).children(EmptyState(h, {
				headingLevel: 2, title: "This conversation doesn’t exist", hint: "It may have been archived, or you were removed from it.",
				actions: [h.a.attrs({ href: homeHref() }).children("Back to your conversations")],
			}))
		}
		// what was last read stays on screen when earlier messages fail to load
		const detail = AsyncResult.getOrElse(result, () => undefined)
		const olderFailed = AsyncResult.isFailure(result) && detail !== undefined
		const retry = ConversationPageMessage.ClickedRetry()
		// this composer's files on the upload list, by the composer's own ids
		const prefix = uploadId({ model, props }, "")
		const composerUploads = AsyncResult.getOrElse(h.queries.uploads, () => [])
			.filter((u) => u.id.startsWith(prefix))
			.map(({ id, loaded, outcome }) => ({ id: id.slice(prefix.length), ...(loaded === undefined ? {} : { loaded }), ...(outcome === undefined ? {} : { outcome }) }))
		// drawn with the first messages, before the page keeps it: no render without it
		const unreadFrom = model.unreadFrom !== undefined ? model.unreadFrom : detail === undefined ? null : unreadLineOf(detail, props.me.id)
		const conversation = detail?.conversation ?? summary
		const channelLike = conversation === undefined || conversation.kind === "public" || conversation.kind === "private"
		const label = conversation === undefined ? props.id : channelLike ? `#${conversation.name}` : conversation.name
		const stored = detail?.messages ?? []
		const has = new Set(stored.map((m) => m.id))
		const edit = new Map(model.edits.map((e) => [e.message, e.body]))
		const save = new Map(model.saved.map((s) => [s.message, s.on]))
		const pin = new Map(model.pinning.map((s) => [s.message, s.on]))
		const apply = (m: ChannelMessage): ChannelMessage => {
			const mine = model.reactions.filter((r) => r.message === m.id)
			const body = edit.get(m.id)
			const saved = save.get(m.id)
			const pinned = pin.get(m.id)
			const deleted = model.deleted.includes(m.id)
			return {
				...m,
				...(mine.length === 0 ? {} : { reactions: mine.reduce((all, r) => toggleReaction(all, r.emoji, r.on, props.me.name), m.reactions ?? []) }),
				...(body === undefined ? {} : { body, edited: true }),
				...(saved === undefined ? {} : { saved }),
				...(pinned === undefined ? {} : { pinned }),
				...(deleted ? { deleted: true, body: "" } : {}),
			}
		}
		const pendingOf = (p: typeof model.posts[number]): ChannelMessage => ({ ...p.message, delivery: p.failed === null ? "pending" : "failed" })
		const messages: ReadonlyArray<ChannelMessage> = [
			...stored,
			...model.posts.filter((p) => p.conversation === props.id && p.parent === null && !has.has(p.message.id)).map(pendingOf),
		].filter((m) => !(model.deleted.includes(m.id) && (m.replies?.count ?? 0) === 0)).map(apply)
		const failure = model.posts.find((p) => p.conversation === props.id && p.failed !== null)
		const threadResult = h.queries.thread
		const parent = props.thread === null ? undefined : messages.find((m) => m.id === props.thread) ?? (AsyncResult.isSuccess(threadResult) ? threadResult.value.parent : undefined)
		const replies = AsyncResult.isSuccess(threadResult) ? threadResult.value.replies : []
		const threadMessages: ReadonlyArray<ChannelMessage> = parent === undefined ? [] : [
			parent,
			...replies,
			...model.posts.filter((p) => p.parent === parent.id && !replies.some((r) => r.id === p.message.id)).map(pendingOf),
		].map(apply)
		const forwarding = model.forwarding?.message
		const forwarded = forwarding === undefined ? undefined : [...messages, ...threadMessages].find((m) => m.id === forwarding)
		const notify = model.notify ?? detail?.notify ?? "all"
		const push = model.push === null ? detail?.push ?? null : model.push.level
		const muted = model.muted ?? detail?.muted ?? false
		const membersOf = (conversation?.members ?? []).flatMap((id) => people.filter((p) => p.id === id))
		const dmWith = conversation !== undefined && conversation.kind === "dm" ? membersOf.find((p) => p.id !== props.me.id) : undefined
		const back = conversation !== undefined && isDm(conversation) ? dmsHref() : homeHref()
		const channelEvents = {
			RequestedReaction: ({ message, emoji, on }: { readonly message: string; readonly emoji: string; readonly on: boolean }) => ConversationPageMessage.RequestedReactionChannel({ message, emoji, on }),
			RequestedOpenThread: ({ message }: { readonly message: string }) => ConversationPageMessage.RequestedOpenThreadChannel({ message }),
			RequestedDismiss: () => undefined,
			FinishedEditRequest: () => ConversationPageMessage.FinishedEditRequest(),
			RequestedAction: ({ message, action }: { readonly message: string; readonly action: string }) => ConversationPageMessage.RequestedActionChannel({ message, action }),
			RequestedEdit: ({ message, body }: { readonly message: string; readonly body: string }) => ConversationPageMessage.RequestedEditChannel({ message, body }),
			RequestedSave: ({ message, on }: { readonly message: string; readonly on: boolean }) => ConversationPageMessage.RequestedSaveChannel({ message, on }),
			RequestedPin: ({ message, on }: { readonly message: string; readonly on: boolean }) => ConversationPageMessage.RequestedPinChannel({ message, on }),
			RequestedCopyLink: ({ message }: { readonly message: string }) => ConversationPageMessage.RequestedCopyLinkChannel({ message }),
			RequestedForward: ({ message }: { readonly message: string }) => ConversationPageMessage.RequestedForwardChannel({ message }),
			RequestedDelete: ({ message }: { readonly message: string }) => ConversationPageMessage.RequestedDeleteChannel({ message }),
			RequestedRetry: ({ message }: { readonly message: string }) => ConversationPageMessage.RequestedRetryChannel({ message }),
			RequestedMarkUnread: ({ message }: { readonly message: string }) => ConversationPageMessage.RequestedMarkUnreadChannel({ message }),
		}
		const profile = (actor: Actor) => {
			const person = people.find((p) => p.id === actor.id)
			const dm = conversations.find((c) => c.kind === "dm" && c.members.includes(actor.id) && c.members.includes(props.me.id))
			return ProfileCard(h, {
				person: { id: actor.id, name: actor.name, title: person?.title, agent: actor.kind !== "person" },
				presence: person?.presence,
				status: person?.status,
				timeZone: person?.timeZone,
				now: props.now,
				message: actor.id === props.me.id || dm === undefined ? undefined : conversationHref(dm.id),
				call: actor.kind !== "person" || actor.id === props.me.id ? undefined : (button) => button.on("click", ConversationPageMessage.ClickedCallPerson()),
			})
		}
		const files = sharedFiles(messages)
		const pins = messages.filter((m) => m.pinned === true)
		const readOnly = conversation?.readOnly === true
		const archived = conversation?.archived === true
		// a public channel the reader isn't in: they can read it, and join to post
		const outsider = conversation !== undefined && channelLike && !conversation.members.includes(props.me.id)
		// someone writing in a thread shows there, not under the conversation
		const typing = model.typing.filter((x) => x.parent === null).map((x) => x.actor)
		const threadTyping = model.typing.filter((x) => x.parent !== null && x.parent === props.thread).map((x) => x.actor)
		const mentionables = people.filter((p) => p.id !== props.me.id).map((p) => ({ id: p.id, name: p.name, kind: p.kind }))
		const tools = AsyncResult.getOrElse(h.queries.tools, () => undefined)
		const canvas = tools?.canvas ?? null
		const list = tools?.list ?? null
		// what waits to send from here: stored ones, and ones scheduled before the list caught up
		const queued = AsyncResult.getOrElse(h.queries.scheduled, () => []).filter((x) => x.conversation === props.id)
		const waiting = [...queued, ...model.waiting.filter((w) => !queued.some((x) => x.id === w.id))].toSorted((a, b) => Date.parse(a.at) - Date.parse(b.at))
		const scheduling = model.scheduling
		const scheduleAt = scheduling === null ? null : fromLocalInput(scheduling.when)
		const scheduleProblem = scheduling === null || !scheduling.tried ? null : scheduling.text.trim() === "" ? "Write a message to send." : timeProblem(scheduleAt, props.now)
		const call = props.call
		const flows = AsyncResult.getOrElse(h.queries.flows, () => [])
		// forms runs here wait on the reader to fill out; the open one shows in a dialog
		const forms = AsyncResult.getOrElse(h.queries.forms, () => []).filter((f) => f.conversation === props.id)
		const openForm = model.workflowForm === null ? undefined : forms.find((f) => f.run === model.workflowForm!.run)
		const shortcuts = [
			...(channelLike ? [{ id: "summarize", label: "Summarize this channel", description: "Dispatch reads what’s new" }] : []),
			{ id: "ask", label: "Ask Scout about this", description: "Only you see it" },
			...(conversation?.archived === true ? [] : conversation?.kind === "dm"
				? [{ id: "call", label: "Call", description: dmWith?.name ?? "" }, { id: "video", label: "Video call", description: dmWith?.name ?? "" }]
				: [{ id: "huddle", label: call?.joined === true ? "You’re in the huddle" : call !== null ? "Join the huddle" : "Start a huddle" }]),
			{ id: "remind", label: "Set a reminder", description: "Ask Dispatch" },
			...(channelLike ? [{ id: "canvas", label: "Open the canvas" }, { id: "list", label: "Open the list" }] : []),
			...shortcutsOf(flows).map((w) => ({ id: w.id, label: w.shortcut, description: "Workflow" })),
		]
		const toolBody = model.tab === "canvas"
			? canvas === null
				? h.div.attrs(sx(styles.toolEmpty)).children(EmptyState(h, {
					headingLevel: 2, title: "No canvas yet", hint: "A canvas is a doc that lives with this channel: plans, notes, decisions.",
					actions: [Button(h, { tone: "primary" }).on("click", ConversationPageMessage.ClickedCreateTool({ tool: "canvas" })).children("Create a canvas")],
				}))
				: ChannelCanvas(h, {
					key: `canvas:${props.id}`,
					props: { canvas: model.canvas === null ? canvas : { ...canvas, blocks: model.canvas }, people: people.filter((p) => p.kind === "person").map((p) => ({ id: p.id, name: p.name })), now: props.now, agentId: `team-chat-canvas:${props.id}` },
					onEmit: {
						RequestedChange: ({ blocks }) => ConversationPageMessage.RequestedChangeCanvas({ blocks }),
						RequestedShare: () => ConversationPageMessage.RequestedShareCanvas(),
						RequestedReload: () => ConversationPageMessage.ChangedCanvasByAi(),
					},
				})
			: list === null
			? h.div.attrs(sx(styles.toolEmpty)).children(EmptyState(h, {
				headingLevel: 2, title: "No list yet", hint: "A list tracks work with this channel: tasks, owners, status and dates.",
				actions: [Button(h, { tone: "primary" }).on("click", ConversationPageMessage.ClickedCreateTool({ tool: "list" })).children("Create a list")],
			}))
			: ChannelList(h, {
				key: `list:${props.id}`,
				props: { list: model.list === null ? list : { ...list, items: model.list }, people: people.filter((p) => p.kind === "person").map((p) => ({ id: p.id, name: p.name })), now: props.now, view: model.listView, agentId: `team-chat-list:${props.id}` },
				onEmit: {
					RequestedView: ({ view }) => ConversationPageMessage.RequestedViewList({ view }),
					RequestedAdd: ({ title, status }) => ConversationPageMessage.RequestedAddList({ title, status }),
					RequestedChange: ({ item }) => ConversationPageMessage.RequestedChangeList({ item }),
					RequestedRemove: ({ id }) => ConversationPageMessage.RequestedRemoveList({ id }),
					RequestedReload: () => ConversationPageMessage.ChangedListByAi(),
				},
			})
		return h.div.attrs(sx(styles.page)).children(
			// on a phone an open thread is a screen of its own, without the conversation's header
			h.div.attrs(sx(styles.header, props.thread !== null && styles.headerHiddenNarrow)).children(
			ChannelHeader(h, {
				props: {
					name: conversation?.name ?? props.id,
					kind: conversation?.kind ?? "public",
					id: dmWith?.id ?? props.id,
					...given("topic", conversation?.topic ?? props.presence),
					...(dmWith === undefined ? {} : { presence: dmWith.presence, ...(dmWith.status === undefined ? {} : { status: dmWith.status.emoji }) }),
					...(conversation === undefined ? {} : { members: { total: conversation.memberCount, faces: (conversation.kind === "group" ? membersOf.filter((p) => p.id !== props.me.id) : membersOf).slice(0, 3).map((p) => ({ id: p.id, name: p.name, kind: p.kind })) } }),
					call: call === null ? null : { people: call.people, joined: call.joined },
					callLabel: conversation?.kind === "dm" ? "Call" : "Huddle",
					callable: conversation?.archived !== true,
					callMenu: dmWith !== undefined,
					notify,
					push,
					muted,
					tab: model.tab,
					tabs: channelLike ? ["messages", "canvas", "list", "files", "pins"] : ["messages", "files", "pins"],
					files: files.length,
					pins: pins.length,
					summarize: true,
					ask: "Ask Scout",
					...(detail === undefined || (detail.foreign === null && !detail.translating) ? {} : { translate: { label: "Translate to English", on: detail.translating } }),
					back,
					agentId: "team-chat-header",
				},
				onEmit: only({
					RequestedTab: ({ tab }) => ConversationPageMessage.RequestedTabHeader({ tab }),
					RequestedCall: ({ video }) => ConversationPageMessage.RequestedCallHeader({ video: video === true }),
					RequestedNotify: ({ level }) => ConversationPageMessage.RequestedNotifyHeader({ level }),
					RequestedPush: ({ level }) => ConversationPageMessage.RequestedPushHeader({ level }),
					RequestedMute: ({ muted }) => ConversationPageMessage.RequestedMuteHeader({ muted }),
					RequestedCopyLink: () => ConversationPageMessage.RequestedShareCanvas(),
					RequestedSummary: () => ConversationPageMessage.RequestedSummaryHeader(),
					RequestedAsk: () => ConversationPageMessage.RequestedAskHeader(),
					RequestedTranslate: ({ on }) => ConversationPageMessage.RequestedTranslateHeader({ on }),
					RequestedMembers: () => ConversationPageMessage.RequestedMembersHeader(),
				}),
			})),
			detail === undefined
				? QueryView(h, result, {
					label: `Loading ${label}`,
					fill: true,
					loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: `Loading ${label}`, shape: "rows", count: 6 })),
					copy: { Unreachable: "Couldn’t load this conversation." },
					retry,
					ready: () => null,
				})
				: model.tab === "canvas" || model.tab === "list"
				? h.div.attrs({ role: "tabpanel", "aria-label": model.tab === "canvas" ? "Canvas" : "List", ...sx(styles.tool) }).children(
					h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.note) }).children(model.note !== null ? model.note : null),
					QueryView(h, h.queries.tools, {
						label: "Loading",
						fill: true,
						loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading", shape: "rows", count: 4 })),
						copy: { Unreachable: model.tab === "canvas" ? "Couldn’t load the canvas." : "Couldn’t load the list." },
						retry,
						ready: () => toolBody,
					}),
				)
				: model.tab === "files"
				? h.div.attrs({ role: "tabpanel", "aria-label": "Files", ...sx(styles.panel) }).children(ChannelFiles(h, { key: `files:${props.id}`, props: { messages } }))
				: h.div.attrs(sx(styles.row)).children(
					h.div.attrs(sx(styles.timeline, props.thread !== null && styles.hiddenNarrow)).children(
						Channel(h, {
							// a new link opens a fresh timeline at its message
							key: `${props.id}:${model.tab}:${props.focus ?? ""}`,
							props: {
								label,
								agentId: `team-chat-channel:${props.id}`,
								messages: model.tab === "pins" ? pins : messages,
								me: props.me.id,
								now: props.now,
								typing,
								can: outsider || archived ? ["save", "link", "forward"] : readOnly ? ["react", "reply", "edit", "delete", "save", "link", "forward"] : ["react", "reply", "edit", "delete", "save", "pin", "link", "forward"],
								...(props.focus === undefined || props.thread !== null || model.tab !== "messages" ? {} : { focus: props.focus }),
								...(unreadFrom === null || model.tab === "pins" ? {} : { lastRead: unreadFrom }),
								...(model.tab === "pins" || detail.readers.length === 0 ? {} : { readers: detail.readers }),
								...(model.editRequest === null ? {} : { editRequest: model.editRequest }),
								...(channelLike && conversation !== undefined ? { start: `This is the very beginning of #${conversation.name}. ${conversation.topic ?? ""}`.trim() } : { start: `This is the beginning of your conversation with ${label}.` }),
							},
							onEmit: channelEvents,
							older: { more: model.tab === "messages" && detail.more && !olderFailed, request: ConversationPageMessage.RequestedOlderChannel() },
							newer: { more: model.tab === "messages" && detail.later === true, request: ConversationPageMessage.RequestedNewerChannel(), latest: ConversationPageMessage.RequestedLatestChannel() },
							profile,
							empty: model.tab === "pins" ? "Nothing pinned yet." : "No messages yet. Say hello.",
						}),
						olderFailed && h.div.attrs({ role: "alert", ...sx(styles.olderFailed) }).children(
							"Couldn’t load earlier messages.",
							Button(h, { size: "sm", emphasis: "outline" }).on("click", retry).children("Try again"),
						),
						archived
							? h.div.attrs({ role: "region", "aria-label": "Archived", ...sx(styles.joinBar) }).children(
								h.p.attrs(sx(styles.joinText)).children("This channel is archived. Its history stays, and nobody can post in it."),
								h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.note) }).children(model.note),
								conversation.members.includes(props.me.id) && Button(h, { emphasis: "outline" }).disabled(model.unarchiving).on("click", ConversationPageMessage.ClickedArchiveChannel({ archived: false })).children(model.unarchiving ? "Unarchiving…" : "Unarchive"),
								model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
							)
							: outsider
							? h.div.attrs({ role: "region", "aria-label": "Join", ...sx(styles.joinBar) }).children(
								h.p.attrs(sx(styles.joinText)).children(`You’re viewing #${conversation.name}. Join to post and get its notifications.`),
								Button(h, { tone: "primary" }).disabled(model.joining).on("click", ConversationPageMessage.ClickedJoinChannel()).children(model.joining ? "Joining…" : `Join #${conversation.name}`),
								model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
							)
							: readOnly
							? h.p.attrs(sx(styles.readOnly)).children("Only admins can post in #announcements. Reply in a thread instead.")
							: h.div.attrs(sx(styles.composer)).children(
								call !== null && !call.joined && h.div.attrs({ role: "region", "aria-label": "Huddle", ...sx(styles.live) }).children(
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.liveIcon) }).children(HeadphonesIcon(h)),
									h.span.attrs(sx(styles.liveText)).children(
										h.span.attrs(sx(styles.liveTitle)).children("A huddle is happening", h.span.attrs(sx(styles.liveTag)).children("LIVE")),
										h.span.attrs(sx(styles.liveWho)).children(peopleIn(call.names)),
									),
									Button(h, { size: "sm", tone: "success" }).on("click", ConversationPageMessage.ClickedJoinHuddle()).children("Join"),
								),
								forms.length > 0 && openForm === undefined && h.p.attrs(sx(styles.waiting)).children(
									FormIcon(h),
									forms.length === 1 ? `${forms[0]!.name} is waiting on you: ${forms[0]!.title}` : `${forms.length} workflow forms are waiting on you`,
									Button(h, { size: "sm", emphasis: "outline" }).on("click", ConversationPageMessage.ClickedFillWorkflowForm({ run: forms[0]!.run })).children("Fill out"),
								),
								waiting.length > 0 && h.p.attrs(sx(styles.waiting)).children(
									ClockIcon(h),
									waiting.length === 1 ? `1 message scheduled for ${whenPhrase(waiting[0]!.at, props.now, localeOf(h, undefined) ?? "en-US")}` : `${waiting.length} messages scheduled`,
									h.a.attrs({ href: scheduledHref(), ...sx(styles.waitingLink) }).children("See all"),
								),
								h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.note) }).children(model.note !== null ? model.note : null),
								failure !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(failure.failed),
								model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
								Composer(h, {
									key: `composer:${props.id}:${model.draft?.version ?? 0}`,
									props: {
										label: `Message ${label}`,
										agentId: `team-chat-composer:${props.id}`,
										placeholder: `Message ${label}`,
										mentionables,
										channels: conversations.filter((c) => c.kind === "public" || c.kind === "private").map((c) => ({ id: c.id, name: c.name })),
										emoji: true,
										commands: chatCommands,
										editLast: true,
										// opening a conversation puts the caret where the reader writes; a thread's reply has it when one is open
										autoFocus: props.thread === null,
										attachments: true,
										uploads: composerUploads,
										formatting: true,
										schedule: sendLaterChoices(props.now, localeOf(h, undefined) ?? "en-US"),
										shortcuts,
										initialDraft: model.draft?.text ?? detail.draft,
										...(model.refocus === 0 ? {} : { focusRequest: String(model.refocus) }),
									},
									onEmit: only({
										RequestedSend: ({ text, files }) => ConversationPageMessage.SentComposer({ text, files: files ?? [] }),
										RequestedAttach: ({ files, added }) => ConversationPageMessage.AttachedComposer({ files: files ?? [], added: added ?? [] }),
										RequestedRetryUpload: ({ id }) => ConversationPageMessage.RequestedRetryUploadComposer({ id }),
										RequestedEditLast: () => ConversationPageMessage.RequestedEditLastComposer(),
										RequestedDraft: ({ text }) => ConversationPageMessage.DraftedComposer({ text }),
										RequestedSchedule: ({ preset, text }) => ConversationPageMessage.RequestedScheduleComposer({ preset, text }),
										RequestedPickShortcut: ({ id }) => ConversationPageMessage.PickedShortcutComposer({ id }),
									}),
								}),
							),
					),
					ThreadPane(h, {
						props: { open: props.thread !== null, title: "Thread", subtitle: label, compactAs: "screen", breakpoint: 640 },
						onEmit: { RequestedClose: () => ConversationPageMessage.RequestedCloseThreadPane() },
						slots: {
							content: parent === undefined || AsyncResult.isFailure(threadResult)
								? props.thread === null ? null : QueryView(h, threadResult, {
									label: "Loading the thread",
									fill: true,
									loading: () => SkeletonList(h, { label: "Loading the thread", shape: "rows", count: 3 }),
									copy: { ConversationNotFound: "This thread doesn’t exist.", Unreachable: "Couldn’t load this thread." },
									retry,
									ready: () => null,
								})
								: h.div.attrs(sx(styles.threadBody)).children(
									h.div.attrs(sx(styles.threadTools)).children(
										AsyncResult.isSuccess(threadResult) && h.button.attrs({
											type: "button",
											title: threadResult.value.following ? "New replies show in Activity. Unfollow to stop." : "Hear about new replies in Activity.",
											...sx(styles.summarize),
										}).on("click", ConversationPageMessage.ClickedFollowThread({ on: !threadResult.value.following })).children(threadResult.value.following ? "Following" : "Follow thread"),
										(parent.replies?.count ?? replies.length) > 1 &&
											h.button.attrs({ type: "button", ...sx(styles.summarize) }).on("click", ConversationPageMessage.ClickedSummarizeThread()).children(SparkIcon(h), "Summarize thread"),
									),
									Channel(h, {
										key: `thread:${parent.id}`,
										props: { label: "Thread", agentId: `team-chat-thread:${parent.id}`, messages: threadMessages, me: props.me.id, now: props.now, thread: true, typing: threadTyping, can: ["react", "edit", "delete", "save", "link", "forward"], ...(props.focus === undefined ? {} : { focus: props.focus }) },
										onEmit: channelEvents,
										profile,
									}),
								),
							composer: props.thread !== null && Composer(h, {
								key: `reply:${props.thread}`,
								props: {
									label: "Reply in thread",
									agentId: `team-chat-reply:${props.thread}`,
									placeholder: "Reply…",
									mentionables,
									emoji: true,
									hints: false,
									formatting: true,
									...(channelLike && !readOnly ? { broadcast: `Also send to ${label}` } : {}),
									// a reply left unsent when the thread closed comes back with it
									...(AsyncResult.isSuccess(h.queries.reply) ? { initialDraft: h.queries.reply.value } : {}),
								},
								onEmit: only({
									RequestedSend: ({ text, broadcast }) => ConversationPageMessage.SentReplyComposer({ text, broadcast: broadcast === true }),
									RequestedDraft: ({ text }) => ConversationPageMessage.DraftedReply({ text }),
								}),
							}),
						},
					}),
				),
			conversation !== undefined && channelLike && ChannelDetailsDialog(h, {
				open: model.details !== null,
				conversation,
				people,
				me: props.me.id,
				inCall: props.call?.ids ?? [],
				adding: model.details?.adding ?? [],
				busy: model.details?.busy ?? false,
				error: model.details?.error ?? null,
				onAddingChange: (people) => ConversationPageMessage.PickedNewMembers({ people }),
				onAdd: ConversationPageMessage.ClickedAddMembers(),
				onLeave: ConversationPageMessage.ClickedLeaveChannel(),
				editing: model.details?.editing ?? null,
				editProblem: model.details?.editing == null || !model.details.editing.tried ? null : channelEditProblem(model.details.editing, conversation, props.conversations),
				onEdit: ConversationPageMessage.ClickedEditChannel(),
				onEditChange: (edit) => ConversationPageMessage.ChangedChannelEdit({ edit }),
				onSave: ConversationPageMessage.ClickedSaveChannel(),
				onCancelEdit: ConversationPageMessage.ClickedCancelEditChannel(),
				onArchive: ConversationPageMessage.ClickedArchiveChannel({ archived: true }),
				onDelete: ConversationPageMessage.ClickedDeleteChannel(),
				onClose: ConversationPageMessage.ClosedDetails(),
			}),
			conversation !== undefined && channelLike && conversation.id !== "general" && ConfirmDialog(h, {
				key: "delete-channel",
				open: model.details?.confirmDelete === true,
				title: `Delete #${conversation.name}?`,
				description: "Every message and file in it goes, for everyone. This can’t be undone. To keep its history, archive it instead.",
				confirmLabel: "Delete channel",
				onCancel: ConversationPageMessage.ClosedDeleteChannel(),
				onConfirm: ConversationPageMessage.ClickedConfirmDeleteChannel(),
			}),
			ForwardDialog(h, {
				open: model.forwarding !== null,
				conversations: props.conversations,
				me: props.me.id,
				message: forwarded === undefined ? null : { author: forwarded.actor.name, where: label, body: forwarded.body },
				to: model.forwarding?.to ?? "",
				note: model.forwarding?.note ?? "",
				error: model.forwarding?.error ?? null,
				busy: model.forwarding?.busy ?? false,
				onTo: (value) => ConversationPageMessage.UpdatedForwardTo({ value }),
				onNote: (value) => ConversationPageMessage.UpdatedForwardNote({ value }),
				onConfirm: ConversationPageMessage.ClickedConfirmForward(),
				onClose: ConversationPageMessage.ClosedForwardDialog(),
			}),
			ScheduleDialog(h, {
				key: "schedule-custom",
				open: scheduling !== null,
				title: "Schedule message",
				description: `It goes to ${label} at the time you pick.`,
				body: scheduling?.text ?? "",
				when: scheduling?.when ?? "",
				min: toLocalInput(props.now),
				error: scheduleProblem,
				confirm: "Schedule",
				onBody: (value) => ConversationPageMessage.UpdatedScheduleBody({ value }),
				onWhen: (value) => ConversationPageMessage.UpdatedScheduleWhen({ value }),
				onConfirm: ConversationPageMessage.ClickedConfirmSchedule(),
				onClose: ConversationPageMessage.ClosedScheduleDialog(),
			}),
			Dialog(h, {
				key: "workflow-form",
				open: openForm !== undefined,
				title: openForm?.title ?? "",
				size: "sm",
				onOpenChange: () => ConversationPageMessage.ClosedWorkflowForm(),
				children: [
					DialogBody(h, [openForm !== undefined && WorkflowForm(h, {
						key: `workflow-form:${openForm.run}`,
						props: { title: openForm.title, workflow: openForm.name, fields: openForm.fields, busy: model.workflowForm?.busy === true, problem: model.workflowForm?.problem ?? null },
						onEmit: {
							RequestedSubmit: ({ answers }) => ConversationPageMessage.SubmittedWorkflowForm({ answers }),
							RequestedSkip: () => ConversationPageMessage.SkippedWorkflowForm(),
							RequestedLater: () => ConversationPageMessage.ClosedWorkflowForm(),
						},
					})]),
				],
			}),
			Dialog(h, {
				key: "delete",
				open: model.confirmDelete !== null,
				title: "Delete this message?",
				description: "It’s removed for everyone. This can’t be undone.",
				alert: true,
				size: "sm",
				onOpenChange: () => ConversationPageMessage.ClosedDeleteDialog(),
				children: [
					DialogBody(h, []),
				],
				footer: [
					Button(h, { emphasis: "outline" }).on("click", ConversationPageMessage.ClosedDeleteDialog()).children("Cancel"),
					Button(h, { tone: "danger" }).on("click", ConversationPageMessage.ClickedConfirmDelete()).children("Delete"),
				],
			}),
		)
	},
})

/** "Mira Patel and Dana Ruiz are in it", "Mira Patel and 3 others are in it". */
const peopleIn = (names: ReadonlyArray<string>) =>
	names.length === 0 ? "Nobody’s in it yet."
		: names.length === 1 ? `${names[0]} is in it.`
		: names.length === 2 ? `${names[0]} and ${names[1]} are in it.`
		: `${names[0]} and ${names.length - 1} others are in it.`

const Svg = <M>(h: Html.H<M>, d: string, size = 16) =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w180) })
		.children(h.path.attrs({ d }))
const HeadphonesIcon = <M>(h: Html.H<M>) => Svg(h, "M4 13v-1a8 8 0 0 1 16 0v1M4 13v3a2 2 0 0 0 2 2h1v-6H6a2 2 0 0 0-2 2Zm16 0v3a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2Z", 18)
const FormIcon = <M>(h: Html.H<M>) => Svg(h, "M8 4h8v3H8zM6 6H5v15h14V6h-1M9 12h6M9 16h4", 14)
const ClockIcon = <M>(h: Html.H<M>) => Svg(h, "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z", 14)
const SparkIcon = <M>(h: Html.H<M>) => Svg(h, "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6", 14)

/** A stand-in file server: a megabyte a second, and a file over 5 MB drops halfway on its first try. */
const chatTransport = simulatedTransport({
	bytesPerSecond: 1_000_000,
	fail: (file, attempt) => (file.size > 5_000_000 && attempt === 1 ? { at: 0.5, reason: "Connection dropped." } : undefined),
})

export const ConversationPage = ConversationPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(
		GetConversation.layer, GetThread.layer, FollowThread.layer, GetTools.layer, GetScheduled.layer, PostMessage.layer, EditMessage.layer, DeleteMessage.layer, ReactToMessage.layer, SaveMessage.layer, PinMessage.layer, ForwardMessage.layer, JoinConversation.layer, ChangeChannelMembers.layer, RunSlash.layer, ChangeChannel.layer,
		MarkRead.layer, MarkUnread.layer, MarkThreadRead.layer, GetDraft.layer, SetNotify.layer, SetPush.layer, SetMuted.layer, JoinCall.layer, CallPerson.layer, ActOnCard.layer, TranslateConversation.layer,
		ScheduleMessage.layer, AskAgent.layer, SaveCanvas.layer, CreateTool.layer, EditList.layer, RunWorkflow.layer, GetWorkflows.layer, GetWorkflowForms.layer, AnswerWorkflowForm.layer, CancelWorkflowRun.layer,
	).pipe(Layer.provide(ChatLive), Layer.merge(uploadsLayer(chatTransport))),
))
