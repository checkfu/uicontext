import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { localeSource } from "../../../../locale/key.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { MessagesTag, WorkspaceTag } from "../../domain/Chat.ts"
import { GetUnreads } from "../../queries/GetUnreads.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { TeamChatRoute } from "../../routes.ts"
import { Chat } from "../../services/Chat.ts"
import { Loaded } from "../Loaded.ts"
import { MessageRow } from "../MessageRow.ts"
import { conversationTitle } from "./ConversationScreen.ts"

// Unreads on a phone: everything new, one conversation at a time, in the sidebar's order. A
// conversation's name opens it; Mark read clears it, and Mark all read clears the lot.

export const UnreadsScreenMessage = UiSchema.TaggedEnum({
	PressedConversation: { id: Schema.String },
	PressedMarkRead: { conversation: Schema.String, message: Schema.String },
	PressedMarkAllRead: {},
	PressedRetry: {},
})

export class MarkConversationRead extends Command.Service<MarkConversationRead>()("team-chat/native/MarkConversationRead", {
	args: { conversation: Schema.String, message: Schema.String }, invalidates: () => [WorkspaceTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (read) => chat.markRead(read)))
}

export class MarkAllRead extends Command.Service<MarkAllRead>()("team-chat/native/MarkAllRead", { invalidates: () => [WorkspaceTag, MessagesTag] }) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => () => chat.markAllRead))
}

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	content: { paddingBottom: t.space.xl },
	bar: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: t.space.lg, paddingTop: t.space.sm },
	group: { paddingBottom: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingStart: t.space.lg, paddingEnd: t.space.sm, paddingTop: t.space.md },
	name: { flex: 1, minHeight: t.density.control, justifyContent: "center" },
	nameText: { ...t.type.cardTitle, color: t.color.fg },
	pressed: { opacity: 0.6 },
	empty: { flex: 1, justifyContent: "center" },
} as const))

export const UnreadsScreen = Native.component({
	name: "UnreadsScreen",
	props: Schema.Struct({}),
	// conversations marked read here, hidden before the refetch
	model: Schema.Struct({ read: Schema.Array(Schema.String), all: Schema.Boolean }),
	message: UnreadsScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { unreads: { query: GetUnreads, args: () => ({}) } },
}).make({
	init: () => ({ read: [], all: false }),
	update: {
		PressedConversation: ($, { id }) => $.run(Router.push(TeamChatRoute, TeamChatRoute.Conversation({ params: { id } })).pipe(Command.asNoop)),
		PressedMarkRead: ($, { conversation, message }) => $.evolve({ read: (all) => [...all, conversation] }).run(MarkConversationRead.make({ conversation, message })),
		PressedMarkAllRead: ($) => $.evolve({ all: () => true }).run(MarkAllRead.make()),
		PressedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const read = new Set(model.read)
		return h.view.style(s.screen).prop("testID", "unreads").children(
			Loaded(h, h.queries.unreads, {
				label: "Loading unreads",
				failed: "Couldn't load your unreads.",
				retry: UnreadsScreenMessage.PressedRetry(),
				ready: (groups) => {
					const left = model.all ? [] : groups.filter((g) => !read.has(g.conversation.id) && g.messages.length > 0)
					if (left.length === 0) {
						return h.view.style(s.empty).children(EmptyState(h, { title: "You're all caught up", hint: "New messages show here.", headingLevel: 2 }))
					}
					return h.scroll.contentContainerStyle(s.content).children(
						h.view.style(s.bar).children(Button(h, { label: "Mark all read", emphasis: "ghost", onPress: UnreadsScreenMessage.PressedMarkAllRead() })),
						...left.map(({ conversation, messages }) => {
							const title = conversationTitle(conversation)
							const last = messages.at(-1)!
							return h.view.key(conversation.id).style(s.group).prop("testID", `unread-${conversation.id}`).children(
								h.view.style(s.head).children(
									Pressable(h, { onPress: UnreadsScreenMessage.PressedConversation({ id: conversation.id }), props: { ...pressFeedback(s.pressed) } })
										.style(s.name)
										.prop("role", "link")
										.prop("accessibilityLabel", `${title}, ${messages.length} new`)
										.children(h.text.style(s.nameText).prop("numberOfLines", 1).children(title)),
									Button(h, { label: "Mark read", size: "sm", emphasis: "ghost", onPress: UnreadsScreenMessage.PressedMarkRead({ conversation: conversation.id, message: last.id }) }),
								),
								...messages.map((m, i) => MessageRow(h, m, messages[i - 1], {})),
							)
						}),
					)
				},
			}),
		)
	},
})
