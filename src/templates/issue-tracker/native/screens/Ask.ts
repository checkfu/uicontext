import * as Native from "@effect/ui-native/Native"
import { Component } from "effect/ui"
import { AsyncResult } from "effect/reactivity"
import { Layer } from "effect"
import { only } from "../../../../Emit.ts"
import { AiInputs } from "../../../../native/AiInputs.ts"
import { Approval } from "../../../../native/Approval.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { Chip, ChipList } from "../../../../native/Chip.ts"
import { SourceList } from "../../../../native/Cite.ts"
import { Composer } from "../../../../native/Composer.ts"
import { ChatScreen, ConversationView } from "../../../../native/Conversation.ts"
import { ConversationList } from "../../../../native/ConversationList.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { SkeletonList } from "../../../../native/Skeleton.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { timeZone } from "../../../shared/clock.ts"
import { aboutLine, answering, AskLogic, AskMessage, askOn, chatOf, citationsOf, messagesOf } from "../../ask.ts"
import { starters, writeApproval } from "../../domain/Ask.ts"
import { me } from "../../domain/Issue.ts"
import { AskWorkspace, ChangeChat, ListChats } from "../../queries/Ask.ts"
import { GetCredits } from "../../queries/Credits.ts"
import { AskLive } from "../../services/Ask.ts"
import { CreditsLive } from "../../services/Credits.ts"

// Ask on a phone: the browser's (../../ask.ts) with the kit's phone chat. The conversation fills the
// screen and the composer stays above the keyboard; past chats open in a sheet, and a proposed
// change waits in a card a thumb can reach.

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	about: { ...t.type.meta, color: t.color.muted, flex: 1 },
	body: { flex: 1 },
	empty: { flex: 1, justifyContent: "center", padding: t.space.lg },
	approvals: { gap: t.space.md, paddingHorizontal: t.space.lg, paddingBottom: t.space.md },
	notice: { paddingHorizontal: t.space.lg, paddingTop: t.space.md },
	composer: { gap: t.space.sm },
	prompts: { flexShrink: 1, alignSelf: "stretch", justifyContent: "center" },
} as const))

const AskScreenNoDeps = Native.component(AskLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const chat = chatOf(h.queries.chats, model.chat)
		const chats = AsyncResult.isSuccess(h.queries.chats) ? h.queries.chats.value : []
		const on = askOn(h.queries.credits)
		const scope = chat?.scope ?? h.props.scope
		const about = aboutLine(chat, h.props.scope, h.props.scope.kind === "workspace" ? null : h.props.scope.ref)
		const loading = model.chat !== null && chat === null && !AsyncResult.isSuccess(h.queries.chats)
		const approvals = chat === null ? [] : chat.turns.filter((t) => t.write?.status === "waiting").map((t) => writeApproval(chat.id, t, me)).filter((a) => a !== null)
		const body = loading
			? h.view.style(s.body).children(SkeletonList(h, { label: "Loading the chat", count: 4 }))
			: chat === null && model.asking === null
				? h.view.style(s.empty).children(EmptyState(h, {
					title: scope.kind === "workspace" ? "Ask about the workspace" : `Ask about this ${scope.kind}`,
					hint: "Answers come from what's here, with the issues they lean on cited. A change waits for your Confirm.",
					headingLevel: 2,
					actions: ChipList(h, { label: "Suggestions" }, starters(scope.kind).map((text, i) => Chip(h, { label: text, onPress: AskMessage.Sent({ text, request: `starter-${i}` }) }).key(`starter-${i}`))).style(s.prompts),
				}))
				: ConversationView(h, {
					key: `chat:${chat?.id ?? "new"}`,
					props: { messages: messagesOf(chat, model.asking, model.rated, h.props.now), me: me.id, label: "Chat", actionsBelow: true, timeZone },
					onEmit: only({ RequestedAction: ({ message, action, choice }) => AskMessage.Acted({ message, action, ...(choice === undefined ? {} : { choice }) }) }),
				})
		return h.view.style(s.screen).prop("testID", "ask").children(
			ChatScreen(h, {
				thread: h.view.style(s.body).children(
					h.view.style(s.head).children(
						h.text.style(s.about).prop("numberOfLines", 1).children(about ?? "The whole workspace"),
						chats.length > 0 && Button(h, { label: "Chats", size: "sm", emphasis: "ghost", onPress: AskMessage.ShowedHistory({ open: true }), testID: "ask-history" }),
						Button(h, { label: "New chat", size: "sm", emphasis: "ghost", onPress: AskMessage.Opened({ chat: null }), testID: "ask-new" }),
					),
					!on && h.view.style(s.notice).children(Callout(h, { tone: "warning" }, "Ask is switched off. An admin turns it on under Settings, Credits.")),
					body,
					approvals.length > 0 && h.view.style(s.approvals).children(...approvals.map((a) => h.view.key(a.id).children(Approval(h, {
						key: `approval:${a.id}`,
						props: { ...a, outcome: model.outcome?.request === a.id ? model.outcome : null },
						onEmit: only({ RequestedPick: ({ choice }) => AskMessage.Picked({ approval: a.id, choice }) }),
					})))),
				),
				composer: h.view.style(s.composer).children(
					AiInputs(h, {
						key: "inputs",
						props: { inputs: model.inputs, disabled: answering(model.asking) || !on },
						onEmit: { Added: ({ inputs }) => AskMessage.Attached({ inputs }), Removed: ({ id }) => AskMessage.Detached({ id }) },
					}),
					Composer(h, {
						key: "composer",
						props: {
							label: "Ask a question",
							placeholder: scope.kind === "workspace" ? "Ask about the workspace" : `Ask about this ${scope.kind}`,
							disabledReason: on ? null : "Ask is switched off.",
							outcome: model.send,
							running: answering(model.asking) && model.asking?.turn !== null,
						},
						onEmit: only({ RequestedSend: ({ text, request }) => AskMessage.Sent({ text, request: request ?? "send" }), RequestedStop: () => AskMessage.PressedStop() }),
					}),
				),
			}),
			Sheet(h, {
				key: "history",
				open: model.history,
				title: "Chats",
				onOpenChange: (open) => AskMessage.ShowedHistory({ open }),
				children: ConversationList(h, {
					key: "chats",
					props: { conversations: chats.map((c) => ({ id: c.id, title: c.title, updatedAt: c.at })), ...(model.chat === null ? {} : { current: model.chat }), now: h.props.now, timeZone, share: false },
					onEmit: only({ RequestedOpen: ({ id }) => AskMessage.Opened({ chat: id }), RequestedDelete: ({ id }) => AskMessage.Deleted({ chat: id }) }),
				}),
			}),
			Sheet(h, {
				key: "sources",
				open: model.sources !== null,
				title: "Sources",
				onOpenChange: (open) => (open ? undefined : AskMessage.ShowedSources({ turn: null })),
				children: SourceList(h, { citations: citationsOf(chat, model.asking, model.sources), onOpen: (id) => AskMessage.OpenedCitation({ turn: model.sources ?? "", citation: id }) }),
			}),
		)
	},
})

export const AskScreen = AskScreenNoDeps.pipe(Component.provide(Layer.mergeAll(
	Layer.mergeAll(ListChats.layer, AskWorkspace.layer, ChangeChat.layer).pipe(Layer.provide(AskLive)),
	GetCredits.layer.pipe(Layer.provide(CreditsLive)),
)))
