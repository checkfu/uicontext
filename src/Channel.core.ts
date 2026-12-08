import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Actor } from "./domain/Actor.ts"
import { CustomEmoji } from "./Emoji.core.ts"
import { RunStatus } from "./domain/Run.ts"
import { Reaction } from "./domain/Comment.ts"
import { Can } from "./domain/Permission.ts"
import { formatTime, type TimeFormat } from "./domain/Time.ts"
import { ConversationMessage, groupMessages } from "./Conversation.core.ts"

// A team chat's data, with no host: a channel's messages with their threads, reactions and cards,
// the sidebar's conversations, presence and status, and calls. The browser's Channel, ChannelSidebar
// and their neighbours draw them; a phone's screens read the same shapes.

/** A run's progress on an agent's message: "Searching issues…" with its status. */
export const ChannelStatus = /* @__PURE__ */ Schema.Struct({
	status: RunStatus,
	label: Schema.String,
	/** a second, quieter line: "3 of 12 issues" */
	detail: Schema.optional(Schema.String),
})
export type ChannelStatus = typeof ChannelStatus.Type

/** The picker's choices: a short, calm set that covers what a team says with a reaction. */
export const REACTION_CHOICES = ["👍", "❤️", "🎉", "👀", "✅", "🙏", "😄", "🚀", "🔥", "💯", "🤔", "👎"] as const

/** The reactions after the reader toggles `emoji`: the pure update an app applies optimistically. */
export const toggleReaction = (reactions: ReadonlyArray<Reaction>, emoji: string, on: boolean, me?: string): ReadonlyArray<Reaction> => {
	const found = reactions.find((r) => r.emoji === emoji)
	if (found === undefined) return on ? [...reactions, { emoji, count: 1, mine: true, ...(me === undefined ? {} : { names: [me] }) }] : reactions
	if (found.mine === on) return reactions
	return reactions
		.map((r) => r.emoji !== emoji ? r : {
			...r,
			mine: on,
			count: r.count + (on ? 1 : -1),
			...(r.names === undefined || me === undefined ? {} : { names: on ? [...r.names, me] : r.names.filter((n) => n !== me) }),
		})
		.filter((r) => r.count > 0)
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 })
/** A chip's count, short enough for a chip: 1.2K past a thousand. The label keeps the exact number. */
export const compactCount = (n: number) => (n < 1000 ? String(n) : compact.format(n))

/** A link's preview under the message that pasted it. */
export const LinkPreview = /* @__PURE__ */ Schema.Struct({
	url: Schema.String,
	title: Schema.String,
	/** the site's name: "Design board", "Code host" */
	site: Schema.String,
	description: Schema.optional(Schema.String),
	/** a picture's URL */
	image: Schema.optional(Schema.String),
})
export type LinkPreview = typeof LinkPreview.Type

export const AppCardTone = /* @__PURE__ */ Schema.Literals(["neutral", "success", "danger", "warning", "info"])
export type AppCardTone = typeof AppCardTone.Type

/** An app's card in a message: a title with a tone, short fields, and buttons. */
export const AppCard = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	tone: Schema.optional(AppCardTone),
	/** a line under the title */
	text: Schema.optional(Schema.String),
	fields: Schema.optional(Schema.Array(Schema.Struct({ label: Schema.String, value: Schema.String }))),
	/** buttons: their ids reach the app as the message's action */
	actions: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String, primary: Schema.optional(Schema.Boolean) }))),
	/** a quiet line at the bottom: "Ran in 4m 12s" */
	footer: Schema.optional(Schema.String),
})
export type AppCard = typeof AppCard.Type

/** A message in a channel: a thread message, plus its replies, reactions and visibility. */
export const ChannelMessage = /* @__PURE__ */ Schema.Struct({
	...ConversationMessage.fields,
	/** the thread this message started: how many replies, who replied, when the last one came */
	replies: Schema.optional(Schema.Struct({
		count: Schema.Number,
		participants: Schema.Array(Actor),
		/** ISO time of the latest reply */
		lastAt: Schema.String,
	})),
	reactions: Schema.optional(Schema.Array(Reaction)),
	/** only the reader sees it (an agent's private answer); it can be dismissed */
	ephemeral: Schema.optional(Schema.Boolean),
	/** an agent's run, as one line above the body */
	status: Schema.optional(ChannelStatus),
	/** sent but not stored yet (shown faded), or not sent at all (with Retry) */
	delivery: Schema.optional(Schema.Literals(["pending", "failed"])),
	/** deleted: a placeholder keeps its place, and its thread */
	deleted: Schema.optional(Schema.Boolean),
	/** it mentions the reader: tinted, with a rule on its edge */
	mentioned: Schema.optional(Schema.Boolean),
	/** the reader saved it for later */
	saved: Schema.optional(Schema.Boolean),
	/** pinned to the channel */
	pinned: Schema.optional(Schema.Boolean),
	/** a thread reply also sent to the channel: the thread's first message, to open it from here */
	fromThread: Schema.optional(Schema.Struct({ parent: Schema.String, snippet: Schema.String })),
	/** a message forwarded from another conversation, quoted under this one's text */
	forwarded: Schema.optional(Schema.Struct({
		actor: Actor,
		/** ISO time it was first sent */
		at: Schema.String,
		/** where it was sent: "#design-crit" */
		where: Schema.String,
		body: Schema.String,
		/** a link to the original, when the reader may open it */
		href: Schema.optional(Schema.String),
	})),
	/** previews of the links it holds */
	links: Schema.optional(Schema.Array(LinkPreview)),
	/** an app's card under the text: a build's result, a standup to answer */
	card: Schema.optional(AppCard),
})
export type ChannelMessage = typeof ChannelMessage.Type

export const ConversationKind = /* @__PURE__ */ Schema.Literals(["public", "private", "dm", "group", "app"])
export type ConversationKind = typeof ConversationKind.Type

export const Presence = /* @__PURE__ */ Schema.Literals(["active", "away", "dnd", "offline"])
export type Presence = typeof Presence.Type

export const SidebarRow = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the channel's name without "#", or the person's name */
	name: Schema.String,
	kind: ConversationKind,
	/** a printed route */
	href: Schema.String,
	/** something new the reader hasn't seen: the name goes bold */
	unread: Schema.optional(Schema.Boolean),
	/** messages aimed at the reader (mentions, or every DM): a number */
	mentions: Schema.optional(Schema.Number),
	/** notifications are off: the row stays grey and plain */
	muted: Schema.optional(Schema.Boolean),
	/** a DM's person: whether they're here */
	presence: Schema.optional(Presence),
	/** a DM's person's picture's URL, in place of their initials */
	image: Schema.optional(Schema.String),
	/** a DM's person's status emoji: 🌴 */
	status: Schema.optional(Schema.String),
	/** the reader left a draft here */
	draft: Schema.optional(Schema.Boolean),
	/** a call is going on here: how many are in it */
	live: Schema.optional(Schema.Number),
	/** a group DM's people, for its faces; the first two show */
	people: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, image: Schema.optional(Schema.String) }))),
})
export type SidebarRow = typeof SidebarRow.Type

export const SidebarSection = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	rows: Schema.Array(SidebarRow),
	collapsed: Schema.optional(Schema.Boolean),
})
export type SidebarSection = typeof SidebarSection.Type

export const NotifyLevel = /* @__PURE__ */ Schema.Literals(["all", "mentions", "nothing"])
export type NotifyLevel = typeof NotifyLevel.Type

export const UserStatus = /* @__PURE__ */ Schema.Struct({
	emoji: Schema.String,
	text: Schema.String,
	/** when it clears, ISO; never when left out */
	until: Schema.optional(Schema.String),
})
export type UserStatus = typeof UserStatus.Type

export const CallParticipant = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	muted: Schema.optional(Schema.Boolean),
	speaking: Schema.optional(Schema.Boolean),
	video: Schema.optional(Schema.Boolean),
	sharing: Schema.optional(Schema.Boolean),
	agent: Schema.optional(Schema.Boolean),
})
export type CallParticipant = typeof CallParticipant.Type

// --- a channel's timeline ---------------------------------------------------------------------------

export const ChannelProps = /* @__PURE__ */ Schema.Struct({
	/** the id agents see this channel by; derived from `label` when left out */
	agentId: Schema.optional(Schema.String),
	/** the channel's name, and the timeline's accessible name: "#triage" */
	label: Schema.String,
	/** the timeline's messages, oldest first */
	messages: Schema.Array(ChannelMessage),
	/** the reader's id: their reactions are theirs, and only their ephemeral messages show */
	me: Schema.optional(Schema.String),
	/** who is writing right now */
	typing: Schema.optional(Schema.Array(Actor)),
	/**
	 * what the reader may do: react, open threads to reply (both by default), and opt-in: edit and
	 * delete their own messages, save messages for later
	 */
	can: Schema.optional(Can(["react", "reply", "edit", "delete", "save", "pin", "link", "forward"])),
	/** the emoji a hovered message offers in one press; three common ones by default */
	quickReactions: Schema.optional(Schema.Array(Schema.String)),
	/** the workspace's own emoji: `:name:` in a message or a reaction shows its picture, and the picker offers them */
	customEmoji: Schema.optional(Schema.Array(CustomEmoji)),
	/**
	 * Opens one of the reader's own messages for editing, as Up in an empty composer does: a new
	 * `request` opens `message`, or opens it once it's stored if it's still sending. A remount with
	 * the same request opens it again, so clear it after.
	 */
	editRequest: Schema.optional(Schema.Struct({ message: Schema.String, request: Schema.String })),
	/** shown at the very top once there's nothing older: "This is the start of #general." */
	start: Schema.optional(Schema.String),
	/**
	 * The id of the last message the reader has seen. A "New" line marks where the unread ones
	 * start, unless the reader wrote them.
	 */
	lastRead: Schema.optional(Schema.String),
	/**
	 * A message to open at and mark, as when the reader followed a link to it. It's drawn even when
	 * it's far back in a long history.
	 */
	focus: Schema.optional(Schema.String),
	/**
	 * How far the others have read: each one's faces and "Seen by" sit under the last message they
	 * have read. The reader, and anyone whose message it is, are left out.
	 */
	readers: Schema.optional(Schema.Array(Schema.Struct({ actor: Actor, lastRead: Schema.String }))),
	/** a thread, not a channel: the first message is the parent, and a divider counts the replies */
	thread: Schema.optional(Schema.Boolean),
	/** the time "Today" is measured from (ISO); the reader's clock when left out */
	now: Schema.optional(Schema.String),
	/** a fixed height for the timeline, in CSS pixels; otherwise a constrained parent sizes it */
	maxHeight: Schema.optional(Schema.Number),
	/** formats times and days; the reader's own when left out */
	locale: Schema.optional(Schema.String),
	/** the time zone for times and days; the reader's own when left out */
	timeZone: Schema.optional(Schema.String),
})
export type ChannelProps = typeof ChannelProps.Type

export const ChannelEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** add (`on`) or take back the reader's reaction */
	RequestedReaction: { message: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	/** the person opened a message's replies */
	RequestedOpenThread: { message: Schema.String },
	/** hide an ephemeral message */
	RequestedDismiss: { message: Schema.String },
	/** the person picked an action on a message */
	RequestedAction: { message: Schema.String, action: Schema.String },
	/** the reader saved a new text for their own message; show it with `edited: true` */
	RequestedEdit: { message: Schema.String, body: Schema.String },
	/** save a message for later (`on`), or take it off the list */
	RequestedSave: { message: Schema.String, on: Schema.Boolean },
	/** share a message in another conversation: the app asks where, and with what note */
	RequestedForward: { message: Schema.String },
	/** copy a link to a message: the app knows its address */
	RequestedCopyLink: { message: Schema.String },
	/** pin a message to the channel (`on`), or unpin it */
	RequestedPin: { message: Schema.String, on: Schema.Boolean },
	/** delete the reader's own message, or discard one that failed to send */
	RequestedDelete: { message: Schema.String },
	/** send a failed message again */
	RequestedRetry: { message: Schema.String },
	/** move the reader's last-read mark to just before this message */
	RequestedMarkUnread: { message: Schema.String },
})
export type ChannelEvents = typeof ChannelEvents.Type

/**
 * Messages without repeated ids: the first of each id stays. An optimistic message and its echo
 * from the server can briefly share one, and two rows with one key would fail the timeline.
 */
export const uniqueMessages = <T extends { readonly id: string }>(messages: ReadonlyArray<T>): ReadonlyArray<T> => {
	const seen = new Set<string>()
	let repeated = false
	const kept = messages.filter((m) => {
		if (seen.has(m.id)) {
			repeated = true
			return false
		}
		seen.add(m.id)
		return true
	})
	return repeated ? kept : messages
}

/** The index of the first unread message after `lastRead`, skipping the reader's own; -1 if none. */
export const firstUnread = (messages: ReadonlyArray<ChannelMessage>, lastRead: string | undefined, me: string | undefined) => {
	if (lastRead === undefined) return -1
	const read = messages.findIndex((m) => m.id === lastRead)
	if (read === -1) return -1
	return messages.findIndex((m, i) => i > read && m.actor.id !== me)
}

// --- days ------------------------------------------------------------------------------------------

const dayFormat: Intl.DateTimeFormatOptions = { year: "numeric", month: "2-digit", day: "2-digit" }

/** The calendar day an ISO time falls on, in the reader's time zone: a key to group by. */
export const dayKey = (at: string, format: TimeFormat = {}) => formatTime(at, { locale: "en-CA", timeZone: format.timeZone }, dayFormat)

/** A day's separator: "Today", "Yesterday", or the weekday and date. */
export const dayLabel = (at: string, now: string, format: TimeFormat = {}) => {
	const day = dayKey(at, format)
	if (day === dayKey(now, format)) return "Today"
	const yesterday = new Date(new Date(now).getTime() - 24 * 60 * 60 * 1000).toISOString()
	if (day === dayKey(yesterday, format)) return "Yesterday"
	return formatTime(at, format, { weekday: "long", month: "long", day: "numeric" })
}

/** The time days are labelled from: `now` when given, else the newest message, so a view stays pure. */
export const channelNow = (now: string | undefined, messages: ReadonlyArray<ChannelMessage>) => now ?? messages.at(-1)?.at ?? "1970-01-01T00:00:00Z"

/** Messages split into days, oldest first, each day's messages grouped by actor. */
export const channelDays = <T extends ChannelMessage>(messages: ReadonlyArray<T>, now: string, format: TimeFormat = {}) => {
	const days: Array<{ key: string; label: string; messages: Array<T> }> = []
	for (const message of messages) {
		const key = dayKey(message.at, format)
		const last = days.at(-1)
		if (last?.key === key) last.messages.push(message)
		else days.push({ key, label: dayLabel(message.at, now, format), messages: [message] })
	}
	return days.map((day) => ({ key: day.key, label: day.label, messages: groupMessages(day.messages) }))
}

// --- what the reader may do -------------------------------------------------------------------------

/** A message by id. */
export const findMessage = (props: ChannelProps, id: string) => props.messages.find((m) => m.id === id)
export const canReact = (props: ChannelProps) => props.can === undefined || props.can.includes("react")
export const canReply = (props: ChannelProps) => props.thread !== true && (props.can === undefined || props.can.includes("reply"))
export const canSave = (props: ChannelProps) => props.can?.includes("save") === true
/** pinning is for messages everyone sees, when `can` has "pin" */
export const canPin = (props: ChannelProps, m: ChannelMessage) => props.can?.includes("pin") === true && actionable(m)
/** forwarding is for a stored message everyone sees, when `can` has "forward" */
export const canForward = (props: ChannelProps, m: ChannelMessage) => props.can?.includes("forward") === true && actionable(m)
/** a link is for a stored message everyone sees, when `can` has "link" */
export const canLink = (props: ChannelProps, m: ChannelMessage) => props.can?.includes("link") === true && actionable(m)
export const isMine = (props: ChannelProps, m: ChannelMessage) => props.me !== undefined && m.actor.id === props.me && m.ephemeral !== true
/** the reader's own, shared message, when `can` has "edit" and the app offers no "edit" action of its own */
export const canEdit = (props: ChannelProps, m: ChannelMessage) =>
	isMine(props, m) && m.deleted !== true && m.delivery === undefined &&
	props.can?.includes("edit") === true &&
	!(m.actions ?? []).some((a) => a.id === "edit")
export const canDelete = (props: ChannelProps, m: ChannelMessage) =>
	isMine(props, m) && m.deleted !== true && (m.delivery === "failed" || props.can?.includes("delete") === true)
/** who has read up to `m` and no further: not the reader, nor whoever wrote it */
export const readersAt = (props: ChannelProps, m: ChannelMessage) =>
	(props.readers ?? []).filter((r) => r.lastRead === m.id && r.actor.id !== props.me && r.actor.id !== m.actor.id).map((r) => r.actor)
/** a message the reader can act on: stored, not deleted, not private */
export const actionable = (m: ChannelMessage) => m.ephemeral !== true && m.deleted !== true && m.delivery === undefined
export const actionsOf = (m: ChannelMessage): ReadonlyArray<{ readonly id: string; readonly consequential?: boolean | undefined }> =>
	[...(m.actions ?? []), ...(m.card?.actions ?? [])]
