import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Duration, Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { ChannelMessage, toggleReaction } from "../../../../Channel.core.ts"
import { Actor } from "../../../../domain/Actor.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../locale/key.ts"
import { Composer } from "../../../../native/Composer.ts"
import { Receipt, SeenBy } from "../../../../native/ReadReceipts.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { agentsIn, type Conversation, MessagesTag, type Person, SavedTag, ToolsTag } from "../../domain/Chat.ts"
import { GetConversation } from "../../queries/GetConversation.ts"
import { GetMe } from "../../queries/GetMe.ts"
import { GetThread } from "../../queries/GetThread.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { TeamChatRoute } from "../../routes.ts"
import { Chat } from "../../services/Chat.ts"
import { Loaded } from "../Loaded.ts"
import { MessageRow } from "../MessageRow.ts"

// A conversation on a phone, or a thread in one: the messages, newest at the bottom, and the
// composer under them. A message's replies open its thread as a screen of its own. What the reader
// sends shows at once, faded until it's stored; an agent named with "@" answers where it was asked.

export const ConversationScreenMessage = UiSchema.TaggedEnum({
	Sent: { text: Schema.String, broadcast: Schema.Boolean },
	PressedThread: { id: Schema.String },
	PressedRetry: {},
	PressedResend: { id: Schema.String },
	Reacted: { message: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	ChangedPicker: { message: Schema.String, open: Schema.Boolean },
	SettledReaction: { key: Schema.Number },
	Posted: { id: Schema.String },
	FailedPost: { id: Schema.String, reason: Schema.String },
	Answered: {},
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

const Toggle = Schema.Struct({ key: Schema.Number, message: Schema.String, emoji: Schema.String, on: Schema.Boolean })

const Post = Schema.Struct({ message: ChannelMessage, parent: Schema.NullOr(Schema.String), failed: Schema.NullOr(Schema.String) })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	list: { flex: 1 },
	content: { paddingVertical: t.space.md },
	composer: { paddingHorizontal: t.space.md, paddingTop: t.space.sm, paddingBottom: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	parent: { borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, paddingBottom: t.space.md },
	count: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.lg, paddingTop: t.space.md },
	reason: { ...t.type.meta, color: t.color.muted },
} as const))

const isDm = (conversation: Conversation) => conversation.kind === "dm" || conversation.kind === "group"

/** "#design-crit", or the people's names */
export const conversationTitle = (conversation: Pick<Conversation, "kind" | "name">) => (conversation.kind === "public" || conversation.kind === "private" ? `#${conversation.name}` : conversation.name)

export const ConversationScreen = Native.component({
	name: "ConversationScreen",
	props: Schema.Struct({
		id: Schema.String,
		/** the thread's first message, for a thread */
		thread: Schema.NullOr(Schema.String),
		now: Schema.String,
	}),
	model: Schema.Struct({ posts: Schema.Array(Post), sent: Schema.Number, toggles: Schema.Array(Toggle), reactions: Schema.Number, picking: Schema.NullOr(Schema.String) }),
	message: ConversationScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		detail: { query: GetConversation, args: ($) => ({ id: $.props.id, limit: PAGE }) },
		thread: { query: GetThread, args: ($) => ($.props.thread === null ? undefined : { conversation: $.props.id, parent: $.props.thread }) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		me: { query: GetMe, args: () => ({}) },
	},
}).make({
	init: () => ({ posts: [], sent: 0, toggles: [], reactions: 0, picking: null }),
	update: {
		Sent: ($, { text, broadcast }) => {
			const body = text.trim()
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
			return $.evolve({ toggles: (all) => [...all, { key, message, emoji, on }], reactions: (n) => n + 1, picking: () => null }).run(ReactToMessage.make({ key, message, emoji, on }))
		},
		ChangedPicker: ($, { message, open }) => $.evolve({ picking: (now) => (open ? message : now === message ? null : now) }),
		SettledReaction: ($, { key }) => $.evolve({ toggles: (all) => all.filter((t) => t.key !== key) }),
		Posted: ($, { id }) => $.evolve({ posts: (all) => all.filter((p) => p.message.id !== id) }),
		FailedPost: ($, { id, reason }) => $.evolve({ posts: (all) => all.map((p) => (p.message.id === id ? { ...p, failed: reason } : p)) }),
		Answered: ($) => $.model,
		PressedThread: ($, { id }) => $.run(Router.push(TeamChatRoute, TeamChatRoute.Thread({ params: { id: $.props.id, thread: id } })).pipe(Command.asNoop)),
		PressedRetry: ($) => $.run(ReloadChat.make()),
	},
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
		const react = {
			picking: model.picking,
			onToggle: (message: string, emoji: string, on: boolean) => ConversationScreenMessage.Reacted({ message, emoji, on }),
			onPicker: (message: string, open: boolean) => ConversationScreenMessage.ChangedPicker({ message, open }),
		}
		/** Under the reader's last message: sending, not sent, who has seen it, or sent. */
		const receipt = (all: ReadonlyArray<ChannelMessage>, direct: boolean, last: ChannelMessage) => {
			const state = sending.get(last.id)
			if (state === null) return Receipt(h, { status: "sending", start: true })
			if (state !== undefined) {
				return h.view.children(
					Receipt(h, { status: "failed", start: true, onRetry: ConversationScreenMessage.PressedResend({ id: last.id }) }),
					h.text.style(s.reason).children(state),
				)
			}
			const after = all.slice(all.indexOf(last) + 1).map((m) => m.actor).filter((a) => a.id !== me?.id).reverse()
			const seen = [...new Map(after.map((a) => [a.id, { id: a.id, name: a.name, kind: a.kind }] as const)).values()]
			return seen.length > 0 ? SeenBy(h, { people: seen, direct, start: true }) : Receipt(h, { status: "sent", start: true })
		}
		const list = (messages: ReadonlyArray<ChannelMessage>, conversation: Conversation, header?: Native.NoTextInput<ConversationScreenMessage>) => {
			const all = [...messages.filter((m) => !sending.has(m.id)), ...mine.map((p) => p.message)].map(reacted)
			const last = all.findLast((m) => m.actor.id === me?.id && m.deleted !== true)
			const agent = conversation.kind === "app" && people.some((p) => p.kind === "agent" && conversation.members.includes(p.id))
			const options = {
				sending,
				react,
				...(agent && me !== undefined ? { bubbles: { me: me.id, mentions: people.filter((p) => p.kind === "agent").map((p) => p.name) } } : {}),
				...(thread === null ? { onOpenThread: (id: string) => ConversationScreenMessage.PressedThread({ id }) } : {}),
			}
			const under = (m: ChannelMessage) => (m === last ? { below: receipt(all, conversation.kind === "dm" || agent, m) } : {})
			return VirtualList(h, {
				props: { keys: all.map((m) => m.id), itemSize: 72, initialCount: 24, followEnd: true, scrollTo: { target: { _tag: "End" } } },
				view: (v) =>
					v.list(h.scroll.style(s.list).contentContainerStyle(s.content).prop("accessibilityLabel", thread === null ? "Messages" : "Replies")).children(
						header ?? null,
						...v.items.map((index) => v.item({ element: MessageRow(h, all[index]!, all[index - 1], { ...options, ...under(all[index]!) }), index })),
					),
			})
		}
		const composer = (label: string) =>
			h.view.style(s.composer).children(
				Composer(h, {
					key: thread === null ? "composer" : `reply-${thread}`,
					props: {
						label,
						placeholder: label,
						mentionables: people.map((p) => ({ id: p.id, name: p.name, kind: p.kind })),
						emoji: true,
						...(thread === null ? {} : { broadcast: "Also send to the conversation" }),
					},
					onEmit: only({
						RequestedSend: ({ text, broadcast }) => ConversationScreenMessage.Sent({ text, broadcast: broadcast === true }),
					}),
				}),
			)
		return h.view.style(s.screen).prop("testID", thread === null ? `conversation-${h.props.id}` : `thread-${thread}`).children(
			Loaded(h, h.queries.detail, {
				label: "Loading messages",
				failed: "Couldn't load this conversation.",
				retry: ConversationScreenMessage.PressedRetry(),
				ready: (detail) => {
					const name = conversationTitle(detail.conversation)
					const readOnly = detail.conversation.readOnly === true
					if (thread === null) {
						return h.view.style(s.screen).children(
							list(detail.messages, detail.conversation),
							!readOnly && composer(isDm(detail.conversation) ? `Message ${detail.conversation.name}` : `Message ${name}`),
						)
					}
					return h.view.style(s.screen).children(
						Loaded(h, h.queries.thread, {
							label: "Loading replies",
							failed: "Couldn't load this thread.",
							retry: ConversationScreenMessage.PressedRetry(),
							ready: ({ parent, replies }) =>
								list(replies, detail.conversation, h.view.style(s.parent).children(
									MessageRow(h, reacted(parent), undefined, { react }),
									h.text.style(s.count).children(`${replies.length} ${replies.length === 1 ? "reply" : "replies"}`),
								)),
						}),
						composer("Reply"),
					)
				},
			}),
		)
	},
})
