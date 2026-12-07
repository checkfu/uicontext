import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Duration, Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { ChannelMessage } from "../../../../Channel.core.ts"
import { Actor } from "../../../../domain/Actor.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../locale/key.ts"
import { Composer } from "../../../../native/Composer.ts"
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

const Post = Schema.Struct({ message: ChannelMessage, parent: Schema.NullOr(Schema.String), failed: Schema.NullOr(Schema.String) })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	list: { flex: 1 },
	content: { paddingVertical: t.space.md },
	composer: { paddingHorizontal: t.space.md, paddingTop: t.space.sm, paddingBottom: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	parent: { borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, paddingBottom: t.space.md },
	count: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.lg, paddingTop: t.space.md },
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
	model: Schema.Struct({ posts: Schema.Array(Post), sent: Schema.Number }),
	message: ConversationScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		detail: { query: GetConversation, args: ($) => ({ id: $.props.id, limit: PAGE }) },
		thread: { query: GetThread, args: ($) => ($.props.thread === null ? undefined : { conversation: $.props.id, parent: $.props.thread }) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		me: { query: GetMe, args: () => ({}) },
	},
}).make({
	init: () => ({ posts: [], sent: 0 }),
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
		const list = (messages: ReadonlyArray<ChannelMessage>, header?: Native.NoTextInput<ConversationScreenMessage, unknown>) => {
			const all = [...messages.filter((m) => !sending.has(m.id)), ...mine.map((p) => p.message)]
			const options = { sending, ...(thread === null ? { onOpenThread: (id: string) => ConversationScreenMessage.PressedThread({ id }) } : {}) }
			return VirtualList(h, {
				props: { keys: all.map((m) => m.id), itemSize: 72, initialCount: 24, followEnd: true, scrollTo: { target: { _tag: "End" } } },
				view: (v) =>
					v.list(h.scroll.style(s.list).contentContainerStyle(s.content).prop("accessibilityLabel", thread === null ? "Messages" : "Replies")).children(
						header ?? null,
						...v.items.map((index) => v.item({ element: MessageRow(h, all[index]!, all[index - 1], options), index })),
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
							list(detail.messages),
							!readOnly && composer(isDm(detail.conversation) ? `Message ${detail.conversation.name}` : `Message ${name}`),
						)
					}
					return h.view.style(s.screen).children(
						Loaded(h, h.queries.thread, {
							label: "Loading replies",
							failed: "Couldn't load this thread.",
							retry: ConversationScreenMessage.PressedRetry(),
							ready: ({ parent, replies }) =>
								list(replies, h.view.style(s.parent).children(
									MessageRow(h, parent, undefined, {}),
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
