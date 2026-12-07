import { Schema } from "effect"
import { Actor } from "./domain/Actor.ts"
import { RunStatus } from "./domain/Run.ts"
import { Reaction } from "./domain/Comment.ts"
import { ConversationMessage } from "./Conversation.core.ts"

// A team chat's data, with no host: a channel's messages with their threads, reactions and cards,
// the sidebar's conversations, presence and status, and calls. The browser's Channel, ChannelSidebar
// and their neighbours draw them; a phone's screens read the same shapes.

/** A run's progress on an agent's message: "Searching issues…" with its status. */
export const ChannelStatus = Schema.Struct({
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
export const LinkPreview = Schema.Struct({
	url: Schema.String,
	title: Schema.String,
	/** the site's name: "Figma", "GitHub" */
	site: Schema.String,
	description: Schema.optional(Schema.String),
	/** a picture's URL */
	image: Schema.optional(Schema.String),
})
export type LinkPreview = typeof LinkPreview.Type

export const AppCardTone = Schema.Literals(["neutral", "success", "danger", "warning", "info"])
export type AppCardTone = typeof AppCardTone.Type

/** An app's card in a message: a title with a tone, short fields, and buttons. */
export const AppCard = Schema.Struct({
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
export const ChannelMessage = Schema.Struct({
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
	/** previews of the links it holds */
	links: Schema.optional(Schema.Array(LinkPreview)),
	/** an app's card under the text: a build's result, a standup to answer */
	card: Schema.optional(AppCard),
})
export type ChannelMessage = typeof ChannelMessage.Type

export const ConversationKind = Schema.Literals(["public", "private", "dm", "group", "app"])
export type ConversationKind = typeof ConversationKind.Type

export const Presence = Schema.Literals(["active", "away", "dnd", "offline"])
export type Presence = typeof Presence.Type

export const SidebarRow = Schema.Struct({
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
	/** a DM's person's status emoji: 🌴 */
	status: Schema.optional(Schema.String),
	/** the reader left a draft here */
	draft: Schema.optional(Schema.Boolean),
	/** a call is going on here: how many are in it */
	live: Schema.optional(Schema.Number),
	/** a group DM's people, for its faces; the first two show */
	people: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String }))),
})
export type SidebarRow = typeof SidebarRow.Type

export const SidebarSection = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	rows: Schema.Array(SidebarRow),
	collapsed: Schema.optional(Schema.Boolean),
})
export type SidebarSection = typeof SidebarSection.Type

export const NotifyLevel = Schema.Literals(["all", "mentions", "nothing"])
export type NotifyLevel = typeof NotifyLevel.Type

export const UserStatus = Schema.Struct({
	emoji: Schema.String,
	text: Schema.String,
	/** when it clears, ISO; never when left out */
	until: Schema.optional(Schema.String),
})
export type UserStatus = typeof UserStatus.Type

export const CallParticipant = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	muted: Schema.optional(Schema.Boolean),
	speaking: Schema.optional(Schema.Boolean),
	video: Schema.optional(Schema.Boolean),
	sharing: Schema.optional(Schema.Boolean),
	agent: Schema.optional(Schema.Boolean),
})
export type CallParticipant = typeof CallParticipant.Type
