import { Query } from "effect/ui"
import { Schema } from "effect"
import { Actor } from "../../../domain/Actor.ts"
import { ActivityItem } from "../../../ActivityInbox.core.ts"
import { CallParticipant, ChannelMessage, NotifyLevel, ConversationKind, Presence, SidebarSection, UserStatus } from "../../../Channel.core.ts"
import { ConversationMessage, type Citation as KitCitation } from "../../../Conversation.core.ts"
import { ProposedChange } from "../../../domain/Proposal.ts"
import type { ChatWorkflow } from "../../../domain/ChatWorkflow.ts"
import { RingDirection, RingStatus } from "../../../CallRing.core.ts"
import type { ComposerCommand } from "../../../Composer.core.ts"
import { SearchResult } from "../../../Search.core.ts"
import { CanvasDoc, ChannelListDoc } from "./ChannelTools.ts"
import { NotificationPrefs } from "./Notifications.ts"

// The team chat's nouns: a workspace's people and conversations (channels, DMs, group DMs and apps),
// their messages and threads, what each person has read, the reader's status and notification
// settings, calls, and the activity aimed at the reader.

/** Someone in the workspace: a person, or an app that posts (a CI bot, the standup bot). */
export const Person = /* @__PURE__ */ Schema.Struct({
	...Actor.fields,
	title: Schema.optional(Schema.String),
	/** IANA time zone: their local time on their card */
	timeZone: Schema.optional(Schema.String),
	presence: Presence,
	status: Schema.optional(UserStatus),
})
export type Person = typeof Person.Type

export const Conversation = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** a channel's name without "#", or the people's names */
	name: Schema.String,
	kind: ConversationKind,
	topic: Schema.optional(Schema.String),
	/** what the channel is for, longer-lived than its topic */
	purpose: Schema.optional(Schema.String),
	/** only admins post: #announcements */
	readOnly: Schema.optional(Schema.Boolean),
	/** kept for its history: out of the sidebar, and nobody posts until someone unarchives it */
	archived: Schema.optional(Schema.Boolean),
	/** everyone in it, by person id; the workspace's whole count for #general */
	members: Schema.Array(Schema.String),
	memberCount: Schema.Number,
})
export type Conversation = typeof Conversation.Type

/**
 * What other people do while the reader looks. A backend pushes these (a socket, server-sent events)
 * and leaves out the reader's own writes, which their commands refetch already.
 */
export const ChatEvent = /* @__PURE__ */ Schema.Union([
	/** a new message, in the conversation or in a thread (`parent`) */
	Schema.TaggedStruct("Posted", { conversation: Schema.String, message: Schema.String, parent: Schema.NullOr(Schema.String), actor: Actor }),
	/** someone started or stopped typing, in the conversation or in a thread (`parent`) */
	Schema.TaggedStruct("Typing", { conversation: Schema.String, actor: Actor, on: Schema.Boolean, parent: Schema.optional(Schema.NullOr(Schema.String)) }),
	/** someone changed a message's text, or deleted it */
	Schema.TaggedStruct("Edited", { conversation: Schema.String, message: Schema.String, actor: Actor }),
	Schema.TaggedStruct("Deleted", { conversation: Schema.String, message: Schema.String, actor: Actor }),
	/** a message's link previews arrived, or its author took them away */
	Schema.TaggedStruct("Unfurled", { conversation: Schema.String, message: Schema.String }),
	/** someone added a reaction to a message, or took theirs back */
	Schema.TaggedStruct("Reacted", { conversation: Schema.String, message: Schema.String, actor: Actor, emoji: Schema.String, on: Schema.Boolean }),
	/** someone came online, went away or turned on do not disturb */
	Schema.TaggedStruct("PresenceChanged", { person: Schema.String, presence: Presence }),
	/** a call rang, was picked up, or ended without connecting */
	Schema.TaggedStruct("CallChanged", {}),
])
export type ChatEvent = typeof ChatEvent.Type

/** Someone typing, or stopping, in `conversation`. */
export const typingIn = (conversation: string) => (event: ChatEvent): event is Extract<ChatEvent, { readonly _tag: "Typing" }> =>
	event._tag === "Typing" && event.conversation === conversation

/** Whether an event changes what the queries hold, so the app refetches; typing only shows. */
export const changesData = (event: ChatEvent) => event._tag !== "Typing"

/** A channel's name as typed, made into one: lowercase, words joined by hyphens: "Launch Q4" → "launch-q4". */
export const channelNameOf = (text: string) =>
	text.trim().replace(/^#/u, "").toLowerCase().replace(/[\s_]+/gu, "-").replace(/[^\p{L}\p{N}-]/gu, "").replace(/-{2,}/gu, "-").replace(/^-|-$/gu, "")

/** One change to a channel from its details: its name, topic and purpose together; archiving; deleting. */
export const ChannelChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Edit", { name: Schema.String, topic: Schema.String, purpose: Schema.String }),
	Schema.TaggedStruct("Archive", { archived: Schema.Boolean }),
	Schema.TaggedStruct("Delete", {}),
])
export type ChannelChange = typeof ChannelChange.Type

/** Whether the reader may change a channel's settings: a channel they're in. #general keeps its name and is never archived or deleted. */
export const canManageChannel = (c: Pick<Conversation, "id" | "kind" | "members">, me: string) =>
	(c.kind === "public" || c.kind === "private") && c.members.includes(me)

/** A channel's name, topic and purpose as the reader edits them; `tried` once they asked to save. */
export const ChannelEdit = /* @__PURE__ */ Schema.Struct({ name: Schema.String, topic: Schema.String, purpose: Schema.String, tried: Schema.Boolean })
export type ChannelEdit = typeof ChannelEdit.Type

export const channelEditOf = (c: Pick<Conversation, "name" | "topic" | "purpose">): ChannelEdit => ({ name: c.name, topic: c.topic ?? "", purpose: c.purpose ?? "", tried: false })

/** Why the edited name won't do, or null. */
export const channelEditProblem = (edit: ChannelEdit, c: Pick<Conversation, "id" | "name">, conversations: ReadonlyArray<Pick<Conversation, "name" | "kind">>) => {
	const name = channelNameOf(edit.name)
	if (name === c.name) return null
	return c.id === "general" ? "#general keeps its name." : channelNameProblem(name, conversations)
}

/** What the reader reads once a change went through. */
export const channelChangeNote = (change: ChannelChange, name: string) =>
	change._tag === "Edit" ? "Saved."
		: change._tag === "Delete" ? `Deleted #${name}.`
		: change.archived ? `Archived #${name}. Channels lists it under Archived.` : `Unarchived #${name}.`

/** Why a channel can't take this name, or null: it's empty, too long, or taken. */
export const channelNameProblem = (name: string, conversations: ReadonlyArray<Pick<Conversation, "name" | "kind">>) => {
	if (name === "") return "Give the channel a name."
	if (name.length > 80) return "Keep the name to 80 characters."
	if (conversations.some((c) => (c.kind === "public" || c.kind === "private") && c.name === name)) return `#${name} already exists.`
	return null
}

/** "#design" for a channel, the people's names otherwise */
export const conversationLabel = (c: Pick<Conversation, "kind" | "name">) => (c.kind === "public" || c.kind === "private" ? `#${c.name}` : c.name)

/** The DM or group DM already held with exactly these people (and the reader), if any. */
export const existingDm = (conversations: ReadonlyArray<Conversation>, me: string, people: ReadonlyArray<string>) => {
	if (people.length === 0) return undefined
	const wanted = new Set([me, ...people])
	return conversations.find((c) => (c.kind === "dm" || c.kind === "group") && c.members.length === wanted.size && c.members.every((m) => wanted.has(m)))
}

/** whether the reader is in a conversation: a public channel lists the ones they aren't in too */
export const isMember = (c: Pick<Conversation, "members">, me: string) => c.members.includes(me)

/** where a message can be forwarded: everywhere the reader may post, channels first */
export const forwardTargets = (conversations: ReadonlyArray<Conversation>, me: string) => {
	const open = conversations.filter((c) => c.readOnly !== true && c.archived !== true && c.kind !== "app" && isMember(c, me))
	return {
		channels: open.filter((c) => c.kind === "public" || c.kind === "private"),
		people: open.filter((c) => c.kind === "dm" || c.kind === "group"),
	}
}

/** A call going on in a conversation. */
export const CallState = /* @__PURE__ */ Schema.Struct({
	conversation: Schema.String,
	startedAt: Schema.String,
	participants: Schema.Array(CallParticipant),
	/** people asked in who haven't joined yet, by id */
	invited: Schema.optional(Schema.Array(Schema.String)),
	/** the message whose thread is the call's own chat */
	chat: Schema.optional(Schema.String),
	/** how many messages that chat holds */
	said: Schema.optional(Schema.Number),
})
export type CallState = typeof CallState.Type

/** A call to or from one person before it connects, or how it ended when it didn't. */
export const Ring = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	direction: RingDirection,
	/** the DM it belongs to */
	conversation: Schema.String,
	person: Schema.String,
	video: Schema.Boolean,
	status: RingStatus,
	/** why it failed: a camera that's off */
	reason: Schema.optional(Schema.String),
	at: Schema.String,
})

/** What a call can ask the device for; either can be off for this app. */
export const Device = /* @__PURE__ */ Schema.Literals(["camera", "screen"])
export type Device = typeof Device.Type
export type Ring = typeof Ring.Type

/** What the sidebar, the rail and the switcher show. */
export const Workspace = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	sections: Schema.Array(SidebarSection),
	unreadsOnly: Schema.Boolean,
	conversations: Schema.Array(Conversation),
	people: Schema.Array(Person),
	/** unread DMs and unread activity: the rail's numbers */
	dms: Schema.Number,
	activity: Schema.Number,
	call: Schema.NullOr(CallState),
	/** a call ringing to or from one person, or one that didn't connect, until it's put away */
	ring: Schema.NullOr(Ring),
	/** the sidebar's top links: unread conversations, saved messages and messages waiting to send */
	unreads: Schema.Number,
	/** followed threads with replies the reader hasn't read */
	threads: Schema.Number,
	saved: Schema.Number,
	scheduled: Schema.Number,
})
export type Workspace = typeof Workspace.Type

/** A conversation as its page shows it: the newest `limit` messages and what the reader last read. */
export const ConversationDetail = /* @__PURE__ */ Schema.Struct({
	conversation: Conversation,
	messages: Schema.Array(ChannelMessage),
	/** older messages than these exist */
	more: Schema.Boolean,
	/** newer messages than these exist: a window around a linked message, short of the newest */
	later: Schema.optional(Schema.Boolean),
	/** the last message the reader read, or null for all of them */
	lastRead: Schema.NullOr(Schema.String),
	/** how far the others have read, among these messages: "Seen by" sits under each one's last */
	readers: Schema.Array(Schema.Struct({ actor: Actor, lastRead: Schema.String })),
	notify: NotifyLevel,
	/** what pushes to the reader's devices, when it differs from `notify` and the device's own choice */
	push: Schema.optional(NotifyLevel),
	muted: Schema.Boolean,
	draft: Schema.String,
	/** the next number for a message's id */
	next: Schema.Number,
	/** the reader reads it in English */
	translating: Schema.Boolean,
	/** the language some of its messages are in, when it isn't English: "Portuguese" */
	foreign: Schema.NullOr(Schema.String),
})
export type ConversationDetail = typeof ConversationDetail.Type

export const ThreadDetail = /* @__PURE__ */ Schema.Struct({
	parent: ChannelMessage,
	replies: Schema.Array(ChannelMessage),
	/** new replies show in the reader's activity */
	following: Schema.Boolean,
})
export type ThreadDetail = typeof ThreadDetail.Type

/** The reader: their status, whether they're away, and until when notifications are paused. */
export const Me = /* @__PURE__ */ Schema.Struct({
	person: Person,
	away: Schema.Boolean,
	pausedUntil: Schema.NullOr(Schema.String),
	prefs: NotificationPrefs,
})
export type Me = typeof Me.Type

export const Activity = /* @__PURE__ */ Schema.Struct({ items: Schema.Array(ActivityItem) })
export type Activity = typeof Activity.Type

/** A message the reader wrote to send later. */
export const ScheduledMessage = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	conversation: Schema.String,
	/** a thread reply waits under its parent */
	parent: Schema.NullOr(Schema.String),
	body: Schema.String,
	/** ISO time it goes out */
	at: Schema.String,
})
export type ScheduledMessage = typeof ScheduledMessage.Type

/** A message the reader saved for later, and when they asked to be reminded. */
export const SavedItem = /* @__PURE__ */ Schema.Struct({
	message: ChannelMessage,
	conversation: Schema.String,
	/** "#design-crit", or the person's name */
	where: Schema.String,
	/** the thread it's in, if it's a reply */
	parent: Schema.NullOr(Schema.String),
	remindAt: Schema.NullOr(Schema.String),
	done: Schema.Boolean,
})
export type SavedItem = typeof SavedItem.Type

/** A thread the reader follows, for the Threads view: what started it, its newest reply, and how many they haven't read. */
export const ThreadSummary = /* @__PURE__ */ Schema.Struct({
	conversation: Conversation,
	parent: ChannelMessage,
	replies: Schema.Number,
	/** replies by others after the reader's mark */
	unread: Schema.Number,
	last: ChannelMessage,
	/** who has replied, newest first */
	people: Schema.Array(Actor),
})
export type ThreadSummary = typeof ThreadSummary.Type

/** One conversation's unread messages, for the Unreads view. */
export const UnreadGroup = /* @__PURE__ */ Schema.Struct({ conversation: Conversation, messages: Schema.Array(ChannelMessage) })
export type UnreadGroup = typeof UnreadGroup.Type

/** A message an answer or a recap leans on: who said it, where, and a link to it. */
export const Citation = /* @__PURE__ */ Schema.Struct({
	message: Schema.String,
	author: Schema.String,
	where: Schema.String,
	at: Schema.String,
	href: Schema.String,
	snippet: Schema.String,
})
export type Citation = typeof Citation.Type

/** A cited message as the kit's citation: numbered from 1, titled by its author. */
export const kitCitation = (c: Citation, index: number): KitCitation => ({
	id: c.message,
	label: String(index + 1),
	title: c.author,
	href: c.href,
	kind: "message",
	source: c.where,
	snippet: c.snippet,
})

/** An agent's summary of a conversation, a thread, or everything unread: each point cites its messages by index. */
export const Recap = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	/** how much it read: "14 messages" */
	scope: Schema.String,
	points: Schema.Array(Schema.Struct({ heading: Schema.String, text: Schema.String, cites: Schema.Array(Schema.Number) })),
	citations: Schema.Array(Citation),
})
export type Recap = typeof Recap.Type

/** An answer at the top of search, from the messages it found; `[n]` in the text cites `citations[n - 1]`. */
export const SearchAnswer = /* @__PURE__ */ Schema.Struct({ text: Schema.String, citations: Schema.Array(Citation) })
export type SearchAnswer = typeof SearchAnswer.Type

/** A channel's canvas and list, when it has them. */
export const Tools = /* @__PURE__ */ Schema.Struct({ canvas: Schema.NullOr(CanvasDoc), list: Schema.NullOr(ChannelListDoc) })
export type Tools = typeof Tools.Type

export const SearchResults = /* @__PURE__ */ Schema.Struct({ results: Schema.Array(SearchResult), total: Schema.Number, answer: Schema.NullOr(SearchAnswer) })
export type SearchResults = typeof SearchResults.Type

/** A post: to a conversation, or to a thread (`parent`), under the id the page chose. */
export const Post = /* @__PURE__ */ Schema.Struct({
	conversation: Schema.String,
	id: Schema.String,
	body: Schema.String,
	at: Schema.String,
	parent: Schema.optional(Schema.String),
	/** a thread reply sent to the channel too */
	broadcast: Schema.optional(Schema.Boolean),
	files: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, size: Schema.Number, type: Schema.String }))),
	/** a message to forward, by id: quoted under the body, which is the note */
	forward: Schema.optional(Schema.String),
})
export type Post = typeof Post.Type

export class ConversationNotFound extends Schema.TaggedError<ConversationNotFound>()("ConversationNotFound", { id: Schema.String }) {}

/** The backend refused: `reason` is the sentence to show. */
export class ChatRefused extends Schema.TaggedError<ChatRefused>()("ChatRefused", { reason: Schema.String }) {}

export const WorkspaceTag = Query.Tag("team-chat/workspace")
export const MessagesTag = Query.Tag("team-chat/messages")
export const MeTag = Query.Tag("team-chat/me")
export const ActivityTag = Query.Tag("team-chat/activity")
export const ScheduledTag = Query.Tag("team-chat/scheduled")
export const SavedTag = Query.Tag("team-chat/saved")
export const ToolsTag = Query.Tag("team-chat/tools")
export const AskTag = Query.Tag("team-chat/ask")
export const WorkflowsTag = Query.Tag("team-chat/workflows")

/**
 * Asking the assistant beside a conversation, which only the reader sees: their questions and its
 * answers, and what it offers to do for them (post, remind, add to the list). Nothing it offers
 * happens until the reader confirms it; a confirmed one can be undone.
 */
export const AskThread = /* @__PURE__ */ Schema.Struct({ messages: Schema.Array(ConversationMessage), changes: Schema.Array(ProposedChange) })
export type AskThread = typeof AskThread.Type

/**
 * The workspace's workflows to start with: two shortcuts, a welcome for new members of #design-crit,
 * a bug filed from a 🐛 reaction, a daily stand-up nudge, a paused digest and a draft. The sample
 * runs each when its trigger happens; the stand-up's first run comes a few seconds after it starts.
 */
export const workflows: ReadonlyArray<ChatWorkflow> = [
	{
		id: "weekly-update", name: "Weekly updates", ownerName: "Maya Chen", trigger: "shortcut", conversation: "", shortcut: "Ask for weekly updates",
		steps: [{ _tag: "Message", to: "trigger", text: "Time for the weekly check-in! Reply in the thread with what you finished and what's next. 🧵" }],
		stage: "published", runs: 14, lastRunAt: "2026-11-27T16:00:00Z",
	},
	{
		id: "incident", name: "Incident intake", ownerName: "Ben Okafor", trigger: "shortcut", conversation: "", shortcut: "Report an incident",
		steps: [
			{ _tag: "Form", title: "Incident details", fields: [
				{ name: "what", label: "What's broken", kind: "text", options: [], required: true },
				{ name: "severity", label: "Severity", kind: "choice", options: ["SEV1: customers can't work", "SEV2: degraded", "SEV3: minor"], required: true },
				{ name: "impact", label: "Who's affected", kind: "long", options: [], required: false },
			] },
			{ _tag: "App", app: "Issue tracker", action: "Create an issue", input: { title: "{{what}}", priority: "{{severity}}" }, as: "issue" },
			{ _tag: "Message", to: "trigger", text: "**New incident: {{what}}** ({{severity}}) {{impact}}\n\nTracked as {{issue}}. Updates go in the thread." },
		],
		stage: "published", runs: 3, lastRunAt: "2026-11-24T09:12:00Z",
	},
	{
		id: "welcome", name: "Welcome to design-crit", ownerName: "Maya Chen", trigger: "joined", conversation: "design-crit", shortcut: "",
		steps: [{ _tag: "Message", to: "trigger", text: "Welcome, {{trigger.person}}! Post work in progress here, say what kind of feedback you want, and pin the final. 👋" }],
		stage: "published", runs: 41, lastRunAt: "2026-11-26T10:30:00Z",
	},
	{
		id: "bug-reaction", name: "File a bug from a 🐛", ownerName: "Ben Okafor", trigger: "reaction", conversation: "", shortcut: "", emoji: "🐛",
		steps: [
			{ _tag: "App", app: "Issue tracker", action: "Create an issue", input: { title: "{{trigger.message}}" }, as: "issue" },
			{ _tag: "Message", to: "trigger", text: "{{trigger.person}} flagged a bug. Filed as {{issue}}; follow it there." },
		],
		stage: "published", runs: 6, lastRunAt: "2026-11-25T14:02:00Z",
	},
	{
		id: "standup", name: "Stand-up nudge", ownerName: "Ben Okafor", trigger: "schedule", conversation: "eng-platform", shortcut: "", every: 1_440, nextAt: null,
		steps: [{ _tag: "Message", to: "eng-platform", text: "Stand-up time. In the thread: what you did yesterday, what's next, anything blocking. 🧵" }],
		stage: "published", runs: 22, lastRunAt: "2026-11-27T16:30:00Z",
	},
	{
		id: "standup-digest", name: "Friday digest", ownerName: "Dana Ruiz", trigger: "schedule", conversation: "eng-platform", shortcut: "", every: 10_080, nextAt: null,
		steps: [
			{ _tag: "Ai", prompt: "Sum up this week in #eng-platform: what shipped, what broke, what's next.", as: "digest" },
			{ _tag: "Message", to: "eng-platform", text: "**This week**\n\n{{digest}}" },
		],
		stage: "paused", runs: 9, lastRunAt: "2026-11-20T17:00:00Z",
	},
	{
		id: "time-off", name: "Time off request", ownerName: "Maya Chen", trigger: "shortcut", conversation: "", shortcut: "Request time off",
		steps: [{ _tag: "Form", title: "Time off", fields: [{ name: "dates", label: "Dates", kind: "text", options: [], required: true }] }],
		stage: "draft", runs: 0, lastRunAt: null,
	},
]

/** The workflows the composer's shortcuts menu offers: published ones started from a shortcut. */
export const shortcutsOf = (all: ReadonlyArray<ChatWorkflow>) => all.filter((w) => w.trigger === "shortcut" && w.stage === "published")

/** The agents people can mention: `@Scout` anywhere in a message asks Scout. */
export const agentsIn = (body: string, people: ReadonlyArray<Pick<Person, "id" | "name" | "kind">>) =>
	people.filter((p) => p.kind === "agent" && body.includes(`@${p.name}`))

/** "@Maya Chen" anywhere in a message, as the composer writes it. */
export const mentions = (body: string, person: Pick<Person, "name">) => body.includes(`@${person.name}`)

/** The first link in a text, or undefined. */
export const firstLink = (body: string) => /https?:\/\/[^\s<>()]+/u.exec(body)?.[0]

/** The web addresses a message previews: the first three, each once. */
export { previewLinks } from "../../../domain/MessageCard.ts"

/** The message action that takes a message's link previews away: its author's, for everyone. */
export const removePreviewAction = "remove-preview"

/** The slash commands the composer offers, typed at the start of a message. */
export const chatCommands: ReadonlyArray<ComposerCommand> = [
	{ name: "me", description: "Say what you're doing, in italics" },
	{ name: "shrug", description: "Add ¯\\_(ツ)_/¯ to your message" },
	{ name: "topic", description: "Set the channel's topic" },
	{ name: "purpose", description: "Set the channel's purpose" },
	{ name: "rename", description: "Rename the channel" },
	{ name: "invite", description: "Add @people to the channel" },
	{ name: "join", description: "Join a #channel" },
	{ name: "leave", description: "Leave the channel" },
	{ name: "remind", description: "Remind me to … in 20 minutes" },
	{ name: "status", description: "Set your status, or clear it" },
	{ name: "away", description: "Show as away" },
	{ name: "active", description: "Show as active" },
	{ name: "dnd", description: "Pause notifications for a while" },
]

/** A message that starts with one of `chatCommands`: its name and what follows. */
export const slashIn = (text: string): { readonly command: string; readonly rest: string } | undefined => {
	const found = /^\/([a-z]+)(?:\s+([\s\S]*))?$/u.exec(text.trim())
	if (found === null || !chatCommands.some((c) => c.name === found[1])) return undefined
	return { command: found[1]!, rest: (found[2] ?? "").trim() }
}

/** What /me and /shrug post in place of the command; undefined for a command that changes something. */
export const slashPost = (slash: { readonly command: string; readonly rest: string }): string | undefined => {
	if (slash.command === "me") return slash.rest === "" ? undefined : `_${slash.rest}_`
	if (slash.command === "shrug") return `${slash.rest} ¯\\\\\\_(ツ)\\_/¯`.trim()
	return undefined
}
