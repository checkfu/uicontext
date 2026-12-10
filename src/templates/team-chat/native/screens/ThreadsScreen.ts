import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatCount, formatNumber } from "../../../../domain/Format.ts"
import { localeSource } from "../../../../locale/key.ts"
import { BarButtons } from "../../../../native/BarActions.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { GetThreads, ReadAllThreads, ReadThread } from "../../queries/Threads.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { TeamChatRoute } from "../../routes.ts"
import { Loaded } from "../Loaded.ts"
import { MessageRow } from "../MessageRow.ts"
import { conversationTitle } from "./ConversationScreen.ts"

// Threads on a phone: the threads the reader follows, newest reply first, each with what started it
// and its newest reply. A press opens the thread to read and reply; Mark read and Mark all read (in
// the bar) clear the new marks.

export const ThreadsScreenMessage = UiSchema.TaggedEnum({
	PressedThread: { conversation: Schema.String, parent: Schema.String },
	PressedMarkRead: { parent: Schema.String },
	PressedMarkAllRead: {},
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	content: { paddingBottom: t.space.xl },
	thread: { paddingBottom: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingStart: t.space.lg, paddingEnd: t.space.sm, paddingTop: t.space.md, minHeight: t.density.control },
	where: { ...t.type.cardTitle, color: t.color.fg, flexShrink: 1 },
	fresh: { ...t.type.meta, color: t.color.accent, fontWeight: t.weight.semibold },
	spacer: { flex: 1 },
	earlier: { ...t.type.meta, color: t.color.muted, paddingStart: t.space.lg + 32 + t.space.md, paddingTop: t.space.sm },
	pressed: { opacity: t.state.pressed },
	empty: { flex: 1, justifyContent: "center" },
} as const))

export const ThreadsScreen = Native.component({
	name: "ThreadsScreen",
	props: Schema.Struct({}),
	// threads marked read here, before the refetch says so
	model: Schema.Struct({ read: Schema.Array(Schema.String), all: Schema.Boolean }),
	message: ThreadsScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { threads: { query: GetThreads, args: () => ({}) } },
}).make({
	init: () => ({ read: [], all: false }),
	update: {
		PressedThread: ($, { conversation, parent }) => $.run(Router.push(TeamChatRoute, TeamChatRoute.Thread({ params: { id: conversation, thread: parent } })).pipe(Command.asNoop)),
		PressedMarkRead: ($, { parent }) => $.evolve({ read: (all) => [...all, parent] }).run(ReadThread.make({ parent })),
		PressedMarkAllRead: ($) => $.evolve({ all: () => true }).run(ReadAllThreads.make()),
		PressedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const read = new Set(model.read)
		return h.view.style(s.screen).prop("testID", "threads").children(
			Loaded(h, h.queries.threads, {
				label: "Loading threads",
				failed: "Couldn't load your threads.",
				retry: ThreadsScreenMessage.PressedRetry(),
				ready: (threads) => {
					if (threads.length === 0) {
						return h.view.style(s.empty).children(EmptyState(h, { title: "No threads yet", hint: "Threads you start, reply in or follow show here.", headingLevel: 2 }))
					}
					const unreadOf = (parent: string, unread: number) => (model.all || read.has(parent) ? 0 : unread)
					const anyNew = threads.some((t) => unreadOf(t.parent.id, t.unread) > 0)
					// Mark all read sits in the bar while any thread has new replies
					return BarButtons(h, {
						key: "bar",
						props: { actions: anyNew ? [{ id: "read-all", label: "Mark all read" }] : [] },
						onEmit: { Pressed: () => ThreadsScreenMessage.PressedMarkAllRead() },
						view: () => h.scroll.contentContainerStyle(s.content).children(
						...threads.map((t) => {
							const title = conversationTitle(t.conversation)
							const unread = unreadOf(t.parent.id, t.unread)
							const earlier = t.replies - 1
							return h.view.key(t.parent.id).style(s.thread).prop("testID", `followed-${t.parent.id}`).children(
								h.view.style(s.head).children(
									h.text.style(s.where).prop("numberOfLines", 1).children(title),
									unread > 0 && h.text.style(s.fresh).children(`${formatNumber(unread, "en-US")} new`),
									h.view.style(s.spacer),
									unread > 0 && Button(h, { label: "Mark read", size: "sm", emphasis: "ghost", onPress: ThreadsScreenMessage.PressedMarkRead({ parent: t.parent.id }) }),
								),
								Pressable(h, { onPress: ThreadsScreenMessage.PressedThread({ conversation: t.conversation.id, parent: t.parent.id }), props: { ...pressFeedback(s.pressed) } })
									.prop("role", "link")
									.prop("accessibilityLabel", `Thread in ${title}, ${formatCount(t.replies, "reply", "replies")}${unread > 0 ? `, ${unread} new` : ""}`)
									.children(
										MessageRow(h, t.parent, undefined, {}),
										earlier > 0 && h.text.style(s.earlier).children(earlier === 1 ? "1 earlier reply" : `${formatNumber(earlier, "en-US")} earlier replies`),
										MessageRow(h, t.last, undefined, {}),
									),
							)
						}),
						),
					})
				},
			}),
		)
	},
})
