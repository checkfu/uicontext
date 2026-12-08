import { Query } from "effect/ui"
import { Schema } from "effect"
import { Actor } from "../../../domain/Actor.ts"
import { ApprovalChoice, ApprovalField, ApprovalState } from "../../../domain/Approval.ts"
import { ChannelMessage } from "../../../Channel.core.ts"
import { MessageAttachment } from "../../../Conversation.core.ts"

// The team assistant's nouns: a team's channels and threads, the people in them, Scout (the agent
// they mention), the approvals Scout asks for in a channel, and Scout's settings.

export const me: Actor = { id: "yuna", name: "Yuna Sato", kind: "person" }
export const kofi: Actor = { id: "kofi", name: "Kofi Boateng", kind: "person" }
export const sasha: Actor = { id: "sasha", name: "Sasha Ivanova", kind: "person" }
export const scout: Actor = { id: "scout", name: "Scout", kind: "agent" }
export const members: ReadonlyArray<Actor> = [scout, kofi, sasha, me]

export const ChannelInfo = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, topic: Schema.String })
export type ChannelInfo = typeof ChannelInfo.Type

/** An approval Scout asks for, held by the message it sits in. */
export const ChannelApproval = /* @__PURE__ */ Schema.Struct({
	message: Schema.String,
	id: Schema.String,
	title: Schema.String,
	tool: Schema.String,
	fields: Schema.Array(ApprovalField),
	digest: Schema.String,
	choices: Schema.Array(ApprovalChoice),
	state: ApprovalState,
})
export type ChannelApproval = typeof ChannelApproval.Type

/**
 * A channel as its page shows it. `next` numbers the channel's next message: the page names new
 * messages from it, so a message shows at once under the id the backend will store it with.
 */
export const ChannelDetail = /* @__PURE__ */ Schema.Struct({
	channel: ChannelInfo,
	messages: Schema.Array(ChannelMessage),
	approvals: Schema.Array(ChannelApproval),
	next: Schema.Number,
})
export type ChannelDetail = typeof ChannelDetail.Type

export const ThreadDetail = /* @__PURE__ */ Schema.Struct({ parent: ChannelMessage, replies: Schema.Array(ChannelMessage) })
export type ThreadDetail = typeof ThreadDetail.Type

export const AssistantSettings = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	instructions: Schema.String,
	mentionsOnly: Schema.Boolean,
	askBeforeChanges: Schema.Boolean,
	privateReplies: Schema.Boolean,
})
export type AssistantSettings = typeof AssistantSettings.Type
export const SettingSwitch = /* @__PURE__ */ Schema.Literals(["mentionsOnly", "askBeforeChanges", "privateReplies"])
export type SettingSwitch = typeof SettingSwitch.Type

/** A post to a channel or a thread, under the id the page chose for it. */
export const Post = /* @__PURE__ */ Schema.Struct({
	channel: Schema.String,
	id: Schema.String,
	body: Schema.String,
	at: Schema.String,
	/** the files sent with it, already uploaded */
	attachments: Schema.optional(Schema.Array(MessageAttachment)),
})
export type Post = typeof Post.Type

export class ChannelNotFound extends Schema.TaggedError<ChannelNotFound>()("ChannelNotFound", { id: Schema.String }) {}

/** The backend refused a change: `reason` is the sentence to show. */
export class TeamRefused extends Schema.TaggedError<TeamRefused>()("TeamRefused", { reason: Schema.String }) {}

export const ChannelsTag = Query.Tag("team-assistant/channels")
export const MessagesTag = Query.Tag("team-assistant/messages")
export const SettingsTag = Query.Tag("team-assistant/settings")

/** What Scout shows while it works on a question in a channel. */
export const workingLabel = (channel: string) => `Reading #${channel}`
