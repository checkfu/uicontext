import { Context, Duration, Effect, Layer, PubSub, Stream } from "effect"
import type { Actor } from "../../../domain/Actor.ts"
import type { ActivityItem } from "../../../ActivityInbox.core.ts"
import { type ChannelMessage, type NotifyLevel, type SidebarRow, type SidebarSection, type UserStatus, toggleReaction } from "../../../Channel.core.ts"
import type { Reaction } from "../../../domain/Comment.ts"
import { parseSearchQuery, type SearchResult } from "../../../Search.core.ts"
import { read, roundTrip, sampleFixture, type Unreachable } from "../../shared/sample.ts"
import type { Block } from "../../../Blocks.ts"
import {
	type Activity, type CallState, canManageChannel, type ChannelChange, type ChatEvent, channelNameOf, existingDm, channelNameProblem, ChatRefused, type Citation, type Conversation, type ConversationDetail, ConversationNotFound, firstLink, previewLinks, removePreviewAction, type Me, mentions,
	type AskThread, type Device, type Person, type Ring, type Post, type Recap, type SavedItem, type ScheduledMessage, type SearchAnswer, type SearchResults, type ThreadDetail, type Tools as ChannelTools,
	type ThreadSummary, type UnreadGroup, workflows, type Workspace,
} from "../domain/Chat.ts"
import type { CanvasDoc, ChannelListDoc, ListItem } from "../domain/ChannelTools.ts"
import type { Viewer } from "../../../domain/Viewers.ts"
import type { ProposedChange } from "../../../domain/Proposal.ts"
import { type ChatWorkflow, draftProblem, fillVariables, isRunLive, type WorkflowDraft, type WorkflowFormRequest, type WorkflowRun, type WorkflowStage, workflowProblem } from "../../../domain/ChatWorkflow.ts"
import { designWorkflow } from "../domain/WorkflowDesign.ts"
import * as seed from "./seed.ts"
import { hugeChannel, hugeChannelId, hugeConversations, hugeIds, hugeThread, hugeTypists } from "./huge.ts"
import { conversationHref, dmsHref, messageHref, threadHref } from "../routes.ts"
import { formatNumber } from "../../../domain/Format.ts"
import { formatTime } from "../../../domain/Time.ts"
import { sampleClock } from "../../shared/clock.ts"
import { followsThread, isQuiet, keywordIn, type NotificationPrefs } from "../domain/Notifications.ts"
import { type AdminChange, type WorkspaceAdmin } from "../domain/Settings.ts"
import { applyAdminChange } from "../../../domain/WorkspaceAdmin.ts"
import { readReminder, readWhen, whenLabel } from "../../../domain/DateWords.ts"

// Every read and write the team chat makes goes through this service: the workspace's conversations,
// their messages and threads, read state, the reader's status and settings, calls, search and
// activity. Queries and Commands capture it; no page or component names it. To use your backend (a
// chat server, a sync engine), implement `Chat` and point `ChatLive` at your Layer.
//
// The sample keeps everything in memory and the reader's own state (what they've read, drafts,
// sections, notifications, status) in the browser's storage, so a reload keeps it. A post made while
// the browser is offline fails, as it would against a server.

/** Which sample the in-memory service starts from; tests provide `Layer.succeed(ChatFixture, "worst")`. */
export const ChatFixture: Context.Reference<"sample" | "worst" | "huge"> = Context.Reference<"sample" | "worst" | "huge">("team-chat/ChatFixture", {
	defaultValue: () => "sample",
})

/**
 * Whether the sample keeps the reader's state (read marks, drafts, saved items) in this browser
 * between visits. Tests provide `Layer.succeed(ChatKeeps, false)` so every mount starts from the sample.
 */
export const ChatKeeps: Context.Reference<boolean> = Context.Reference<boolean>("team-chat/ChatKeeps", { defaultValue: () => true })

export class Chat extends Context.Service<Chat, {
	readonly workspace: Effect.Effect<Workspace, Unreachable>
	/** the newest `limit` messages of a conversation */
	/**
	 * The newest `limit` messages. With `around` (a message a link led to) far back, a window instead:
	 * `limit` messages up to it and `after` past it, `later` while newer ones are left out.
	 */
	readonly conversation: (id: string, limit: number, around?: string, after?: number) => Effect.Effect<ConversationDetail, ConversationNotFound | Unreachable>
	readonly thread: (conversation: string, parent: string) => Effect.Effect<ThreadDetail, ConversationNotFound | Unreachable>
	readonly post: (post: Post) => Effect.Effect<void, ChatRefused>
	readonly edit: (edit: { readonly id: string; readonly body: string }) => Effect.Effect<void, ChatRefused>
	readonly remove: (id: string) => Effect.Effect<void>
	readonly react: (reaction: { readonly message: string; readonly emoji: string; readonly on: boolean }) => Effect.Effect<void>
	readonly save: (save: { readonly message: string; readonly on: boolean }) => Effect.Effect<void>
	/** pins a message to its conversation for everyone (`on`), or unpins it */
	readonly pin: (pin: { readonly message: string; readonly on: boolean }) => Effect.Effect<void>
	/** the reader read up to `message`; null marks the whole conversation read */
	readonly markRead: (read: { readonly conversation: string; readonly message: string | null }) => Effect.Effect<void>
	/** the reader wants to come back to `message`: everything from it on is unread again */
	readonly markUnread: (unread: { readonly conversation: string; readonly message: string }) => Effect.Effect<void>
	readonly markThreadRead: (thread: { readonly parent: string }) => Effect.Effect<void>
	/** follow a thread to hear about its new replies, or unfollow it to stop */
	readonly followThread: (follow: { readonly parent: string; readonly on: boolean }) => Effect.Effect<void>
	readonly setNotify: (notify: { readonly conversation: string; readonly level: NotifyLevel }) => Effect.Effect<void>
	/** what a conversation pushes to the reader's devices; null goes back to its notify level */
	readonly setPush: (push: { readonly conversation: string; readonly level: NotifyLevel | null }) => Effect.Effect<void>
	readonly setMuted: (mute: { readonly conversation: string; readonly muted: boolean }) => Effect.Effect<void>
	readonly moveRow: (move: { readonly row: string; readonly section: string; readonly index: number }) => Effect.Effect<void>
	readonly toggleSection: (toggle: { readonly section: string; readonly collapsed: boolean }) => Effect.Effect<void>
	readonly setUnreadsOnly: (on: boolean) => Effect.Effect<void>
	readonly saveDraft: (draft: { readonly conversation: string; readonly text: string }) => Effect.Effect<void>
	/** what the reader left unsent in a conversation */
	readonly draft: (conversation: string) => Effect.Effect<string, Unreachable>
	readonly me: Effect.Effect<Me, Unreachable>
	readonly setStatus: (status: UserStatus | null) => Effect.Effect<void>
	readonly setAway: (away: boolean) => Effect.Effect<void>
	readonly pause: (until: string | null) => Effect.Effect<void>
	/** keywords, quiet hours and the tab's unread count */
	readonly setPrefs: (prefs: NotificationPrefs) => Effect.Effect<void>
	readonly activity: Effect.Effect<Activity, Unreachable>
	readonly markActivityRead: (ids: ReadonlyArray<string>) => Effect.Effect<void>
	readonly search: (query: string) => Effect.Effect<SearchResults, Unreachable>
	/**
	 * What other people do while the reader looks: their new messages, and who's typing. A backend's
	 * socket goes here; in the sample, the other person in a DM writes back.
	 */
	readonly events: Stream.Stream<ChatEvent>
	/** the reader joins a public channel: it goes in their sidebar */
	readonly join: (conversation: string) => Effect.Effect<void, ChatRefused>
	/** the reader leaves a channel: it leaves their sidebar; #general can't be left */
	readonly leave: (conversation: string) => Effect.Effect<void, ChatRefused>
	/** the DM with one person, or the group DM with several: the one that exists, else a new one; its id comes back */
	readonly openDm: (people: ReadonlyArray<string>) => Effect.Effect<string, ChatRefused>
	/** people added to a channel the reader is in */
	readonly addMembers: (conversation: string, people: ReadonlyArray<string>) => Effect.Effect<void, ChatRefused>
	/** rename a channel the reader is in, set its topic and purpose, archive or unarchive it, or delete it with its messages */
	readonly changeChannel: (conversation: string, change: ChannelChange) => Effect.Effect<void, ChatRefused>
	/** a new channel with the reader in it; its id comes back */
	readonly createChannel: (channel: { readonly name: string; readonly private: boolean; readonly topic: string }) => Effect.Effect<string, ChatRefused>
	readonly joinCall: (conversation: string, at: string) => Effect.Effect<void>
	/** call the person in a DM; it rings until they pick up, decline or don't answer */
	readonly callPerson: (call: { readonly conversation: string; readonly video: boolean; readonly at: string }) => Effect.Effect<void, ChatRefused>
	/** pick up a call ringing for the reader (with the camera on or off), or decline it */
	readonly answerRing: (answer: { readonly accept: boolean; readonly video: boolean; readonly at: string }) => Effect.Effect<void, ChatRefused>
	/** stop calling before they pick up, or put away a call that didn't connect */
	readonly endRing: Effect.Effect<void>
	/** turn on the camera or share the screen; refused, with what to do, when the device has it off */
	readonly useDevice: (device: Device) => Effect.Effect<void, ChatRefused>
	readonly leaveCall: Effect.Effect<void>
	/** ask people into the call going on; they ring until they join */
	readonly inviteToCall: (people: ReadonlyArray<string>) => Effect.Effect<void, ChatRefused>
	/** a button on an app's card: retry a deploy, vote in a poll */
	readonly act: (action: { readonly message: string; readonly action: string; readonly at: string }) => Effect.Effect<void>
	/** reads a conversation in English (`on`), or as written */
	readonly translate: (translate: { readonly conversation: string; readonly on: boolean }) => Effect.Effect<void>
	/** messages waiting to send, soonest first */
	readonly scheduled: Effect.Effect<ReadonlyArray<ScheduledMessage>, Unreachable>
	readonly schedule: (message: ScheduledMessage) => Effect.Effect<void, ChatRefused>
	/** change a waiting message's text or time */
	readonly reschedule: (change: { readonly id: string; readonly body: string; readonly at: string }) => Effect.Effect<void, ChatRefused>
	readonly cancelScheduled: (id: string) => Effect.Effect<void>
	/** send a waiting message now */
	readonly sendScheduled: (send: { readonly id: string; readonly at: string }) => Effect.Effect<void, ChatRefused>
	/** send every waiting message whose time has come; true when one went */
	readonly deliverDue: (now: string) => Effect.Effect<boolean>
	/** a slash command that changes something: /topic, /invite, /remind…; what happened comes back as a sentence */
	readonly slash: (run: { readonly conversation: string; readonly command: string; readonly rest: string; readonly at: string }) => Effect.Effect<string, ChatRefused>
	/** what the reader saved, with reminders, newest first */
	readonly saved: Effect.Effect<ReadonlyArray<SavedItem>, Unreachable>
	readonly remind: (reminder: { readonly message: string; readonly at: string | null }) => Effect.Effect<void>
	readonly completeSaved: (done: { readonly message: string; readonly done: boolean }) => Effect.Effect<void>
	/** every conversation with something unread, and what */
	readonly unreads: Effect.Effect<ReadonlyArray<UnreadGroup>, Unreachable>
	readonly markAllRead: Effect.Effect<void>
	/** the threads the reader follows, newest reply first */
	readonly threads: Effect.Effect<ReadonlyArray<ThreadSummary>, Unreachable>
	/** reads every thread the reader follows */
	readonly markAllThreadsRead: Effect.Effect<void>
	/** an agent's summary of a conversation (or a thread in it), or of everything unread when `conversation` is null */
	readonly recap: (scope: { readonly conversation: string | null; readonly parent: string | null }) => Effect.Effect<Recap, ConversationNotFound | Unreachable>
	/** an agent answers a message that mentions it, where it was asked */
	readonly askAgent: (ask: { readonly conversation: string; readonly parent: string | null; readonly agent: string; readonly question: string; readonly id: string; readonly at: string }) => Effect.Effect<void>
	/** asking the assistant beside a conversation: what only the reader sees there */
	readonly askThread: (conversation: string) => Effect.Effect<AskThread, ConversationNotFound | Unreachable>
	/** a question about a conversation (and the thread open in it); what it would do waits for the reader */
	readonly ask: (ask: { readonly conversation: string; readonly parent: string | null; readonly question: string; readonly at: string }) => Effect.Effect<void, ChatRefused>
	/** confirm what the assistant offered (it happens), decline it, or undo one that happened */
	readonly answerAsk: (answer: { readonly conversation: string; readonly changes: ReadonlyArray<string>; readonly answer: "accept" | "dismiss" | "undo"; readonly at: string }) => Effect.Effect<void, ChatRefused>
	/** a channel's canvas and list */
	readonly tools: (conversation: string) => Effect.Effect<ChannelTools, Unreachable>
	readonly saveCanvas: (canvas: { readonly conversation: string; readonly blocks: ReadonlyArray<Block>; readonly at: string }) => Effect.Effect<void>
	readonly createTool: (create: { readonly conversation: string; readonly tool: "canvas" | "list"; readonly at: string }) => Effect.Effect<void>
	readonly addListItem: (add: { readonly conversation: string; readonly item: ListItem; readonly at: string }) => Effect.Effect<void>
	readonly changeListItem: (change: { readonly conversation: string; readonly item: ListItem; readonly at: string }) => Effect.Effect<void>
	readonly removeListItem: (remove: { readonly conversation: string; readonly id: string; readonly at: string }) => Effect.Effect<void>
	/** the workspace's workflows, and their runs newest first */
	readonly workflows: Effect.Effect<ReadonlyArray<ChatWorkflow>, Unreachable>
	readonly workflowRuns: Effect.Effect<ReadonlyArray<WorkflowRun>, Unreachable>
	/** the forms runs are waiting on the reader to fill out, oldest first */
	readonly workflowForms: Effect.Effect<ReadonlyArray<WorkflowFormRequest>, Unreachable>
	/** start a workflow from the shortcuts menu: its steps run until one needs the reader */
	readonly runWorkflow: (run: { readonly conversation: string; readonly workflow: string; readonly id: string; readonly at: string }) => Effect.Effect<void, ChatRefused>
	/** the reader's answers to the form a run waits on; the run goes on */
	readonly answerWorkflowForm: (answer: { readonly run: string; readonly answers: Readonly<Record<string, string>>; readonly at: string }) => Effect.Effect<void, ChatRefused>
	/** stop a run that's waiting or running */
	readonly cancelWorkflowRun: (cancel: { readonly run: string; readonly at: string }) => Effect.Effect<void, ChatRefused>
	/** publish, pause or unpublish a workflow; one with a problem can't be published */
	readonly setWorkflowStage: (change: { readonly id: string; readonly stage: WorkflowStage }) => Effect.Effect<void, ChatRefused>
	/** a new workflow or a change to one, by its owner; `publish` turns it on too. Gives its id */
	readonly saveWorkflow: (save: { readonly draft: WorkflowDraft; readonly publish: boolean }) => Effect.Effect<string, ChatRefused>
	/** the AI drafts a workflow from a sentence, for the person to check */
	readonly designWorkflow: (description: string) => Effect.Effect<WorkflowDraft, ChatRefused>
	/** who else has a conversation's canvas open, and what they're doing there, as it changes */
	readonly canvasViewers: (conversation: string) => Stream.Stream<ReadonlyArray<Viewer>>
	/** who's here and who's invited, the teams, and how the workspace looks */
	readonly settings: Effect.Effect<WorkspaceAdmin, Unreachable>
	/** a change to them, refused with a reason (only admins manage people and teams) */
	readonly changeSettings: (change: AdminChange) => Effect.Effect<void, ChatRefused>
}>()("team-chat/Chat") {
	/**
	 * Northwind Labs, in memory, with a short delay on every call. `ChatFixture`, or in development
	 * `?fixture=worst` in the URL of a page the browser renders, loads the worst case instead: long names, 1,284 members, emoji-only messages and a
	 * 1,000-message channel, to check every screen holds up.
	 */
	static readonly sample = Layer.effect(Chat, Effect.gen(function*() {
		const fixture = yield* Effect.service(ChatFixture)
		const keeps = yield* Effect.service(ChatKeeps)
		const hub = yield* PubSub.unbounded<ChatEvent>()
		const chosen = fixture === "sample" ? sampleFixture() ?? fixture : fixture
		if (chosen !== "huge") {
			const made = chosen === "worst" ? make(worstState(), false, hub) : make(seedState(), keeps, hub)
			yield* Effect.forkScoped(made.schedules)
			return made.service
		}
		const { service, crowd } = make(hugeState(), false, hub)
		yield* Effect.forkScoped(crowd)
		return service
	}))
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const ChatLive = Chat.sample

// --- state -----------------------------------------------------------------------------------------

interface Section {
	readonly id: string
	readonly label: string
	readonly collapsed: boolean
	readonly rows: ReadonlyArray<string>
}

interface State {
	readonly name: string
	readonly people: ReadonlyArray<Person>
	readonly conversations: ReadonlyArray<Conversation>
	readonly messages: Readonly<Record<string, ReadonlyArray<ChannelMessage>>>
	readonly threads: Readonly<Record<string, ReadonlyArray<ChannelMessage>>>
	readonly lastRead: Readonly<Record<string, string | null>>
	readonly threadRead: Readonly<Record<string, string>>
	/** threads the reader chose to follow (true) or unfollow (false), by parent */
	readonly followed: Readonly<Record<string, boolean>>
	readonly drafts: Readonly<Record<string, string>>
	readonly sections: ReadonlyArray<Section>
	readonly unreadsOnly: boolean
	readonly notify: Readonly<Record<string, NotifyLevel>>
	readonly push?: Readonly<Record<string, NotifyLevel>>
	readonly muted: ReadonlyArray<string>
	readonly saved: ReadonlyArray<string>
	readonly status: UserStatus | null
	readonly away: boolean
	readonly pausedUntil: string | null
	/** what /remind set: the Reminders app says it when its time comes */
	readonly remindMe?: ReadonlyArray<{ readonly id: string; readonly body: string; readonly at: string }>
	readonly prefs: NotificationPrefs
	readonly activityRead: ReadonlyArray<string>
	readonly call: CallState | null
	readonly vote: string | null
	readonly posted: number
	readonly scheduled: ReadonlyArray<ScheduledMessage>
	/** when to remind the reader about a saved message, by its id */
	readonly reminders: Readonly<Record<string, string>>
	/** saved messages the reader finished with */
	readonly done: ReadonlyArray<string>
	readonly canvases: Readonly<Record<string, CanvasDoc>>
	readonly lists: Readonly<Record<string, ChannelListDoc>>
	readonly admin: WorkspaceAdmin
	/** link previews still on their way, or taken away by the author, by message */
	readonly unfurls?: Readonly<Record<string, "waiting" | "removed">>
	/** conversations the reader reads in English */
	readonly translating?: ReadonlyArray<string>
	/** messages the reader turned back to as written, in a translated conversation */
	readonly originals?: ReadonlyArray<string>
	/** what the reader asked the assistant beside each conversation */
	readonly asks?: Readonly<Record<string, AskThread>>
	/** what each of its offers does once confirmed, and what that made (to undo it) */
	readonly offers?: Readonly<Record<string, Offer>>
	/** a call ringing to or from one person, or one that didn't connect */
	readonly ring?: Ring | null
	/** what the device has turned off for this app; asking once reports it, and the reader then turns it on */
	readonly blocked?: ReadonlyArray<Device>
	/** the workflows as changed here, and their runs with what each step gave */
	readonly flows?: ReadonlyArray<ChatWorkflow>
	readonly runs?: ReadonlyArray<StoredRun>
}

/** A run as the sample keeps it: where it stands, the next step (from 0), and its variables. */
type StoredRun = WorkflowRun & { readonly next: number; readonly vars: Readonly<Record<string, string>> }

/** What the assistant offers to do for the reader, held until they confirm it. */
type Offer =
	| { readonly _tag: "Post"; readonly conversation: string; readonly parent: string | null; readonly body: string; readonly made?: string }
	| { readonly _tag: "Remind"; readonly message: string; readonly at: string }
	| { readonly _tag: "Track"; readonly conversation: string; readonly title: string; readonly made?: string }

type SeedMessage = (typeof seed.messages)[string][number]

const reactionsOf = (m: SeedMessage): ReadonlyArray<Reaction> =>
	Object.entries(m.reactedBy ?? {}).map(([emoji, names]) => ({ emoji, count: names.length, mine: false, names }))

const stored = ({ reactedBy: _, ...m }: SeedMessage): ChannelMessage => {
	const reactions = reactionsOf({ ...m, ...(_ === undefined ? {} : { reactedBy: _ }) })
	return reactions.length === 0 ? m : { ...m, reactions }
}

const seedState = (): State => ({
	name: seed.workspaceName,
	people: seed.people,
	conversations: seed.conversations,
	messages: Object.fromEntries(Object.entries(seed.messages).map(([k, list]) => [k, list.map(stored)])),
	threads: Object.fromEntries(Object.entries(seed.threads).map(([k, list]) => [k, list.map(stored)])),
	lastRead: seed.lastRead,
	threadRead: seed.threadRead,
	followed: {},
	drafts: {},
	sections: seed.sections.map((s) => ({ ...s, collapsed: false })),
	unreadsOnly: false,
	notify: {},
	muted: seed.muted,
	saved: seed.saved,
	status: null,
	away: false,
	pausedUntil: null,
	prefs: seed.prefs,
	activityRead: [],
	call: seed.call,
	blocked: ["camera", "screen"],
	vote: null,
	posted: 0,
	scheduled: seed.scheduled,
	reminders: seed.reminders,
	done: [],
	canvases: Object.fromEntries(seed.canvases.map((c) => [c.conversation, c])),
	lists: Object.fromEntries(seed.lists.map((l) => [l.conversation, l])),
	admin: seed.admin,
})

/** The worst case: every name long, a crowd in #general, emoji-only messages and a 1,000-message channel. */
const worstState = (): State => {
	const base = seedState()
	const longName: Person = {
		id: "max", name: "Maximiliana Alexandra Featherstonehaugh-Worthington", kind: "person", title: "Principal staff engineer, platform reliability and developer experience (EMEA)",
		timeZone: "Pacific/Chatham", presence: "dnd", status: { emoji: "🧑‍💻", text: "Migrating the billing ledger to the new event store, back on Thursday at the earliest" },
	}
	const bulk = Array.from({ length: 1000 }, (_, i): ChannelMessage => {
		const who = [seed.ben, seed.dana, longName, seed.mira, seed.me][i % 5]!
		const body = i % 97 === 0 ? "🎉🎉🎉" : i % 89 === 0
			? "Logs at https://observability.northwind.dev/explore?query=service%3Abilling-ledger%20AND%20level%3Aerror&from=now-24h&to=now&refresh=30s"
			: i % 53 === 0 ? "maximiliana.alexandra.featherstonehaugh-worthington@northwind-laboratories-international.example.com"
			: `Load-test message ${i + 1}: shard ${i % 16} drained in ${(i % 9) + 1}.${i % 10}s.`
		return { id: `load-${i + 1}`, actor: { id: who.id, name: who.name, kind: "person" }, at: new Date(Date.parse("2026-11-28T00:00:00.000Z") + i * 3 * 60_000).toISOString(), body }
	})
	const loadTest: Conversation = {
		id: "load-test", name: "customer-success-escalations-enterprise-accounts-emea-and-apac", kind: "public",
		topic: "Escalations from enterprise accounts in Europe, the Middle East, Africa and Asia-Pacific that need an engineer within four business hours",
		members: base.conversations[0]!.members, memberCount: 1284,
	}
	return {
		...base,
		name: "Northwind Laboratories International Research and Development",
		people: [...base.people, longName],
		conversations: [
			...base.conversations.map((c) => c.id === "general" ? { ...c, memberCount: 1284 } : c),
			loadTest,
			{ id: "dm-max", name: longName.name, kind: "dm", members: [seed.me.id, longName.id], memberCount: 2 },
		],
		messages: {
			...base.messages,
			"load-test": bulk,
			"dm-max": Array.from({ length: 120 }, (_, i): ChannelMessage => ({ id: `dm-max-${i + 1}`, actor: { id: longName.id, name: longName.name, kind: "person" }, at: `2026-11-30T1${Math.floor(i / 60)}:${String(i % 60).padStart(2, "0")}:00.000Z`, body: i % 3 === 0 ? "👀" : "ping" })),
			random: [...(base.messages["random"] ?? []), ...["😂", "🔥🔥", "👍", "🫠🫠🫠🫠🫠🫠🫠🫠🫠🫠🫠🫠🫠🫠🫠🫠🫠🫠🫠🫠"].map((body, i): ChannelMessage => ({ id: `random-x${i}`, actor: { id: longName.id, name: longName.name, kind: "person" }, at: `2026-11-30T13:0${i}:00.000Z`, body }))],
		},
		lastRead: { ...base.lastRead, "load-test": "load-900", "dm-max": null },
		sections: base.sections.map((s) => s.id === "channels" ? { ...s, rows: [...s.rows, "load-test"] } : s.id === "dms" ? { ...s, rows: ["dm-max", ...s.rows] } : s),
	}
}

/** The scale check: #firehose's 50,000 messages and 2,000-reply thread, 500 more channels and 300 DMs. */
const hugeState = (): State => {
	const base = seedState()
	const huge = hugeConversations(base.conversations[0]!.members)
	return {
		...base,
		people: [...base.people, ...huge.people],
		conversations: [...base.conversations, ...huge.conversations],
		messages: { ...base.messages, ...huge.messages, [hugeChannelId]: hugeChannel() },
		threads: { ...base.threads, [hugeIds.thread]: hugeThread() },
		lastRead: { ...base.lastRead, ...huge.lastRead },
		sections: base.sections.map((s) => s.id === "channels"
			? { ...s, rows: [hugeChannelId, ...s.rows, ...huge.conversations.filter((c) => c.kind !== "dm" && c.id !== hugeChannelId).map((c) => c.id)] }
			: s.id === "dms" ? { ...s, rows: [...s.rows, ...huge.conversations.filter((c) => c.kind === "dm").map((c) => c.id)] } : s),
	}
}

// --- what the reader keeps between visits ------------------------------------------------------------

const STORAGE_KEY = "uicontext:team-chat:v4"

const pushOf = (state: State, id: string) => {
	const level = state.push?.[id]
	return level === undefined ? {} : { push: level }
}
type Kept = Pick<State, "lastRead" | "threadRead" | "followed" | "drafts" | "sections" | "unreadsOnly" | "notify" | "push" | "muted" | "saved" | "status" | "away" | "pausedUntil" | "prefs" | "activityRead"
	| "reminders" | "done" | "conversations" | "admin">

const load = (state: State): State => {
	try {
		const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
		if (raw === null || raw === undefined) return state
		const kept = JSON.parse(raw) as Partial<Kept>
		// a section the sample doesn't have any more is dropped; rows keep the reader's order
		const sections = kept.sections?.filter((s) => state.sections.some((x) => x.id === s.id)) ?? state.sections
		return { ...state, ...kept, sections, lastRead: { ...state.lastRead, ...kept.lastRead } }
	} catch {
		return state
	}
}

const keep = (state: State) => {
	try {
		const kept: Kept = {
			lastRead: state.lastRead, threadRead: state.threadRead, followed: state.followed, drafts: state.drafts, sections: state.sections, unreadsOnly: state.unreadsOnly,
			notify: state.notify, push: state.push ?? {}, muted: state.muted, saved: state.saved, status: state.status, away: state.away, pausedUntil: state.pausedUntil, prefs: state.prefs,
			activityRead: state.activityRead, reminders: state.reminders, done: state.done, conversations: state.conversations, admin: state.admin,
		}
		globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(kept))
	} catch {
		// storage can be full or blocked: the reader keeps this session's state
	}
}

// --- reading -----------------------------------------------------------------------------------------

const clip = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1)}…` : text)
const isDirect = (c: Conversation) => c.kind === "dm" || c.kind === "group" || c.kind === "app"
const labelOf = (c: Conversation) => (c.kind === "public" || c.kind === "private" ? `#${c.name}` : c.name)
/** A message's words without its Markdown: links keep their text. */
const plain = (body: string) => body.replace(/\[([^\]]+)\]\([^)]+\)/gu, "$1").replace(/\*\*|__|~~|`/gu, "").replace(/\s+/gu, " ").trim()
const stopWords = new Set(["the", "and", "for", "what", "who", "how", "when", "where", "our", "are", "was", "with", "this", "that", "from", "about", "does", "did", "has",
	"have", "can", "you", "any", "lately", "often", "come", "came", "there", "much", "many", "should", "would", "could", "will", "into", "your"])
/** The words of a question worth matching: three letters or more, without the common ones. */
const termsOf = (question: string) => question.toLowerCase().split(/[^\p{L}\p{N}-]+/u).filter((w) => w.length >= 3 && !stopWords.has(w))
const knownAnswer = (question: string) => {
	const q = question.toLowerCase()
	return seed.knowledge.find((k) => k.keys.some((key) => q.includes(key)))?.answer
}

/** Someone else's reaction joins the chip for `emoji`, or starts one; the reader's own stays as it was. */
const othersReaction = (reactions: ReadonlyArray<Reaction>, emoji: string, name: string): ReadonlyArray<Reaction> =>
	reactions.some((r) => r.emoji === emoji)
		? reactions.map((r) => (r.emoji !== emoji || r.names?.includes(name) === true ? r : { ...r, count: r.count + 1, ...(r.names === undefined ? {} : { names: [...r.names, name] }) }))
		: [...reactions, { emoji, count: 1, mine: false, names: [name] }]

/**
 * What `pick` finds in a list, kept per key. Lists are never changed in place, so a list that only grew
 * at the end (a post) is read from where it stopped, and an edit is read from the first message that
 * changed. A new `inputs` (say, the reader's keywords) reads it again from the start. Each find comes with
 * its place in the list.
 */
const scanner = <A, B>(pick: (a: A) => B | null) => {
	const kept = new Map<string, { readonly list: ReadonlyArray<A>; readonly inputs: unknown; readonly found: ReadonlyArray<readonly [number, B]> }>()
	return (key: string, list: ReadonlyArray<A>, inputs?: unknown): ReadonlyArray<readonly [number, B]> => {
		const was = kept.get(key)
		if (was !== undefined && was.list === list && was.inputs === inputs) return was.found
		let from = 0
		if (was !== undefined && was.inputs === inputs) while (from < was.list.length && from < list.length && was.list[from] === list[from]) from++
		const found: Array<readonly [number, B]> = was === undefined || from === 0 ? [] : was.found.filter(([i]) => i < from)
		for (let i = from; i < list.length; i++) {
			const b = pick(list[i]!)
			if (b !== null) found.push([i, b])
		}
		kept.set(key, { list, inputs, found })
		return found
	}
}

/** How far back a conversation loads to show its "New" line: further back, it opens at the newest. */
const UNREAD_REACH = 2_000

/** What the reader is told when the device has turned something off. */
const blockedReason: Record<Device, string> = {
	camera: "Camera access is off for this app. Turn it on in your settings, then try again.",
	screen: "Screen sharing is off for this app. Turn it on in your settings, then try again.",
}

const make = (initial: State, persist: boolean, hub: PubSub.PubSub<ChatEvent>) => {
	const tell = (event: ChatEvent) => Effect.asVoid(PubSub.publish(hub, event))
	let state = persist ? load(initial) : initial
	const me = seed.me
	const update = (f: (s: State) => State) => Effect.sync(() => {
		state = f(state)
		if (persist) keep(state)
	})
	const info = (id: string) => {
		const found = state.conversations.find((c) => c.id === id)
		return found === undefined ? Effect.fail(new ConversationNotFound({ id })) : Effect.succeed(found)
	}
	const personByName = (name: string) => state.people.find((p) => p.name === name)

	/** How far each other person has read among `list`: their known mark, or their own latest message, whichever is later. */
	const readersOf = (conversation: string, list: ReadonlyArray<ChannelMessage>) => {
		const index = new Map(list.map((m, i) => [m.id, i] as const))
		const furthest = new Map<string, number>()
		const reach = (person: string, at: number | undefined) => {
			if (at !== undefined && person !== me.id && at > (furthest.get(person) ?? -1)) furthest.set(person, at)
		}
		for (const [person, message] of Object.entries(seed.seen[conversation] ?? {})) reach(person, index.get(message))
		list.forEach((m, i) => m.actor.kind === "person" && reach(m.actor.id, i))
		return [...furthest].flatMap(([id, at]) => {
			const person = state.people.find((p) => p.id === id && p.kind === "person")
			return person === undefined ? [] : [{ actor: { id: person.id, name: person.name, kind: "person" as const }, lastRead: list[at]!.id }]
		})
	}

	/** A message as the reader sees it: their reactions, its thread, whether it mentions them, saved, links. */
	const view = (m: ChannelMessage, conversation?: string): ChannelMessage => {
		const replies = state.threads[m.id] ?? []
		// a preview shows once it has arrived, for each address still in the text, until the author takes them away
		const previews = m.deleted === true || state.unfurls?.[m.id] !== undefined ? [] : previewLinks(m.body).flatMap((url) => seed.unfurlOf(url) ?? [])
		// while they load, a placeholder for each link that will have one
		const unfurling = m.deleted === true || state.unfurls?.[m.id] !== "waiting" ? [] : previewLinks(m.body).filter((url) => seed.unfurlOf(url) !== undefined)
		// in a translated conversation a message in another language reads in English, unless the reader asked for the original
		const foreign = m.deleted === true || m.edited === true ? undefined : seed.translations[m.id]
		const translating = foreign !== undefined && conversation !== undefined && state.translating?.includes(conversation) === true
		const original = translating && state.originals?.includes(m.id) === true
		const actions = [
			...(m.actions ?? []),
			...(previews.length > 0 && m.actor.id === me.id ? [{ id: removePreviewAction, label: "Remove link preview" }] : []),
			...(translating ? [original ? { id: "show-translation", label: "Show translation" } : { id: "show-original", label: "Show original" }] : []),
		]
		return {
			...m,
			...(m.reactions === undefined ? {} : { reactions: m.reactions.map((r) => ({ ...r, mine: r.names?.includes(me.name) === true })) }),
			...(replies.length === 0 ? {} : {
				replies: {
					count: replies.length,
					participants: [...new Map(replies.map((r) => [r.actor.id, r.actor] as const)).values()].reverse().slice(0, 4),
					lastAt: replies.at(-1)!.at,
				},
			}),
			...(m.actor.id !== me.id && mentions(m.body, me) ? { mentioned: true } : {}),
			...(state.saved.includes(m.id) ? { saved: true } : {}),
			...(previews.length === 0 ? {} : { links: previews }),
			...(unfurling.length === 0 ? {} : { unfurling }),
			...(actions.length > (m.actions ?? []).length ? { actions } : {}),
			...(translating && !original ? { body: foreign.text, translated: { from: foreign.from } } : {}),
		}
	}

	// The messages in a list that have a thread, kept until a thread starts or goes
	const withThreads = scanner((m: ChannelMessage) => (state.threads[m.id] === undefined ? null : m))
	const parentsIn = (conversation: string) => withThreads(conversation, state.messages[conversation] ?? [], Object.keys(state.threads).join("\n")).map(([, m]) => m)
	/** Where a conversation's unread messages start: after the reader's mark. */
	const unreadFrom = (c: Conversation, list: ReadonlyArray<ChannelMessage>) => {
		const mark = state.lastRead[c.id] ?? null
		return mark === null ? 0 : list.findLastIndex((m) => m.id === mark) + 1
	}
	const isUnread = (m: ChannelMessage) => m.actor.id !== me.id && m.deleted !== true
	const unreadIn = (c: Conversation) => {
		const list = state.messages[c.id] ?? []
		return list.slice(unreadFrom(c, list)).filter(isUnread)
	}
	/** Whether a conversation has anything unread, read from the newest back so a long one stops early. */
	const hasUnread = (c: Conversation) => {
		const list = state.messages[c.id] ?? []
		const from = unreadFrom(c, list)
		for (let i = list.length - 1; i >= from; i--) if (isUnread(list[i]!)) return true
		return false
	}
	const inUnreads = (c: Conversation | undefined): c is Conversation =>
		c !== undefined && c.archived !== true && c.members.includes(me.id) && !state.muted.includes(c.id)
	/** What's new, a group per conversation in the sidebar's order: the Unreads page, and its count in the sidebar. */
	const unreadGroups = (): ReadonlyArray<UnreadGroup> => state.sections.flatMap((section) => section.rows).flatMap((id) => {
		const c = state.conversations.find((x) => x.id === id)
		if (!inUnreads(c)) return []
		const unread = unreadIn(c)
		return unread.length === 0 ? [] : [{ conversation: c, messages: unread.map((m) => view(m, c.id)) }]
	})
	/** The threads the reader follows in conversations they're in, newest reply first. */
	const followedThreads = (): ReadonlyArray<ThreadSummary> => state.conversations
		.filter((c) => c.members.includes(me.id))
		.flatMap((c) => parentsIn(c.id).flatMap((p): ReadonlyArray<ThreadSummary> => {
			const replies = state.threads[p.id]!
			const last = replies.at(-1)
			if (last === undefined || !followsThread({ starter: p.actor.id, repliers: replies.map((r) => r.actor.id) }, me.id, state.followed[p.id])) return []
			const mark = state.threadRead[p.id]
			const from = mark === undefined ? 0 : replies.findLastIndex((r) => r.id === mark) + 1
			const unread = replies.slice(from).filter((r) => r.actor.id !== me.id && r.deleted !== true).length
			const people = [...new Map(replies.toReversed().map((r) => [r.actor.id, r.actor] as const)).values()]
			return [{ conversation: c, parent: view(p), replies: replies.length, unread, last: view(last), people }]
		}))
		.sort((a, b) => Date.parse(b.last.at) - Date.parse(a.last.at))
	// paused by hand, or in quiet hours: do not disturb; then away; then here
	const myPresence = (now: string) => (state.pausedUntil !== null || isQuiet(state.prefs.quiet, now, me.timeZone) ? "dnd" as const : state.away ? "away" as const : "active" as const)
	// A post changes one conversation, so the sidebar keeps every other row as it was. A row is made again
	// when anything it reads changes; state is never changed in place, so comparing references is enough.
	const rowsKept = new Map<string, { readonly inputs: ReadonlyArray<unknown>; readonly row: SidebarRow }>()
	const rowOf = (c: Conversation): SidebarRow => {
		const inputs = [c, state.messages[c.id], state.lastRead[c.id], state.prefs.keywords, state.people, state.call, state.muted, state.drafts[c.id]]
		const kept = rowsKept.get(c.id)
		if (kept !== undefined && kept.inputs.every((input, i) => input === inputs[i])) return kept.row
		const row = makeRow(c)
		rowsKept.set(c.id, { inputs, row })
		return row
	}
	const makeRow = (c: Conversation): SidebarRow => {
		const list = state.messages[c.id] ?? []
		const unread = hasUnread(c)
		const last = list.findLast((m) => m.deleted !== true && m.ephemeral !== true)
		const said = last === undefined ? "" : plain(last.body || last.card?.title || (last.attachments?.length ? `Sent ${last.attachments.length === 1 ? "a file" : `${last.attachments.length} files`}` : ""))
		const direct = isDirect(c) && c.kind !== "app"
		const other = state.people.find((p) => p.id === (seed.dmPerson[c.id] ?? c.members.find((m) => m !== me.id)))
		// a direct conversation counts every unread message; any other, the ones that call the reader, kept by calledIn
		const from = unread ? unreadFrom(c, list) : list.length
		const count = !unread ? 0 : direct ? list.slice(from).filter(isUnread).length : calledIn(c.id, list, state.prefs.keywords).filter(([i, x]) => i >= from && !x.reacted).length
		return {
			id: c.id,
			name: c.name,
			kind: c.kind,
			href: conversationHref(c.id),
			...(unread ? { unread: true } : {}),
			...(count > 0 ? { mentions: count } : {}),
			...(state.muted.includes(c.id) ? { muted: true } : {}),
			...(c.kind === "dm" && other !== undefined && state.call?.participants.some((p) => p.id === other.id) === true ? { inCall: true } : {}),
			...(c.kind === "dm" && other !== undefined ? { presence: other.presence, ...(other.status === undefined ? {} : { status: other.status.emoji }) } : {}),
			...((state.drafts[c.id] ?? "").trim() !== "" ? { draft: true } : {}),
			...(state.call !== null && state.call.conversation === c.id && state.call.participants.length > 0 ? { live: state.call.participants.length } : {}),
			...(last === undefined || said === "" ? {} : { preview: clip(last.actor.id === me.id ? `You: ${said}` : c.kind === "group" ? `${last.actor.name.split(" ")[0]}: ${said}` : said, 120), at: last.at }),
			...(c.kind === "group" ? { people: c.members.filter((m) => m !== me.id).flatMap((id) => state.people.filter((p) => p.id === id).map((p) => ({ id: p.id, name: p.name }))) } : {}),
		}
	}

	// Activity is read after every post. What calls the reader in each list is kept and only new messages are read.
	type Called = { readonly m: ChannelMessage; readonly keyword: string | null; readonly reacted: boolean }
	const calledIn = scanner((m: ChannelMessage): Called | null => {
		if (m.actor.id === me.id) return (m.reactions ?? []).some((r) => (r.names ?? []).some((name) => name !== me.name)) ? { m, keyword: null, reacted: true } : null
		if (m.deleted === true) return null
		const mention = mentions(m.body, me)
		const keyword = mention ? null : keywordIn(m.body, state.prefs.keywords)
		return mention || keyword !== null ? { m, keyword, reacted: false } : null
	})
	const activityOf = (): ReadonlyArray<ActivityItem> => {
		const items: Array<ActivityItem> = []
		const keywords = state.prefs.keywords
		for (const c of state.conversations.filter((x) => x.members.includes(me.id))) {
			const label = c.kind === "public" || c.kind === "private" ? `#${c.name}` : c.name
			const list = state.messages[c.id] ?? []
			const parents = parentsIn(c.id)
			const called = [...calledIn(c.id, list, keywords).map(([, x]) => ({ ...x, parent: undefined as string | undefined })),
				...parents.flatMap((p) => calledIn(`thread:${p.id}`, state.threads[p.id]!, keywords).map(([, x]) => ({ ...x, parent: p.id as string | undefined })))]
			for (const { m, parent, keyword, reacted } of called) {
				if (!reacted) {
					const id = `mention:${m.id}`
					items.push({ id, kind: "mention", actor: m.actor, context: label, snippet: m.body, at: m.at, unread: !state.activityRead.includes(id),
						href: messageHref(c.id, m.id, parent), ...(keyword === null ? {} : { keyword }) })
					continue
				}
				// one row per message reacted to: "Mira Patel and 2 others reacted 👀 💯", not a row per person
				const who = (m.reactions ?? []).flatMap((r) => (r.names ?? []).filter((name) => name !== me.name).map((name) => ({ emoji: r.emoji, who: personByName(name) })))
					.filter((r) => r.who !== undefined)
				const people = [...new Map(who.map((r) => [r.who!.id, r.who!])).values()]
				const first = people[0]
				if (first === undefined) continue
				const id = `reaction:${m.id}`
				items.push({ id, kind: "reaction", actor: { id: first.id, name: first.name, kind: first.kind }, emoji: [...new Set(who.map((r) => r.emoji))].join(" "),
					...(people.length > 1 ? { others: people.length - 1 } : {}), context: label, snippet: m.body,
					at: new Date(Date.parse(m.at) + 7 * 60_000).toISOString(), unread: !state.activityRead.includes(id), href: messageHref(c.id, m.id) })
			}
			for (const p of parents) {
				const replies = state.threads[p.id]!
				if (!followsThread({ starter: p.actor.id, repliers: replies.map((r) => r.actor.id) }, me.id, state.followed[p.id])) continue
				const lastMine = replies.findLastIndex((r) => r.actor.id === me.id)
				const after = replies.slice(lastMine + 1).filter((r) => r.actor.id !== me.id && !mentions(r.body, me))
				const last = after.at(-1)
				if (last === undefined) continue
				const mark = state.threadRead[p.id]
				const readUpTo = mark === undefined ? -1 : replies.findLastIndex((r) => r.id === mark)
				const others = new Set(after.map((r) => r.actor.id))
				items.push({ id: `thread:${p.id}`, kind: "thread", actor: last.actor, others: others.size - 1, context: label, snippet: last.body, at: last.at,
					unread: replies.findIndex((r) => r.id === last.id) > readUpTo, href: threadHref(c.id, p.id) })
			}
		}
		return items
	}

	const findMessage = (id: string): { readonly where: "messages" | "threads"; readonly key: string; readonly message: ChannelMessage } | undefined => {
		for (const [key, list] of Object.entries(state.messages)) {
			const message = list.find((m) => m.id === id)
			if (message !== undefined) return { where: "messages", key, message }
		}
		for (const [key, list] of Object.entries(state.threads)) {
			const message = list.find((m) => m.id === id)
			if (message !== undefined) return { where: "threads", key, message }
		}
		return undefined
	}
	const mapMessage = (id: string, f: (m: ChannelMessage) => ChannelMessage) => update((s) => ({
		...s,
		messages: Object.fromEntries(Object.entries(s.messages).map(([k, list]) => [k, list.map((m) => (m.id === id ? f(m) : m))])),
		threads: Object.fromEntries(Object.entries(s.threads).map(([k, list]) => [k, list.map((m) => (m.id === id ? f(m) : m))])),
	}))
	const flowsNow = () => state.flows ?? workflows
	/**
	 * Runs a workflow's steps from where it stands: a message posts, an app or AI step gives its
	 * variable, and a form stops it until the reader answers. The sample's app files an issue and its
	 * AI writes a short summary.
	 */
	const advance = (id: string, at: string, announce = false): Effect.Effect<void> => Effect.gen(function* () {
		for (;;) {
			const run = (state.runs ?? []).find((r) => r.id === id)
			const flow = run === undefined ? undefined : flowsNow().find((w) => w.id === run.workflow)
			if (run === undefined || flow === undefined || run.stage !== "running") return
			const step = flow.steps[run.next]
			const set = (change: Partial<StoredRun>) => update((s) => ({ ...s, runs: (s.runs ?? []).map((r) => (r.id === id ? { ...r, ...change } : r)) }))
			if (step === undefined) return yield* set({ stage: "succeeded", step: flow.steps.length, note: "Finished" })
			if (step._tag === "Form") return yield* set({ stage: "waiting", step: run.next + 1, note: `Waiting for ${run.starterName} to fill out ${step.title}` })
			if (step._tag === "Message") {
				const where = step.to === "trigger" || step.to === "starter" ? run.conversation : step.to
				const body = fillVariables(step.text, run.vars).replaceAll(/ {2,}/gu, " ").replaceAll(/ +\n/gu, "\n").trim()
				const actor: Actor = { id: `workflow-${flow.id}`, name: flow.name, kind: "routine" }
				yield* append(where, { id: `${id}-${run.next}`, actor, at, body })
				// a run its trigger started, not the reader's own command, shows up as it posts
				if (announce) yield* tell({ _tag: "Posted", conversation: where, message: `${id}-${run.next}`, parent: null, actor })
				yield* set({ next: run.next + 1, step: run.next + 1 })
				continue
			}
			const value = step._tag === "App" ? (step.app === "Issue tracker" ? `ISS-${300 + (state.runs ?? []).length}` : fillVariables(step.input["title"] ?? step.input["text"] ?? step.action, run.vars)) : "Two deploys shipped, one rollback on Tuesday, the queue migration is next."
			yield* set({ next: run.next + 1, step: run.next + 1, vars: { ...run.vars, [step.as]: value } })
		}
	})
	/** a published workflow's run for its trigger: someone joined, a reaction, the schedule */
	const fire = Effect.fnUntraced(function* (flow: ChatWorkflow, conversation: string, starterName: string, vars: Readonly<Record<string, string>>, at: string) {
		const id = `run-${flow.id}-${Date.parse(at).toString(36)}-${(state.runs ?? []).length}`
		const run: StoredRun = { id, workflow: flow.id, starterName, conversation, stage: "running", step: 1, steps: flow.steps.length, note: "", at, next: 0, vars: { "trigger.person": starterName, "trigger.conversation": conversation, ...vars } }
		yield* update((s) => ({ ...s, runs: [...(s.runs ?? []), run], flows: flowsNow().map((w) => (w.id === flow.id ? { ...w, runs: w.runs + 1, lastRunAt: at } : w)) }))
		yield* advance(id, at, true)
	})
	const listening = (trigger: ChatWorkflow["trigger"], conversation: string) =>
		flowsNow().filter((w) => w.stage === "published" && w.trigger === trigger && (w.conversation === "" || w.conversation === conversation))
	const nowIso = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
	/**
	 * The schedules: every few seconds, a published schedule whose time came runs once and is due again
	 * one repeat later. One just turned on, or the sample just started, is due a few seconds out, so
	 * the run shows without waiting a day.
	 */
	const schedules = Effect.forever(Effect.gen(function* () {
		yield* Effect.sleep(Duration.seconds(2))
		const now = yield* sampleClock
		for (const flow of flowsNow().filter((w) => w.stage === "published" && w.trigger === "schedule")) {
			const setNext = (at: number) => update((s) => ({ ...s, flows: flowsNow().map((w) => (w.id === flow.id ? { ...w, nextAt: new Date(at).toISOString() } : w)) }))
			if (flow.nextAt == null) {
				yield* setNext(now + 12_000)
				continue
			}
			if (Date.parse(flow.nextAt) > now) continue
			yield* setNext(now + (flow.every ?? 1_440) * 60_000)
			yield* fire(flow, flow.conversation, flow.ownerName, {}, new Date(now).toISOString())
		}
	}))
	const append = (conversation: string, message: ChannelMessage) => update((s) => ({ ...s, messages: { ...s.messages, [conversation]: [...(s.messages[conversation] ?? []), message] } }))
	const actorOf = (p: Person): Actor => ({ id: p.id, name: p.name, kind: p.kind })
	/** a message's previews are read from the pages it links to: the sample takes a moment */
	const unfurled = (s: State, message: string, to: "waiting" | "removed" | null): State => {
		const { [message]: _, ...rest } = s.unfurls ?? {}
		return { ...s, unfurls: to === null ? rest : { ...rest, [message]: to } }
	}
	const unfurl = Effect.fnUntraced(function* (conversation: string, message: string) {
		yield* update((s) => unfurled(s, message, "waiting"))
		yield* Effect.sleep(Duration.millis(900))
		if (state.unfurls?.[message] !== "waiting") return
		yield* update((s) => unfurled(s, message, null))
		yield* tell({ _tag: "Unfurled", conversation, message })
	})
	/** the other person in a DM types for a moment, then writes back */
	const answer = Effect.fnUntraced(function* (conversation: string, to: string, asked: string, id: string, at: string) {
		const text = seed.replyFor(conversation, to)
		const who = seed.replierOf[conversation]
		if (text === undefined || who === undefined) return
		// away, they come back to answer, and react before they write
		if (state.people.find((p) => p.id === who.id)?.presence !== "active") {
			yield* update((s) => ({ ...s, people: s.people.map((p) => (p.id === who.id ? { ...p, presence: "active" as const } : p)) }))
			yield* tell({ _tag: "PresenceChanged", person: who.id, presence: "active" })
		}
		yield* Effect.sleep(Duration.millis(600))
		yield* mapMessage(asked, (m) => ({ ...m, reactions: othersReaction(m.reactions ?? [], "👀", who.name) }))
		yield* tell({ _tag: "Reacted", conversation, message: asked, actor: actorOf(who), emoji: "👀", on: true })
		yield* tell({ _tag: "Typing", conversation, actor: actorOf(who), on: true })
		yield* Effect.sleep(Duration.millis(1800))
		yield* append(conversation, { id, actor: actorOf(who), at, body: text })
		yield* tell({ _tag: "Typing", conversation, actor: actorOf(who), on: false })
		yield* tell({ _tag: "Posted", conversation, message: id, parent: null, actor: actorOf(who) })
	})
	/** a message as a forward quotes it, with a link back; null when it's gone */
	const forwardOf = (id: string): NonNullable<ChannelMessage["forwarded"]> | null => {
		const found = findMessage(id)
		if (found === undefined || found.message.deleted === true || found.message.ephemeral === true) return null
		const { message: m } = found
		const parent = found.where === "threads" ? found.key : undefined
		const home = parent === undefined ? found.key : Object.entries(state.messages).find(([, list]) => list.some((x) => x.id === parent))?.[0]
		const c = state.conversations.find((x) => x.id === home)
		if (c === undefined) return null
		// a forward of a forward quotes the original
		if (m.forwarded !== undefined && m.body.trim() === "") return m.forwarded
		return { actor: m.actor, at: m.at, where: labelOf(c), body: m.body || m.card?.title || "", href: messageHref(c.id, m.id, parent) }
	}

	// --- what agents read: answers, recaps and the messages they cite ------------------------------------

	type Found = { readonly c: Conversation; readonly m: ChannelMessage; readonly parent?: string | undefined }
	const textOf = (m: ChannelMessage) => plain(m.body || m.card?.title || "")
	const citationOf = ({ c, m, parent }: Found): Citation => ({
		message: m.id, author: m.actor.name, where: labelOf(c), at: m.at,
		href: messageHref(c.id, m.id, parent), snippet: clip(textOf(m), 140),
	})
	/** Every message people wrote, threads included, newest first. */
	const everything = (): ReadonlyArray<Found> => state.conversations
		.flatMap((c) => (state.messages[c.id] ?? []).flatMap((m): ReadonlyArray<Found> => [{ c, m }, ...(state.threads[m.id] ?? []).map((r) => ({ c, m: r, parent: m.id }))]))
		.filter(({ m }) => m.deleted !== true && m.actor.kind === "person")
		.toSorted((a, b) => Date.parse(b.m.at) - Date.parse(a.m.at))
	/** The messages that share the most words with a question. */
	const cited = (question: string, limit: number): ReadonlyArray<Citation> => {
		const terms = termsOf(question)
		if (terms.length === 0) return []
		// a question someone put to an agent is not an answer to cite
		return everything()
			.filter(({ m }) => !/@(Scout|Dispatch)\b/u.test(m.body))
			.map((found) => ({ found, score: terms.filter((t) => textOf(found.m).toLowerCase().includes(t)).length }))
			.filter((s) => s.score > 0)
			.toSorted((a, b) => b.score - a.score)
			.slice(0, limit)
			.map(({ found }) => citationOf(found))
	}
	const answerFor = (text: string, scoped: boolean): SearchAnswer | null => {
		if (scoped || text.trim().split(/\s+/u).length < 2) return null
		const citations = cited(text, 3)
		const known = knownAnswer(text)
		if (citations.length === 0 && known === undefined) return null
		const lead = known ?? `${citations[0]!.author} in ${citations[0]!.where}: “${clip(citations[0]!.snippet, 110)}”`
		return { text: [lead, ...citations.map((_, i) => `[${i + 1}]`)].join(" "), citations }
	}
	const recapOf = (title: string, scope: string, items: ReadonlyArray<Found>): Recap => {
		const citations: Array<Citation> = []
		const cite = (found: Found) => citations.push(citationOf(found))
		// across conversations, each point says where it was said
		const across = new Set(items.map((x) => x.c.id)).size > 1
		const said = ({ c, m }: Found) => `${m.actor.name.split(" ")[0]}${across ? ` in ${labelOf(c)}` : ""}: ${clip(textOf(m), 120)}`
		const decided = items.filter(({ m }) => /\b(set|decided|going with|agreed|ship|locking|done|is live|lifts|green|passed|works)\b/iu.test(textOf(m)))
		const asked = items.filter((x) => textOf(x.m).includes("?") && !decided.includes(x))
		const todo = items.filter((x) => /@\p{L}|\b(can you|please|by (mon|tues|wednes|thurs|fri)day|tomorrow)\b/iu.test(textOf(x.m)) && !decided.includes(x) && !asked.includes(x))
		// the rest, newest first, so a short summary still says what was said
		const rest = items.filter((x) => !decided.includes(x) && !asked.includes(x) && !todo.includes(x))
		const shown = Math.min(3, decided.length) + Math.min(3, asked.length) + Math.min(3, todo.length)
		const points = [
			...decided.slice(-3).map((x) => ({ heading: "Decided", text: said(x), cites: [cite(x)] })),
			...asked.slice(-3).map((x) => ({ heading: "Open question", text: said(x), cites: [cite(x)] })),
			...todo.slice(-3).map((x) => ({ heading: "To do", text: said(x), cites: [cite(x)] })),
			...rest.slice(Math.max(0, rest.length - Math.max(0, 4 - shown))).map((x) => ({ heading: "Also", text: said(x), cites: [cite(x)] })),
		]
		return {
			title, scope, citations,
			points: points.length > 0 ? points : [{ heading: "Quiet", text: "Nothing was decided or asked. It's mostly chat.", cites: [] }],
		}
	}
	const counted = (n: number, one: string, many: string) => `${formatNumber(n, "en-US")} ${n === 1 ? one : many}`
	const scopeOf = (items: ReadonlyArray<Found>, unread: boolean) =>
		`${counted(items.length, unread ? "unread message" : "message", unread ? "unread messages" : "messages")} from ${counted(new Set(items.map((x) => x.m.actor.id)).size, "person", "people")}`
	const recapOfConversation = (c: Conversation): Recap => {
		const unread = unreadIn(c).filter((m) => m.actor.kind === "person")
		const items = (unread.length > 0 ? unread : (state.messages[c.id] ?? []).filter((m) => m.deleted !== true && m.actor.kind === "person").slice(-20)).map((m) => ({ c, m }))
		return recapOf(`Summary of ${labelOf(c)}`, scopeOf(items, unread.length > 0), items)
	}
	/** Moves a waiting message into its conversation, as the reader's. */
	const deliver = (s: State, waiting: ScheduledMessage, at: string): State => {
		const message: ChannelMessage = { id: `${waiting.id}-sent`, actor: actorOf(me), at, body: waiting.body }
		const scheduled = s.scheduled.filter((x) => x.id !== waiting.id)
		return waiting.parent === null
			? { ...s, scheduled, messages: { ...s.messages, [waiting.conversation]: [...(s.messages[waiting.conversation] ?? []), message] } }
			: { ...s, scheduled, threads: { ...s.threads, [waiting.parent]: [...(s.threads[waiting.parent] ?? []), message] } }
	}
	const titleOf = (question: string) => {
		const text = plain(question).replace(/@\p{L}+/gu, "").replace(/^\W*(please\s+)?(add|track|file|create|log)\b\s*(this|a|an)?\s*(to|in|on)?\s*(the)?\s*(list|tracker)?\s*:?/iu, "").trim()
		return clip(text === "" ? "Follow up" : text[0]!.toUpperCase() + text.slice(1), 80)
	}
	/** What an agent says to a message that mentions it, and what it does. */
	const agentReply = (ask: { readonly conversation: string; readonly parent: string | null; readonly agent: string; readonly question: string; readonly at: string }): { readonly body: string; readonly change: (s: State) => State } => {
		const c = state.conversations.find((x) => x.id === ask.conversation)
		const q = ask.question.toLowerCase()
		if (ask.agent === "scout") {
			const known = knownAnswer(ask.question)
			const sources = cited(ask.question.replace(/@\p{L}+/gu, ""), 3).filter((x) => x.message !== ask.parent)
			if (known === undefined && sources.length === 0) return { body: "I couldn't find that in the workspace. Try other words, or ask in #general.", change: (s) => s }
			const lead = known ?? `Here's the closest I found: ${sources[0]!.author} in ${sources[0]!.where} said “${clip(sources[0]!.snippet, 110)}”`
			const links = sources.map((x, i) => `[${i + 1}. ${x.author}, ${x.where}](${x.href})`).join(" · ")
			return { body: sources.length === 0 ? lead : `${lead}\n\nSources: ${links}`, change: (s) => s }
		}
		if (/summar|recap|catch (me )?up|tl;?dr/iu.test(q)) {
			const recap = ask.parent !== null && c !== undefined
				? recapOf("Summary of this thread", "", [...(state.messages[c.id] ?? []).filter((m) => m.id === ask.parent), ...(state.threads[ask.parent] ?? [])].map((m) => ({ c, m, parent: ask.parent ?? undefined })))
				: c === undefined ? undefined : recapOfConversation(c)
			const lines = (recap?.points ?? []).map((p) => `- **${p.heading}.** ${p.text}`)
			return { body: [`**${recap?.title ?? "Summary"}**`, ...lines].join("\n"), change: (s) => s }
		}
		const target = ask.parent ?? undefined
		if (/remind/iu.test(q) && target !== undefined) {
			const when = new Date(Date.parse(ask.at) + 86_400_000)
			when.setHours(9, 0, 0, 0)
			const iso = when.toISOString()
			return {
				body: `I'll remind you about this tomorrow at ${formatTime(when, { locale: "en-US" }, { hour: "numeric", minute: "2-digit" })}. It's in Saved.`,
				change: (s) => ({ ...s, saved: [...s.saved.filter((x) => x !== target), target], reminders: { ...s.reminders, [target]: iso }, done: s.done.filter((x) => x !== target) }),
			}
		}
		const listOwner = c?.id ?? ask.conversation
		const list = state.lists[listOwner] ?? { conversation: listOwner, title: "Tracker", items: [], updatedAt: ask.at }
		const item: ListItem = { id: `${listOwner}-item-${state.posted + list.items.length + 1}`, title: titleOf(ask.question), status: "todo", priority: "p2", owner: me.id, due: null }
		return {
			body: `Added **${item.title}** to the ${list.title} in ${c === undefined ? "this conversation" : labelOf(c)}. It's in the List tab.`,
			change: (s) => ({ ...s, lists: { ...s.lists, [listOwner]: { ...list, items: [...list.items, item], updatedAt: ask.at } } }),
		}
	}
	/**
	 * What the assistant beside a conversation says to a question, and what it offers to do: post
	 * a message, set a reminder, track a follow-up. It reads only what the reader can read here.
	 */
	const askReply = (c: Conversation, parent: string | null, text: string, at: string, n: number): { readonly body: string; readonly offers: ReadonlyArray<{ readonly change: ProposedChange; readonly offer: Offer }> } => {
		const q = text.toLowerCase()
		const where = labelOf(c)
		const target = { id: parent === null ? c.id : `${c.id}/${parent}`, label: parent === null ? where : `Thread in ${where}` }
		const offered = (field: string, label: string, title: string, offer: Offer, reason?: string) => ({
			change: { id: `offer-${n}`, title, target, status: "proposed" as const, change: { _tag: "Suggestion" as const, field, value: { value: label, label }, ...(reason === undefined ? {} : { reason }) } },
			offer,
		})
		const summary = () => {
			const recap = parent !== null
				? recapOf("Summary of this thread", "", [...(state.messages[c.id] ?? []).filter((m) => m.id === parent), ...(state.threads[parent] ?? [])].map((m) => ({ c, m, parent })))
				: recapOfConversation(c)
			return recap.points.map((p) => `- ${p.heading}: ${p.text}`).join("\n")
		}
		if (/\bremind\b/u.test(q)) {
			const message = parent ?? (state.messages[c.id] ?? []).filter((m) => m.deleted !== true).at(-1)?.id
			if (message === undefined) return { body: "There's nothing here yet to remind you about.", offers: [] }
			const when = new Date(Date.parse(at) + 86_400_000)
			when.setHours(9, 0, 0, 0)
			const time = formatTime(when, { locale: "en-US" }, { hour: "numeric", minute: "2-digit" })
			const label = `Tomorrow at ${time}`
			return {
				body: `I can remind you about ${parent === null ? `the latest in ${where}` : "this thread"} tomorrow at ${time}. Confirm and it goes in Saved.`,
				offers: [offered("When", label, parent === null ? `Remind you about ${where}` : "Remind you about this thread", { _tag: "Remind", message, at: when.toISOString() })],
			}
		}
		if (/\b(post|share|send|announce|tell|let .* know)\b/u.test(q)) {
			const quoted = text.match(/[“"]([^”"]+)[”"]/u)?.[1] ?? text.match(/:\s*(.+)$/su)?.[1] ?? text.match(/\bthat\s+(.+)$/isu)?.[1]
			const body = /summar|recap/u.test(q) ? `Summary so far:\n${summary()}` : quoted?.trim()
			if (body === undefined || body === "") return { body: "What should it say? Put the message in quotes, or after a colon.", offers: [] }
			return {
				body: `Here's what I'd post in ${parent === null ? where : "the thread"}. It goes out as you once you confirm.`,
				offers: [offered("Message", body, parent === null ? `Post in ${where}` : "Reply in the thread", { _tag: "Post", conversation: c.id, parent, body })],
			}
		}
		if (/\b(add|track|to-?do|follow[- ]?up)\b/u.test(q)) {
			const list = state.lists[c.id]
			const title = titleOf(text)
			return {
				body: `I'd add this to ${list === undefined ? "a new list" : `the ${list.title}`} in ${where}, assigned to you.`,
				offers: [offered("Item", title, `Add to the ${list?.title ?? "list"}`, { _tag: "Track", conversation: c.id, title })],
			}
		}
		if (/summar|recap|catch (me )?up|tl;?dr|what did i miss|decided/u.test(q)) return { body: summary(), offers: [] }
		const known = knownAnswer(text)
		const sources = cited(text, 3)
		if (known === undefined && sources.length === 0) return { body: `I couldn't find that in ${where} or the rest of the workspace. Try other words.`, offers: [] }
		const lead = known ?? `The closest I found: ${sources[0]!.author} in ${sources[0]!.where} said “${clip(sources[0]!.snippet, 110)}”`
		return { body: sources.length === 0 ? lead : `${lead}\n\nSources: ${sources.map((x, i) => `[${i + 1}. ${x.author}, ${x.where}](${x.href})`).join(" · ")}`, offers: [] }
	}
	/** Does what was confirmed, as the reader; says what it made, to undo it. */
	const doOffer = Effect.fnUntraced(function* (offer: Offer, at: string) {
		switch (offer._tag) {
			case "Post": {
				const id = `asked-${state.posted + 1}`
				yield* service.post({ conversation: offer.conversation, id, body: offer.body, at, ...(offer.parent === null ? {} : { parent: offer.parent }) })
				return id
			}
			case "Remind":
				yield* service.remind({ message: offer.message, at: offer.at })
				return undefined
			case "Track": {
				const list = state.lists[offer.conversation]
				if (list === undefined) yield* service.createTool({ conversation: offer.conversation, tool: "list", at })
				const id = `${offer.conversation}-asked-${state.posted + 1}`
				yield* service.addListItem({ conversation: offer.conversation, item: { id, title: offer.title, status: "todo", priority: "p2", owner: me.id, due: null }, at })
				return id
			}
		}
	})
	const undoOffer = Effect.fnUntraced(function* (offer: Offer, at: string) {
		if (offer._tag === "Post" && offer.made !== undefined) yield* service.remove(offer.made)
		if (offer._tag === "Remind") yield* service.remind({ message: offer.message, at: null })
		if (offer._tag === "Track" && offer.made !== undefined) yield* service.removeListItem({ conversation: offer.conversation, id: offer.made, at })
	})
	/**
	 * The device's say over the camera and the screen. The sample starts with both off, as a browser
	 * or phone does until asked: the first try is refused with what to do, and the reader is taken to
	 * have turned it on, so the next try works. A real app asks the platform instead.
	 */
	const useDevice = Effect.fnUntraced(function* (device: Device) {
		if (!(state.blocked ?? []).includes(device)) return
		yield* update((s) => ({ ...s, blocked: (s.blocked ?? []).filter((d) => d !== device) }))
		return yield* new ChatRefused({ reason: blockedReason[device] })
	})
	/** A one-to-one call goes live: both people in it, the other with their camera as the call began. */
	const connect = (s: State, ring: Ring, at: string, video: boolean): State => {
		const other = s.people.find((p) => p.id === ring.person)
		return {
			...s,
			ring: null,
			call: { conversation: ring.conversation, startedAt: at, participants: [{ id: me.id, name: me.name, ...(video ? { video: true } : {}) }, ...(other === undefined ? [] : [{ id: other.id, name: other.name, ...(ring.video ? { video: true } : {}) }])] },
		}
	}
	/**
	 * The sample's other side of a call: someone free picks up after a few rings, someone away lets it
	 * ring out (and calls back a little later), do not disturb declines. A real backend sends these.
	 */
	const ringOut = Effect.fnUntraced(function* (ring: Ring) {
		yield* Effect.sleep(Duration.seconds(3))
		if (state.ring?.id !== ring.id || state.ring.status !== "ringing") return
		const person = state.people.find((p) => p.id === ring.person)
		const presence = person?.presence ?? "offline"
		if (presence === "active") {
			const at = new Date(yield* sampleClock).toISOString()
			yield* update((s) => connect(s, ring, at, false))
			return yield* tell({ _tag: "CallChanged" })
		}
		if (presence === "dnd") {
			yield* update((s) => ({ ...s, ring: { ...ring, status: "declined" } }))
			return yield* tell({ _tag: "CallChanged" })
		}
		yield* Effect.sleep(Duration.seconds(5))
		if (state.ring?.id !== ring.id || state.ring.status !== "ringing") return
		yield* update((s) => ({ ...s, ring: { ...ring, status: "missed" } }))
		yield* tell({ _tag: "CallChanged" })
		// they saw it, and call back once the reader has put the missed call away
		yield* Effect.sleep(Duration.seconds(8))
		if (state.call !== null && state.call.participants.some((p) => p.id === me.id)) return
		if (state.ring !== null && state.ring !== undefined && state.ring.status === "ringing") return
		const back: Ring = { id: `${ring.id}-back`, direction: "incoming", conversation: ring.conversation, person: ring.person, video: ring.video, status: "ringing", at: new Date(yield* sampleClock).toISOString() }
		yield* update((s) => ({ ...s, ring: back }))
		yield* tell({ _tag: "CallChanged" })
		// unanswered, it rings out as a missed call
		yield* Effect.sleep(Duration.seconds(30))
		if (state.ring?.id !== back.id || state.ring.status !== "ringing") return
		yield* update((s) => ({ ...s, ring: { ...back, status: "missed" } }))
		yield* tell({ _tag: "CallChanged" })
	})
	const mapList = (conversation: string, at: string, f: (items: ReadonlyArray<ListItem>) => ReadonlyArray<ListItem>) => update((s) => {
		const list = s.lists[conversation]
		return list === undefined ? s : { ...s, lists: { ...s.lists, [conversation]: { ...list, items: f(list.items), updatedAt: at } } }
	})

	const remindersRow = "app-reminders"
	/** A due reminder, said by the Reminders app in its own conversation, which opens on the first one. */
	const sayReminder = (s: State, reminder: { readonly id: string; readonly body: string; readonly at: string }): State => {
		const opened = s.conversations.some((c) => c.id === remindersRow)
		const message: ChannelMessage = { id: `${reminder.id}-said`, actor: actorOf(seed.reminderApp), at: reminder.at, body: `Reminder: ${reminder.body}` }
		return {
			...s,
			remindMe: (s.remindMe ?? []).filter((r) => r.id !== reminder.id),
			conversations: opened ? s.conversations : [...s.conversations, { id: remindersRow, name: seed.reminderApp.name, kind: "app", members: [me.id, seed.reminderApp.id], memberCount: 2 }],
			sections: opened ? s.sections : s.sections.map((sec) => (sec.id === "apps" ? { ...sec, rows: [...sec.rows, remindersRow] } : sec)),
			messages: { ...s.messages, [remindersRow]: [...(s.messages[remindersRow] ?? []), message] },
		}
	}
	let reminderCount = 0
	const slashRun = Effect.fnUntraced(function* ({ conversation, command, rest, at }: { readonly conversation: string; readonly command: string; readonly rest: string; readonly at: string }) {
		const c = state.conversations.find((x) => x.id === conversation)
		const channel = c !== undefined && (c.kind === "public" || c.kind === "private") ? c : undefined
		const refuse = (reason: string) => Effect.fail(new ChatRefused({ reason }))
		const needsChannel = () => refuse(`/${command} works in a channel.`)
		const setChannel = (change: Partial<Conversation>) => update((s) => ({ ...s, conversations: s.conversations.map((x) => (x.id === conversation ? { ...x, ...change } : x)) }))
		const now = new Date(at)
		switch (command) {
			case "topic":
			case "purpose": {
				if (channel === undefined) return yield* needsChannel()
				if (rest.length > 250) return yield* refuse("Keep it to 250 characters.")
				yield* setChannel(command === "topic" ? { topic: rest } : { purpose: rest })
				return rest === "" ? `Cleared the ${command}.` : `Set the ${command}.`
			}
			case "rename": {
				if (channel === undefined) return yield* needsChannel()
				if (channel.id === "general") return yield* refuse("#general keeps its name.")
				const name = channelNameOf(rest)
				const problem = name === channel.name ? null : channelNameProblem(name, state.conversations)
				if (problem !== null) return yield* refuse(problem)
				yield* setChannel({ name })
				return `Renamed the channel #${name}.`
			}
			case "invite": {
				if (channel === undefined) return yield* needsChannel()
				const named = state.people.filter((p) => p.kind === "person" && rest.includes(`@${p.name}`))
				if (named.length === 0) return yield* refuse("Name someone to add: /invite @Name")
				const already = named.filter((p) => channel.members.includes(p.id))
				yield* service.addMembers(conversation, named.map((p) => p.id))
				const added = named.filter((p) => !already.includes(p))
				return added.length === 0 ? `${already.map((p) => p.name).join(", ")} ${already.length === 1 ? "is" : "are"} already here.` : `Added ${added.map((p) => p.name).join(", ")} to #${channel.name}.`
			}
			case "join": {
				const name = channelNameOf(rest)
				const target = state.conversations.find((x) => (x.kind === "public" || x.kind === "private") && x.name === name)
				if (target === undefined) return yield* refuse(name === "" ? "Name a channel: /join #channel" : `There's no #${name}.`)
				yield* service.join(target.id)
				return `Joined #${target.name}.`
			}
			case "leave": {
				if (channel === undefined) return yield* needsChannel()
				yield* service.leave(conversation)
				return `Left #${channel.name}.`
			}
			case "status": {
				if (rest === "" || rest === "clear") {
					yield* update((s) => ({ ...s, status: null }))
					return "Cleared your status."
				}
				const emoji = /^(\p{Extended_Pictographic}\uFE0F?)\s*/u.exec(rest)
				yield* update((s) => ({ ...s, status: { emoji: emoji?.[1] ?? "💬", text: rest.slice(emoji?.[0].length ?? 0) } }))
				return "Set your status."
			}
			case "away":
			case "active":
				yield* update((s) => ({ ...s, away: command === "away" }))
				return command === "away" ? "You show as away." : "You show as active."
			case "dnd": {
				if (rest === "off") {
					yield* update((s) => ({ ...s, pausedUntil: null }))
					return "Notifications are back on."
				}
				const when = readWhen(rest === "" ? "in 1 hour" : rest.replace(/^(?:for|until)\s+/u, ""), now) ?? readWhen(`in ${rest.replace(/^for\s+/u, "")}`, now)
				if (when === null || when.at <= now) return yield* refuse("Say for how long: /dnd 30 minutes, /dnd until 5pm")
				yield* update((s) => ({ ...s, pausedUntil: when.at.toISOString() }))
				return `Notifications paused until ${whenLabel({ ...when, hasTime: true }, now)}.`
			}
			case "remind": {
				const reminder = readReminder(rest, now)
				if (reminder === null) return yield* refuse("Say what and when: /remind me to stretch in 20 minutes")
				reminderCount += 1
				const at = reminder.when.at.toISOString()
				yield* update((s) => ({ ...s, remindMe: [...(s.remindMe ?? []), { id: `reminder-${reminderCount}-${Date.parse(at)}`, body: reminder.what, at }] }))
				return `I'll remind you to ${reminder.what}, ${whenLabel(reminder.when, now)}.`
			}
		}
		return yield* refuse(`/${command} isn't a command here.`)
	})

	/**
	 * The huge sample's crowd: three people type and post while the reader looks, every other round all
	 * three in #firehose at once, else the third in its long thread.
	 */
	const crowd = Effect.forever(Effect.gen(function* () {
		const n = state.posted + Object.keys(state.messages).length
		const together = Math.floor(state.posted / hugeTypists.length) % 2 === 0
		for (const [i, who] of hugeTypists.entries()) {
			yield* tell({ _tag: "Typing", conversation: hugeChannelId, actor: who, on: true, ...(i === 2 && !together ? { parent: hugeIds.thread } : {}) })
			yield* Effect.sleep(Duration.millis(700))
		}
		yield* Effect.sleep(Duration.millis(1500))
		for (const [i, who] of hugeTypists.entries()) {
			const id = `fh-live-${n}-${i}`
			const at = new Date(yield* sampleClock).toISOString()
			const reply = i === 2 && !together
			yield* update((s) => reply
				? { ...s, posted: s.posted + 1, threads: { ...s.threads, [hugeIds.thread]: [...(s.threads[hugeIds.thread] ?? []), { id, actor: who, at, body: "Still on it." }] } }
				: { ...s, posted: s.posted + 1, messages: { ...s.messages, [hugeChannelId]: [...(s.messages[hugeChannelId] ?? []), { id, actor: who, at, body: `Update ${n}: shard ${i} drained.` }] } })
			yield* tell({ _tag: "Typing", conversation: hugeChannelId, actor: who, on: false, ...(reply ? { parent: hugeIds.thread } : {}) })
			yield* tell({ _tag: "Posted", conversation: hugeChannelId, message: id, parent: reply ? hugeIds.thread : null, actor: who })
			yield* Effect.sleep(Duration.millis(900))
		}
		yield* Effect.sleep(Duration.seconds(4))
	}))

	const service = Chat.of({
		slash: (run) => roundTrip(slashRun(run)),
		events: Stream.fromPubSub(hub),
		workspace: read(Effect.map(sampleClock, (ms): Workspace => {
			const now = new Date(ms).toISOString()
			const byId = new Map(state.conversations.map((c) => [c.id, c]))
			const sections: ReadonlyArray<SidebarSection> = state.sections.map((s) => ({
				id: s.id, label: s.label, collapsed: s.collapsed,
				rows: s.rows.flatMap((id) => { const c = byId.get(id); return c === undefined || c.archived === true ? [] : [rowOf(c)] }),
			}))
			const rows = sections.flatMap((s) => s.rows)
			const activity = activityOf().filter((i) => i.unread && i.kind !== "reaction").length
			return {
				name: state.name,
				sections,
				unreadsOnly: state.unreadsOnly,
				conversations: state.conversations,
				people: state.people.map((p) => (p.id === me.id ? { ...p, presence: myPresence(now), ...(state.status === null ? {} : { status: state.status }) } : p)),
				dms: rows.filter((r) => r.kind === "dm" || r.kind === "group").reduce((n, r) => n + (r.mentions ?? 0), 0),
				activity,
				call: state.call === null ? null : { ...state.call, said: state.call.chat === undefined ? 0 : (state.threads[state.call.chat] ?? []).length },
				ring: state.ring ?? null,
				// conversations, as the Unreads page counts them
				unreads: state.sections.flatMap((s) => s.rows).filter((id) => { const c = byId.get(id); return inUnreads(c) && hasUnread(c) }).length,
				threads: followedThreads().filter((t) => t.unread > 0).length,
				saved: state.saved.filter((id) => !state.done.includes(id)).length,
				scheduled: state.scheduled.length,
			}
		})),
		conversation: (id, limit, around, after = limit) => read(Effect.gen(function* () {
			const conversation = yield* info(id)
			const list = (state.messages[id] ?? []).filter((m) => !(m.deleted === true && (state.threads[m.id] ?? []).length === 0))
			const linked = around === undefined ? -1 : list.findIndex((m) => m.id === around)
			// a link far back: the messages around it, not everything since
			const end = linked === -1 ? list.length : linked + 1 + after
			if (end < list.length) {
				const window = list.slice(Math.max(0, linked - limit), end)
				return {
					conversation,
					messages: window.map((m) => view(m, id)),
					more: linked > limit,
					later: true,
					translating: state.translating?.includes(id) === true,
					foreign: list.map((m) => seed.translations[m.id]?.from).find((from) => from !== undefined) ?? null,
					lastRead: state.lastRead[id] ?? null,
					readers: readersOf(id, window),
					notify: state.notify[id] ?? "all",
					...pushOf(state, id),
					muted: state.muted.includes(id),
					draft: state.drafts[id] ?? "",
					next: state.posted + 1,
				}
			}
			// back to a linked message, and to where the reader stopped reading so the "New" line shows (up to a limit)
			const mark = state.lastRead[id] ?? null
			const read = mark === null ? -1 : list.findLastIndex((m) => m.id === mark)
			const reach = Math.max(limit, linked === -1 ? 0 : list.length - linked + 10, read === -1 || list.length - read <= limit ? 0 : Math.min(UNREAD_REACH, list.length - read + 10))
			const shown = list.slice(-reach)
			return {
				conversation,
				messages: shown.map((m) => view(m, id)),
				more: list.length > reach,
				translating: state.translating?.includes(id) === true,
				foreign: list.map((m) => seed.translations[m.id]?.from).find((from) => from !== undefined) ?? null,
				lastRead: state.lastRead[id] ?? null,
				readers: readersOf(id, shown),
				notify: state.notify[id] ?? "all",
				...pushOf(state, id),
				muted: state.muted.includes(id),
				draft: state.drafts[id] ?? "",
				next: state.posted + 1,
			}
		})),
		thread: (conversation, parent) => read(Effect.gen(function* () {
			yield* info(conversation)
			const found = (state.messages[conversation] ?? []).find((m) => m.id === parent)
			if (found === undefined) return yield* new ConversationNotFound({ id: `${conversation}/${parent}` })
			const replies = state.threads[parent] ?? []
			return { parent: view(found, conversation), replies: replies.map((r) => view(r, conversation)), following: followsThread({ starter: found.actor.id, repliers: replies.map((r) => r.actor.id) }, me.id, state.followed[parent]) }
		})),
		post: (post) => roundTrip(Effect.gen(function* () {
			if (typeof navigator !== "undefined" && navigator.onLine === false) return yield* new ChatRefused({ reason: "You’re offline. Your message wasn’t sent." })
			const conversation = yield* Effect.mapError(info(post.conversation), () => new ChatRefused({ reason: "That conversation is gone." }))
			if (conversation.archived === true) return yield* new ChatRefused({ reason: `#${conversation.name} is archived.` })
			if (conversation.readOnly === true) return yield* new ChatRefused({ reason: "Only admins can post here." })
			if (!conversation.members.includes(me.id)) return yield* new ChatRefused({ reason: `Join #${conversation.name} to post in it.` })
			const quoted = post.forward === undefined ? undefined : forwardOf(post.forward)
			if (quoted === null) return yield* new ChatRefused({ reason: "That message is gone, so it can’t be forwarded." })
			const message: ChannelMessage = {
				id: post.id, actor: actorOf(me), at: post.at, body: post.body,
				...(quoted === undefined ? {} : { forwarded: quoted }),
				...(post.files === undefined || post.files.length === 0 ? {} : { attachments: post.files.map((f) => ({ ...f })) }),
			}
			yield* update((s) => {
				const threads = post.parent === undefined ? s.threads : { ...s.threads, [post.parent]: [...(s.threads[post.parent] ?? []), message] }
				const parent = post.parent === undefined ? undefined : (s.messages[post.conversation] ?? []).find((m) => m.id === post.parent)
				const inChannel: ReadonlyArray<ChannelMessage> = post.parent === undefined
					? [message]
					: post.broadcast === true && parent !== undefined ? [{ ...message, id: `${message.id}-c`, fromThread: { parent: parent.id, snippet: clip(parent.body || parent.card?.title || "", 80) } }] : []
				const list = [...(s.messages[post.conversation] ?? []), ...inChannel]
				return {
					...s,
					threads,
					messages: { ...s.messages, [post.conversation]: list },
					// writing in a conversation reads it
					lastRead: inChannel.length > 0 ? { ...s.lastRead, [post.conversation]: list.at(-1)!.id } : s.lastRead,
					threadRead: post.parent === undefined ? s.threadRead : { ...s.threadRead, [post.parent]: message.id },
					// replying follows the thread again
					followed: post.parent === undefined || s.followed[post.parent] !== false ? s.followed : { ...s.followed, [post.parent]: true },
					drafts: post.parent === undefined ? { ...s.drafts, [post.conversation]: "" } : s.drafts,
					posted: s.posted + 1,
				}
			})
			// posting never waits for a link's preview: it arrives a moment later, for everyone reading
			if (previewLinks(post.body).length > 0) yield* Effect.forkDetach(unfurl(post.conversation, post.id))
			// in a DM the other person writes back, typing first: the sample's stand-in for real people
			if (post.parent === undefined) yield* Effect.forkDetach(answer(post.conversation, post.body, post.id, `${post.id}-re`, post.at))
		})),
		edit: ({ id, body }) => roundTrip(Effect.gen(function* () {
			const found = findMessage(id)
			if (found === undefined || found.message.actor.id !== me.id) return yield* new ChatRefused({ reason: "You can only edit your own messages." })
			yield* mapMessage(id, (m) => ({ ...m, body, edited: true }))
		})),
		remove: (id) => roundTrip(mapMessage(id, ({ reactions: _, attachments: _a, card: _c, ...m }) => ({ ...m, body: "", deleted: true }))),
		react: ({ message, emoji, on }) => roundTrip(Effect.gen(function* () {
			yield* mapMessage(message, (m) => ({ ...m, reactions: toggleReaction(m.reactions ?? [], emoji, on, me.name) }))
			const found = findMessage(message)
			if (!on || found === undefined || found.where !== "messages") return
			const flows = listening("reaction", found.key).filter((w) => w.emoji === emoji)
			const at = yield* nowIso
			const text = found.message.body.split("\n")[0]?.trim().slice(0, 80) ?? ""
			for (const flow of flows) yield* fire(flow, found.key, me.name, { "trigger.emoji": emoji, "trigger.message": text }, at)
		})),
		pin: ({ message, on }) => roundTrip(mapMessage(message, ({ pinned: _, ...m }) => (on ? { ...m, pinned: true } : m))),
		save: ({ message, on }) => roundTrip(update((s) => ({ ...s, saved: on ? [...s.saved.filter((x) => x !== message), message] : s.saved.filter((x) => x !== message) }))),
		markRead: ({ conversation, message }) => roundTrip(update((s) => {
			const last = message ?? (s.messages[conversation] ?? []).at(-1)?.id ?? null
			return s.lastRead[conversation] === last ? s : { ...s, lastRead: { ...s.lastRead, [conversation]: last } }
		})),
		markUnread: ({ conversation, message }) => roundTrip(update((s) => {
			const list = s.messages[conversation] ?? []
			const at = list.findIndex((m) => m.id === message)
			return at < 0 ? s : { ...s, lastRead: { ...s.lastRead, [conversation]: at === 0 ? null : list[at - 1]!.id } }
		})),
		followThread: ({ parent, on }) => roundTrip(update((s) => ({ ...s, followed: { ...s.followed, [parent]: on } }))),
		markThreadRead: ({ parent }) => roundTrip(update((s) => {
			const last = (s.threads[parent] ?? []).at(-1)?.id
			return last === undefined || s.threadRead[parent] === last ? s : { ...s, threadRead: { ...s.threadRead, [parent]: last } }
		})),
		setNotify: ({ conversation, level }) => roundTrip(update((s) => ({ ...s, notify: { ...s.notify, [conversation]: level } }))),
		setPush: ({ conversation, level }) => roundTrip(update((s) => {
			const rest = Object.fromEntries(Object.entries(s.push ?? {}).filter(([id]) => id !== conversation))
			return { ...s, push: level === null ? rest : { ...rest, [conversation]: level } }
		})),
		setMuted: ({ conversation, muted }) => roundTrip(update((s) => ({ ...s, muted: muted ? [...s.muted.filter((m) => m !== conversation), conversation] : s.muted.filter((m) => m !== conversation) }))),
		moveRow: ({ row, section, index }) => roundTrip(update((s) => {
			const without = s.sections.map((x) => ({ ...x, rows: x.rows.filter((r) => r !== row) }))
			return { ...s, sections: without.map((x) => x.id !== section ? x : { ...x, rows: [...x.rows.slice(0, index), row, ...x.rows.slice(index)] }) }
		})),
		toggleSection: ({ section, collapsed }) => roundTrip(update((s) => ({ ...s, sections: s.sections.map((x) => (x.id === section ? { ...x, collapsed } : x)) }))),
		setUnreadsOnly: (on) => roundTrip(update((s) => ({ ...s, unreadsOnly: on }))),
		// drafts save without a delay: they're written as the reader types
		draft: (conversation) => read(Effect.sync(() => state.drafts[conversation] ?? "")),
		saveDraft: ({ conversation, text }) => update((s) => ((s.drafts[conversation] ?? "") === text ? s : { ...s, drafts: { ...s.drafts, [conversation]: text } })),
		me: read(Effect.map(sampleClock, (ms): Me => {
			const now = new Date(ms).toISOString()
			return {
				person: { ...me, presence: myPresence(now), ...(state.status === null ? {} : { status: state.status }) },
				away: state.away,
				pausedUntil: state.pausedUntil,
				prefs: state.prefs,
			}
		})),
		setStatus: (status) => roundTrip(update((s) => ({ ...s, status }))),
		setAway: (away) => roundTrip(update((s) => ({ ...s, away }))),
		pause: (until) => roundTrip(update((s) => ({ ...s, pausedUntil: until }))),
		setPrefs: (prefs) => roundTrip(update((s) => ({ ...s, prefs }))),
		activity: read(Effect.sync(() => ({ items: activityOf() }))),
		markActivityRead: (ids) => roundTrip(update((s) => {
			const threads = ids.filter((id) => id.startsWith("thread:")).map((id) => id.slice("thread:".length))
			const threadRead = { ...s.threadRead }
			for (const parent of threads) {
				const last = (s.threads[parent] ?? []).at(-1)?.id
				if (last !== undefined) threadRead[parent] = last
			}
			return { ...s, threadRead, activityRead: [...new Set([...s.activityRead, ...ids.filter((id) => !id.startsWith("thread:"))])] }
		})),
		search: (query) => read(Effect.sync((): SearchResults => {
			const { text, scopes } = parseSearchQuery(query)
			const q = text.toLowerCase()
			const terms = termsOf(text)
			const from = (scopes["from:"] ?? []).map((v) => v.replace(/^@/u, "").toLowerCase())
			const where = (scopes["in:"] ?? []).map((v) => v.replace(/^#/u, "").toLowerCase())
			const has = scopes["has:"] ?? []
			const byFrom = (a: Actor) => from.length === 0 || from.some((f) => a.id === f || a.name.toLowerCase().includes(f))
			const inConv = (c: Conversation) => where.length === 0 || where.some((w) => c.id === w || c.name.toLowerCase() === w)
			const label = (c: Conversation) => (c.kind === "public" || c.kind === "private" ? `#${c.name}` : c.name)
			const results: Array<SearchResult & { readonly at: number }> = []
			const files: Array<SearchResult> = []
			const scoped = from.length > 0 || where.length > 0 || has.length > 0
			for (const c of state.conversations) {
				if (!inConv(c)) continue
				const all = [...(state.messages[c.id] ?? []).map((m) => ({ m, parent: undefined as string | undefined })),
					...(state.messages[c.id] ?? []).flatMap((p) => (state.threads[p.id] ?? []).map((m) => ({ m, parent: p.id as string | undefined })))]
				for (const { m, parent } of all) {
					if (m.deleted === true || !byFrom(m.actor)) continue
					const words = `${m.body} ${m.card?.title ?? ""}`.toLowerCase()
					// the phrase, or for a question, two of its words: "when does the embargo lift" finds "embargo lifts"
					const hit = q === "" ? scoped : words.includes(q) || (terms.length >= 2 && terms.filter((t) => words.includes(t)).length >= 2)
					if (has.includes("file") && (m.attachments ?? []).length === 0) continue
					if (has.includes("link") && firstLink(m.body) === undefined) continue
					const href = messageHref(c.id, m.id, parent)
					if (hit) {
						results.push({ at: Date.parse(m.at), id: `message:${m.id}`, title: `${m.actor.name} in ${label(c)}`, snippet: m.body || m.card?.title || "", source: "Messages",
							meta: formatTime(m.at, { locale: "en-US" }, { month: "short", day: "numeric" }), href })
					}
					for (const f of m.attachments ?? []) {
						if (q === "" ? scoped : f.name.toLowerCase().includes(q) || hit) {
							files.push({ id: `file:${m.id}:${f.id}`, title: f.name, path: `${m.actor.name} in ${label(c)}`, source: "Files", href })
						}
					}
				}
			}
			const channels: ReadonlyArray<SearchResult> = q === "" || scoped ? [] : state.conversations
				.filter((c) => (c.kind === "public" || c.kind === "private") && c.name.toLowerCase().includes(q))
				.map((c) => ({ id: `channel:${c.id}`, title: `#${c.name}`, snippet: c.topic, source: "Channels", meta: `${c.memberCount} members`, href: conversationHref(c.id) }))
			const people: ReadonlyArray<SearchResult> = q === "" || scoped ? [] : state.people
				.filter((p) => p.kind === "person" && p.name.toLowerCase().includes(q))
				.map((p) => {
					const dm = state.conversations.find((c) => c.kind === "dm" && c.members.includes(p.id) && c.members.includes(me.id) && p.id !== me.id)
					return { id: `person:${p.id}`, title: p.name, snippet: p.title, source: "People", href: dm === undefined ? dmsHref() : conversationHref(dm.id) }
				})
			const messages = results.sort((a, b) => b.at - a.at).slice(0, 30).map(({ at: _, ...r }) => r)
			const all = [...messages, ...files.slice(0, 10), ...channels, ...people]
			return { results: all, total: results.length + files.length + channels.length + people.length, answer: answerFor(text, scoped) }
		})),
		join: (id) => roundTrip(Effect.gen(function* () {
			const c = state.conversations.find((x) => x.id === id)
			if (c === undefined || c.kind !== "public") return yield* new ChatRefused({ reason: "Only invited people can join that channel." })
			if (c.members.includes(me.id)) return
			yield* update((s) => ({
				...s,
				conversations: s.conversations.map((x) => (x.id === id ? { ...x, members: [...x.members, me.id], memberCount: x.memberCount + 1 } : x)),
				sections: s.sections.map((sec) => (sec.id === "channels" && !s.sections.some((o) => o.rows.includes(id)) ? { ...sec, rows: [...sec.rows, id] } : sec)),
			}))
			const at = yield* nowIso
			for (const flow of listening("joined", id)) yield* fire(flow, id, me.name, {}, at)
		})),
		leave: (id) => roundTrip(Effect.gen(function* () {
			const c = state.conversations.find((x) => x.id === id)
			if (c === undefined || (c.kind !== "public" && c.kind !== "private") || !c.members.includes(me.id)) return
			if (id === "general") return yield* new ChatRefused({ reason: "Everyone is in #general." })
			yield* update((s) => ({
				...s,
				conversations: s.conversations
					.map((x) => (x.id === id ? { ...x, members: x.members.filter((m) => m !== me.id), memberCount: Math.max(0, x.memberCount - 1) } : x))
					// a private channel the reader left is gone from their view
					.filter((x) => !(x.id === id && x.kind === "private")),
				sections: s.sections.map((sec) => ({ ...sec, rows: sec.rows.filter((r) => r !== id) })),
			}))
		})),
		openDm: (picked) => roundTrip(Effect.gen(function* () {
			const others = [...new Set(picked)].filter((p) => p !== me.id && state.people.some((x) => x.id === p && x.kind === "person"))
			if (others.length === 0) return yield* new ChatRefused({ reason: "Pick at least one person." })
			if (others.length > 8) return yield* new ChatRefused({ reason: "A group DM holds up to 9 people. Make a channel instead." })
			const found = existingDm(state.conversations, me.id, others)
			if (found !== undefined) return found.id
			const kind = others.length === 1 ? "dm" as const : "group" as const
			const names = others.map((p) => state.people.find((x) => x.id === p)!.name)
			const id = kind === "dm" ? `dm-${others[0]}` : `group-${[...others].sort().join("-")}`
			const dm: Conversation = { id, name: kind === "dm" ? names[0]! : names.join(", "), kind, members: [me.id, ...others], memberCount: others.length + 1 }
			yield* update((s) => ({
				...s,
				conversations: [...s.conversations, dm],
				messages: { ...s.messages, [id]: [] },
				sections: s.sections.map((sec) => (sec.id === "dms" ? { ...sec, rows: [id, ...sec.rows] } : sec)),
			}))
			return id
		})),
		addMembers: (id, people) => roundTrip(Effect.gen(function* () {
			const c = state.conversations.find((x) => x.id === id)
			if (c === undefined || (c.kind !== "public" && c.kind !== "private")) return yield* new ChatRefused({ reason: "Only channels take new members." })
			if (id === "general") return yield* new ChatRefused({ reason: "Everyone is in #general." })
			if (!c.members.includes(me.id)) return yield* new ChatRefused({ reason: `Join #${c.name} to add people.` })
			const added = people.filter((p) => !c.members.includes(p) && state.people.some((x) => x.id === p && x.kind === "person"))
			if (added.length === 0) return
			yield* update((s) => ({
				...s,
				conversations: s.conversations.map((x) => (x.id === id ? { ...x, members: [...x.members, ...added], memberCount: x.memberCount + added.length } : x)),
			}))
			const at = yield* nowIso
			for (const person of added) {
				const name = state.people.find((p) => p.id === person)?.name ?? person
				for (const flow of listening("joined", id)) yield* fire(flow, id, name, {}, at)
			}
		})),
		changeChannel: (id, change) => roundTrip(Effect.gen(function* () {
			const c = state.conversations.find((x) => x.id === id)
			if (c === undefined || !canManageChannel(c, me.id)) return yield* new ChatRefused({ reason: "Join the channel to change it." })
			const set = (f: (c: Conversation) => Conversation) => update((s) => ({ ...s, conversations: s.conversations.map((x) => (x.id === id ? f(x) : x)) }))
			if (change._tag === "Edit") {
				const name = channelNameOf(change.name)
				if (id === "general" && name !== c.name) return yield* new ChatRefused({ reason: "#general keeps its name." })
				const problem = name === c.name ? null : channelNameProblem(name, state.conversations)
				if (problem !== null) return yield* new ChatRefused({ reason: problem })
				const topic = change.topic.trim()
				const purpose = change.purpose.trim()
				if (topic.length > 250 || purpose.length > 250) return yield* new ChatRefused({ reason: "Keep the topic and purpose to 250 characters each." })
				return yield* set(({ topic: _, purpose: __, ...rest }) => ({ ...rest, name, ...(topic === "" ? {} : { topic }), ...(purpose === "" ? {} : { purpose }) }))
			}
			if (id === "general") return yield* new ChatRefused({ reason: "#general stays: everyone is in it." })
			if (change._tag === "Archive") {
				yield* set(({ archived: _, ...rest }) => (change.archived ? { ...rest, archived: true } : rest))
				// an archived channel holds no huddle: one going on in it ends
				if (change.archived) yield* update((s) => (s.call?.conversation === id ? { ...s, call: null } : s))
				// back in the sidebar where it was, or under Channels
				return yield* update((s) => (change.archived || s.sections.some((sec) => sec.rows.includes(id)) ? s
					: { ...s, sections: s.sections.map((sec) => (sec.id === "channels" ? { ...sec, rows: [...sec.rows, id] } : sec)) }))
			}
			const gone = new Set((state.messages[id] ?? []).map((m) => m.id))
			yield* update((s) => ({
				...s,
				conversations: s.conversations.filter((x) => x.id !== id),
				messages: Object.fromEntries(Object.entries(s.messages).filter(([k]) => k !== id)),
				threads: Object.fromEntries(Object.entries(s.threads).filter(([k]) => !gone.has(k))),
				sections: s.sections.map((sec) => ({ ...sec, rows: sec.rows.filter((r) => r !== id) })),
				call: s.call?.conversation === id ? null : s.call,
			}))
		})),
		createChannel: ({ name, private: closed, topic }) => roundTrip(Effect.gen(function* () {
			const clean = channelNameOf(name)
			const problem = channelNameProblem(clean, state.conversations)
			if (problem !== null) return yield* new ChatRefused({ reason: problem })
			const id = state.conversations.some((c) => c.id === clean) ? `${clean}-${state.conversations.length}` : clean
			const channel: Conversation = { id, name: clean, kind: closed ? "private" : "public", ...(topic.trim() === "" ? {} : { topic: topic.trim() }), members: [me.id], memberCount: 1 }
			yield* update((s) => ({
				...s,
				conversations: [...s.conversations, channel],
				messages: { ...s.messages, [id]: [] },
				sections: s.sections.map((sec) => (sec.id === "channels" ? { ...sec, rows: [...sec.rows, id] } : sec)),
			}))
			return id
		})),
		joinCall: (conversation, at) => roundTrip(update((s) => {
			const joined = (call: CallState) => ({ ...call, participants: [...call.participants.filter((p) => p.id !== me.id), { id: me.id, name: me.name }], invited: (call.invited ?? []).filter((id) => id !== me.id) })
			if (s.call !== null && s.call.conversation === conversation) return { ...s, call: joined(s.call) }
			// nobody starts a huddle in an archived channel
			if (s.conversations.some((c) => c.id === conversation && c.archived === true)) return s
			// a new huddle posts its start, and that message's thread is the huddle's chat
			const chat = `huddle-${s.posted}`
			const started = { id: chat, actor: actorOf(me), at, body: "Started a huddle" }
			return {
				...s,
				posted: s.posted + 1,
				messages: { ...s.messages, [conversation]: [...(s.messages[conversation] ?? []), started] },
				call: joined({ conversation, startedAt: at, participants: [], chat }),
			}
		})),
		callPerson: ({ conversation, video, at }) => roundTrip(Effect.gen(function* () {
			const c = state.conversations.find((x) => x.id === conversation)
			const other = c?.kind === "dm" ? state.people.find((p) => p.id !== me.id && c.members.includes(p.id)) : undefined
			if (c === undefined || other === undefined || other.kind !== "person") return yield* new ChatRefused({ reason: "Calls are between two people." })
			if (state.call !== null && state.call.participants.some((p) => p.id === me.id)) return yield* new ChatRefused({ reason: "Leave the call you're in first." })
			if (state.ring?.status === "ringing") return yield* new ChatRefused({ reason: "A call is already ringing." })
			const busy = state.call !== null && state.call.participants.some((p) => p.id === other.id)
			if (video && (yield* Effect.exit(useDevice("camera")))._tag === "Failure") {
				return yield* update((s) => ({ ...s, posted: s.posted + 1, ring: { id: `ring-${s.posted + 1}`, direction: "outgoing", conversation, person: other.id, video, status: "failed", reason: blockedReason.camera, at } }))
			}
			const ring: Ring = { id: `ring-${state.posted + 1}`, direction: "outgoing", conversation, person: other.id, video, status: busy ? "busy" : "ringing", at }
			yield* update((s) => ({ ...s, posted: s.posted + 1, ring }))
			if (!busy) yield* Effect.forkDetach(ringOut(ring))
		})),
		answerRing: ({ accept, video, at }) => roundTrip(Effect.gen(function* () {
			const ring = state.ring
			if (ring === null || ring === undefined || ring.direction !== "incoming" || ring.status !== "ringing") return yield* new ChatRefused({ reason: "That call already ended." })
			if (!accept) return yield* update((s) => ({ ...s, ring: null }))
			yield* update((s) => connect({ ...s, call: s.call !== null && s.call.participants.some((p) => p.id === me.id) ? null : s.call }, ring, at, video))
		})),
		endRing: roundTrip(update((s) => ({ ...s, ring: null }))),
		useDevice: (device) => roundTrip(useDevice(device)),
		inviteToCall: (people) => roundTrip(Effect.gen(function* () {
			const call = state.call
			if (call === null) return yield* new ChatRefused({ reason: "There's no huddle to invite them to." })
			const fresh = people.filter((id) => state.people.some((p) => p.id === id) && !call.participants.some((p) => p.id === id) && !(call.invited ?? []).includes(id))
			if (fresh.length === 0) return yield* new ChatRefused({ reason: "They're already in the huddle." })
			yield* update((s) => (s.call === null ? s : { ...s, call: { ...s.call, invited: [...(s.call.invited ?? []), ...fresh] } }))
		})),
		leaveCall: roundTrip(update((s) => {
			if (s.call === null) return s
			const participants = s.call.participants.filter((p) => p.id !== me.id)
			// a call between two people ends when one hangs up
			const direct = s.conversations.find((c) => c.id === s.call!.conversation)?.kind === "dm"
			return { ...s, call: participants.length === 0 || direct ? null : { ...s.call, participants } }
		})),
		translate: ({ conversation, on }) => roundTrip(update((s) => ({
			...s,
			translating: on ? [...(s.translating ?? []).filter((x) => x !== conversation), conversation] : (s.translating ?? []).filter((x) => x !== conversation),
			// turning it off forgets which messages showed as written
			...(on ? {} : { originals: (s.originals ?? []).filter((id) => !(s.messages[conversation] ?? []).some((m) => m.id === id)) }),
		}))),
		act: ({ message, action, at }) => roundTrip(Effect.gen(function* () {
			const found = findMessage(message)
			if (found === undefined) return
			if (action === "show-original" || action === "show-translation") {
				yield* update((s) => ({ ...s, originals: action === "show-original" ? [...(s.originals ?? []).filter((x) => x !== message), message] : (s.originals ?? []).filter((x) => x !== message) }))
				return
			}
			if (action === removePreviewAction) {
				// only the author takes a preview away, and it stays away: an edit doesn't bring it back
				if (found.message.actor.id !== me.id) return
				yield* update((s) => unfurled(s, message, "removed"))
				return
			}
			if (action === "retry-deploy") {
				yield* append(found.key, { id: `${message}-retry-${state.posted}`, actor: actorOf(seed.ci), at, body: "",
					card: { title: "Deploy #483 to staging passed", tone: "success", fields: [{ label: "Step", value: "migrate, then release" }, { label: "Took", value: "3m 02s" }] } })
				yield* update((s) => ({ ...s, posted: s.posted + 1 }))
				return
			}
			if (action.startsWith("vote-")) {
				const previous = state.vote
				const next = previous === action ? null : action
				yield* update((s) => ({ ...s, vote: next }))
				yield* mapMessage(message, (m) => m.card === undefined ? m : {
					...m,
					card: {
						...m.card,
						actions: (m.card.actions ?? []).map((a) => {
							const count = Number(/(\d+)$/u.exec(a.label)?.[1] ?? 0) + (a.id === next ? 1 : 0) - (a.id === previous ? 1 : 0)
							return { ...a, label: a.label.replace(/\d+$/u, String(count)), primary: a.id === next }
						}),
					},
				})
			}
		})),
		scheduled: read(Effect.sync(() => state.scheduled.toSorted((a, b) => Date.parse(a.at) - Date.parse(b.at)))),
		schedule: (message) => roundTrip(Effect.gen(function* () {
			const conversation = yield* Effect.mapError(info(message.conversation), () => new ChatRefused({ reason: "That conversation is gone." }))
			if (conversation.readOnly === true) return yield* new ChatRefused({ reason: "Only admins can post here." })
			yield* update((s) => ({ ...s, scheduled: [...s.scheduled.filter((x) => x.id !== message.id), message], drafts: message.parent === null ? { ...s.drafts, [message.conversation]: "" } : s.drafts }))
		})),
		reschedule: ({ id, body, at }) => roundTrip(Effect.gen(function* () {
			if (!state.scheduled.some((x) => x.id === id)) return yield* new ChatRefused({ reason: "That message already went out." })
			if (body.trim() === "") return yield* new ChatRefused({ reason: "Write something, or cancel the message instead." })
			yield* update((s) => ({ ...s, scheduled: s.scheduled.map((x) => (x.id === id ? { ...x, body: body.trim(), at } : x)) }))
		})),
		cancelScheduled: (id) => roundTrip(update((s) => ({ ...s, scheduled: s.scheduled.filter((x) => x.id !== id) }))),
		sendScheduled: ({ id, at }) => roundTrip(Effect.gen(function* () {
			const waiting = state.scheduled.find((x) => x.id === id)
			if (waiting === undefined) return yield* new ChatRefused({ reason: "That message already went out." })
			yield* update((s) => deliver(s, waiting, at))
		})),
		deliverDue: Effect.fnUntraced(function* (now) {
			const due = state.scheduled.filter((x) => Date.parse(x.at) <= Date.parse(now))
			const reminded = (state.remindMe ?? []).filter((x) => Date.parse(x.at) <= Date.parse(now))
			if (due.length === 0 && reminded.length === 0) return false
			yield* update((s) => reminded.reduce(sayReminder, due.reduce((next, waiting) => deliver(next, waiting, waiting.at), s)))
			return true
		}),
		saved: read(Effect.sync(() => state.saved.toReversed().flatMap((id): ReadonlyArray<SavedItem> => {
			const found = findMessage(id)
			if (found === undefined) return []
			const parent = found.where === "threads" ? found.key : null
			const conversationId = parent === null ? found.key : Object.entries(state.messages).find(([, list]) => list.some((m) => m.id === parent))?.[0]
			const c = state.conversations.find((x) => x.id === conversationId)
			if (c === undefined) return []
			return [{ message: view(found.message), conversation: c.id, where: labelOf(c), parent, remindAt: state.reminders[id] ?? null, done: state.done.includes(id) }]
		}))),
		remind: ({ message, at }) => roundTrip(update((s) => {
			const { [message]: _, ...rest } = s.reminders
			return { ...s, saved: s.saved.includes(message) ? s.saved : [...s.saved, message], done: s.done.filter((x) => x !== message), reminders: at === null ? rest : { ...rest, [message]: at } }
		})),
		completeSaved: ({ message, done }) => roundTrip(update((s) => ({ ...s, done: done ? [...s.done.filter((x) => x !== message), message] : s.done.filter((x) => x !== message) }))),
		unreads: read(Effect.sync(unreadGroups)),
		markAllRead: roundTrip(update((s) => ({ ...s, lastRead: { ...s.lastRead, ...Object.fromEntries(Object.entries(s.messages).map(([id, list]) => [id, list.at(-1)?.id ?? null])) } }))),
		threads: read(Effect.sync(followedThreads)),
		markAllThreadsRead: roundTrip(update((s) => ({
			...s,
			threadRead: { ...s.threadRead, ...Object.fromEntries(followedThreads().map((t) => [t.parent.id, t.last.id])) },
		}))),
		recap: ({ conversation, parent }) => read(Effect.gen(function* () {
			if (conversation === null) {
				const groups = state.conversations.filter((c) => c.members.includes(me.id) && !state.muted.includes(c.id))
					.flatMap((c) => unreadIn(c).filter((m) => m.actor.kind === "person").slice(-6).map((m): Found => ({ c, m })))
				return recapOf("What you missed", `${scopeOf(groups, true)} in ${counted(new Set(groups.map((x) => x.c.id)).size, "conversation", "conversations")}`, groups)
			}
			const c = yield* info(conversation)
			if (parent === null) return recapOfConversation(c)
			const start = (state.messages[c.id] ?? []).find((m) => m.id === parent)
			if (start === undefined) return yield* new ConversationNotFound({ id: `${conversation}/${parent}` })
			const items = [start, ...(state.threads[parent] ?? [])].filter((m) => m.deleted !== true && m.actor.kind === "person").map((m): Found => ({ c, m, parent }))
			return recapOf(`Summary of the thread in ${labelOf(c)}`, scopeOf(items, false), items)
		})),
		askAgent: (ask) => roundTrip(Effect.gen(function* () {
			const agent = state.people.find((p) => p.id === ask.agent && p.kind === "agent")
			if (agent === undefined) return
			const reply = agentReply(ask)
			const message: ChannelMessage = { id: ask.id, actor: actorOf(agent), at: ask.at, body: reply.body }
			yield* update((s) => {
				const next = reply.change(s)
				return ask.parent === null
					? { ...next, messages: { ...next.messages, [ask.conversation]: [...(next.messages[ask.conversation] ?? []), message] },
						lastRead: { ...next.lastRead, [ask.conversation]: message.id } }
					: { ...next, threads: { ...next.threads, [ask.parent]: [...(next.threads[ask.parent] ?? []), message] }, threadRead: { ...next.threadRead, [ask.parent]: message.id } }
			})
		})),
		askThread: (conversation) => read(Effect.gen(function* () {
			yield* info(conversation)
			return state.asks?.[conversation] ?? { messages: [], changes: [] }
		})),
		ask: ({ conversation, parent, question, at }) => roundTrip(Effect.gen(function* () {
			const c = state.conversations.find((x) => x.id === conversation)
			if (c === undefined) return yield* new ChatRefused({ reason: "That conversation is gone." })
			const text = question.trim()
			if (text === "") return yield* new ChatRefused({ reason: "Write a question." })
			const n = state.posted + 1
			const reply = askReply(c, parent, text, at, n)
			const thread = state.asks?.[conversation] ?? { messages: [], changes: [] }
			const messages = [...thread.messages, { id: `ask-${n}-q`, actor: actorOf(me), body: text, at }, { id: `ask-${n}-a`, actor: actorOf(seed.scout), body: reply.body, at }]
			yield* update((s) => ({
				...s,
				posted: n,
				asks: { ...s.asks, [conversation]: { messages, changes: [...thread.changes, ...reply.offers.map((o) => o.change)] } },
				offers: { ...s.offers, ...Object.fromEntries(reply.offers.map((o) => [o.change.id, o.offer])) },
			}))
		})),
		answerAsk: ({ conversation, changes, answer, at }) => roundTrip(Effect.gen(function* () {
			for (const id of changes) {
				const change = state.asks?.[conversation]?.changes.find((x) => x.id === id)
				const offer = state.offers?.[id]
				if (change === undefined || offer === undefined) return yield* new ChatRefused({ reason: "That offer is gone." })
				const want = answer === "undo" ? "accepted" : "proposed"
				if (change.status !== want) return yield* new ChatRefused({ reason: answer === "undo" ? "Only something done can be undone." : "That was already answered." })
				let made: string | undefined
				if (answer === "accept") made = yield* doOffer(offer, at)
				if (answer === "undo") yield* undoOffer(offer, at)
				const status = answer === "accept" ? "accepted" : answer === "undo" ? "undone" : "dismissed"
				yield* update((s) => ({
					...s,
					asks: { ...s.asks, [conversation]: { ...s.asks![conversation]!, changes: s.asks![conversation]!.changes.map((x) => (x.id === id ? { ...x, status } : x)) } },
					offers: { ...s.offers, [id]: made === undefined ? offer : { ...offer, made } as Offer },
				}))
			}
		})),
		tools: (conversation) => read(Effect.sync((): ChannelTools => ({ canvas: state.canvases[conversation] ?? null, list: state.lists[conversation] ?? null }))),
		saveCanvas: ({ conversation, blocks, at }) => update((s) => {
			const canvas = s.canvases[conversation]
			return canvas === undefined ? s : { ...s, canvases: { ...s.canvases, [conversation]: { ...canvas, blocks, updatedAt: at, updatedBy: me.name } } }
		}),
		createTool: ({ conversation, tool, at }) => roundTrip(update((s) => {
			const c = s.conversations.find((x) => x.id === conversation)
			const name = c === undefined ? "This channel" : labelOf(c)
			if (tool === "canvas") {
				return s.canvases[conversation] !== undefined ? s
					: { ...s, canvases: { ...s.canvases, [conversation]: { conversation, title: `${name} canvas`, blocks: [], updatedAt: at, updatedBy: me.name } } }
			}
			return s.lists[conversation] !== undefined ? s : { ...s, lists: { ...s.lists, [conversation]: { conversation, title: "Tracker", items: [], updatedAt: at } } }
		})),
		addListItem: ({ conversation, item, at }) => roundTrip(mapList(conversation, at, (items) => [...items, item])),
		changeListItem: ({ conversation, item, at }) => roundTrip(mapList(conversation, at, (items) => items.map((x) => (x.id === item.id ? item : x)))),
		removeListItem: ({ conversation, id, at }) => roundTrip(mapList(conversation, at, (items) => items.filter((x) => x.id !== id))),
		workflows: read(Effect.sync(() => flowsNow())),
		workflowRuns: read(Effect.sync(() => (state.runs ?? []).toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at)).map(({ next: _, vars: __, ...run }) => run))),
		workflowForms: read(Effect.sync(() => (state.runs ?? []).flatMap((run) => {
			const flow = flowsNow().find((w) => w.id === run.workflow)
			const step = flow?.steps[run.next]
			return run.stage === "waiting" && flow !== undefined && step?._tag === "Form"
				? [{ run: run.id, workflow: flow.id, name: flow.name, conversation: run.conversation, title: step.title, fields: step.fields, at: run.at }]
				: []
		}))),
		runWorkflow: ({ conversation, workflow, id, at }) => roundTrip(Effect.gen(function* () {
			const flow = flowsNow().find((w) => w.id === workflow)
			if (flow === undefined || flow.stage !== "published") return yield* new ChatRefused({ reason: "That workflow isn't published." })
			const run: StoredRun = { id, workflow, starterName: me.name, conversation, stage: "running", step: 1, steps: flow.steps.length, note: "", at, next: 0, vars: { "trigger.person": me.name, "trigger.conversation": conversation } }
			yield* update((s) => ({ ...s, runs: [...(s.runs ?? []), run], flows: flowsNow().map((w) => (w.id === workflow ? { ...w, runs: w.runs + 1, lastRunAt: at } : w)) }))
			yield* advance(id, at)
		})),
		answerWorkflowForm: ({ run, answers, at }) => roundTrip(Effect.gen(function* () {
			const found = (state.runs ?? []).find((r) => r.id === run)
			if (found === undefined || found.stage !== "waiting") return yield* new ChatRefused({ reason: "This form isn't waiting anymore." })
			yield* update((s) => ({ ...s, runs: (s.runs ?? []).map((r) => (r.id === run ? { ...r, stage: "running" as const, next: r.next + 1, vars: { ...r.vars, ...answers } } : r)) }))
			yield* advance(run, at)
		})),
		cancelWorkflowRun: ({ run }) => roundTrip(Effect.gen(function* () {
			const found = (state.runs ?? []).find((r) => r.id === run)
			if (found === undefined || !isRunLive(found.stage)) return yield* new ChatRefused({ reason: "This run already ended." })
			yield* update((s) => ({ ...s, runs: (s.runs ?? []).map((r) => (r.id === run ? { ...r, stage: "canceled" as const, note: `Canceled at step ${r.next + 1}` } : r)) }))
		})),
		setWorkflowStage: ({ id, stage }) => roundTrip(Effect.gen(function* () {
			const flow = flowsNow().find((w) => w.id === id)
			if (flow === undefined) return yield* new ChatRefused({ reason: "That workflow is gone." })
			const problem = stage === "published" ? workflowProblem(flow.steps) : null
			if (problem !== null) return yield* new ChatRefused({ reason: problem })
			// a schedule turned on is due a few seconds out in the sample; off, it has no next time
			const next = flow.trigger !== "schedule" ? {} : { nextAt: stage === "published" ? new Date((yield* sampleClock) + 12_000).toISOString() : null }
			yield* update((s) => ({ ...s, flows: flowsNow().map((w) => (w.id === id ? { ...w, stage, ...next } : w)) }))
		})),
		saveWorkflow: ({ draft, publish }) => roundTrip(Effect.gen(function* () {
			const problem = draftProblem(draft) ?? (publish ? workflowProblem(draft.steps) : null)
			if (problem !== null) return yield* new ChatRefused({ reason: problem })
			const was = draft.id === null ? undefined : flowsNow().find((w) => w.id === draft.id)
			if (draft.id !== null && was === undefined) return yield* new ChatRefused({ reason: "That workflow is gone." })
			const id = was?.id ?? `wf-${draft.name.toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-").replaceAll(/^-|-$/gu, "").slice(0, 24) || "new"}-${flowsNow().length}`
			const stage = publish ? "published" as const : was?.stage ?? "draft" as const
			if (stage === "published" && workflowProblem(draft.steps) !== null) return yield* new ChatRefused({ reason: workflowProblem(draft.steps)! })
			const flow: ChatWorkflow = {
				id, name: draft.name, ownerName: was?.ownerName ?? me.name, trigger: draft.trigger, conversation: draft.conversation,
				shortcut: draft.trigger === "shortcut" ? draft.shortcut : "", steps: draft.steps, stage, runs: was?.runs ?? 0, lastRunAt: was?.lastRunAt ?? null,
				...(draft.trigger === "reaction" ? { emoji: draft.emoji } : {}),
				// a schedule saved on is due a few seconds out in the sample, as one just published is
				...(draft.trigger === "schedule" ? { every: draft.every, nextAt: null } : {}),
			}
			yield* update((s) => ({ ...s, flows: was === undefined ? [flow, ...flowsNow()] : flowsNow().map((w) => (w.id === id ? flow : w)) }))
			return id
		})),
		designWorkflow: (description) => roundTrip(Effect.gen(function* () {
			if (description.trim() === "") return yield* new ChatRefused({ reason: "Say what the workflow should do." })
			return designWorkflow(description, state.conversations.filter((c) => (c.kind === "public" || c.kind === "private") && c.archived !== true).map((c) => ({ id: c.id, name: c.name })))
		})),
		// the sample: whoever last edited a canvas is still in it, writing, with a teammate reading; the
		// writer stops after a while, and the reader leaves
		canvasViewers: (conversation) => {
			const canvas = state.canvases[conversation]
			const writer = canvas === undefined ? undefined : personByName(canvas.updatedBy)
			if (writer === undefined || writer.id === me.id) return Stream.succeed<ReadonlyArray<Viewer>>([])
			const reader = state.people.find((p) => p.kind === "person" && p.id !== me.id && p.id !== writer.id && state.conversations.find((c) => c.id === conversation)?.members.includes(p.id) === true)
			const here = [{ id: writer.id, name: writer.name }, ...(reader === undefined ? [] : [{ id: reader.id, name: reader.name }])]
			return Stream.succeed<ReadonlyArray<Viewer>>([{ ...here[0]!, doing: "editing" }, ...here.slice(1)]).pipe(
				Stream.concat(Stream.fromEffect(Effect.as(Effect.sleep(Duration.seconds(40)), here))),
				Stream.concat(Stream.fromEffect(Effect.as(Effect.sleep(Duration.seconds(90)), here.slice(0, 1)))),
			)
		},
		settings: read(Effect.sync(() => state.admin)),
		changeSettings: (change) => roundTrip(Effect.gen(function* () {
			const result = applyAdminChange(state.admin, change, { me: me.id, fresh: `${change._tag === "Invite" ? "invite" : "team"}-${state.posted + 1}` })
			if (result._tag === "Refused") return yield* new ChatRefused({ reason: result.reason })
			yield* update((s) => ({ ...s, admin: result.admin, posted: s.posted + 1 }))
		})),
	})
	return { service, crowd, schedules }
}
