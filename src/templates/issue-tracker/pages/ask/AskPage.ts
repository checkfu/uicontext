import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AiInputs } from "../../../../AiInputs.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { Approval } from "../../../../Approval.ts"
import { buttonStyle } from "../../../../Button.ts"
import { Callout } from "../../../../Callout.ts"
import { SourceList } from "../../../../Cite.ts"
import { ConversationList } from "../../../../chat/ConversationList.ts"
import { PromptSuggestions } from "../../../../chat/PromptSuggestions.ts"
import { Composer } from "../../../../Composer.ts"
import { ConversationView } from "../../../../Conversation.ts"
import { only } from "../../../../Emit.ts"
import { Menu } from "../../../../Menu.ts"
import { Sheet } from "../../../../Sheet.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { aboutLine, answering, AskLogic, AskMessage, askOn, chatOf, citationsOf, messagesOf } from "../../ask.ts"
import { starters, workspaceScope, writeApproval } from "../../domain/Ask.ts"
import { me } from "../../domain/Issue.ts"
import { AskWorkspace, ChangeChat, ListChats } from "../../queries/Ask.ts"
import { GetCredits } from "../../queries/Credits.ts"
import { askHref, SIDEBAR } from "../../routes.ts"
import { AskLive } from "../../services/Ask.ts"
import { CreditsLive } from "../../services/Credits.ts"
import { timeZone } from "../../../shared/clock.ts"

// `/ask`: questions about the workspace, or the issue, cycle or project it was opened from. Answers
// cite the issues they lean on, with a thumb under each; a change waits for Confirm. Past chats sit
// beside it where there's room. What it does is ../../ask.ts, shared with the phone.

const CHAT_ID = "chat-id"

const styles = stylex.create({
	split: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 900px)": "240px minmax(0, 1fr)" }, flexGrow: 1, minHeight: 0 },
	history: {
		display: { default: "none", "@container (min-width: 900px)": "flex" }, flexDirection: "column", minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: space.md,
		borderInlineEndWidth: stroke.hairline, borderInlineEndStyle: "solid", borderInlineEndColor: color.line,
	},
	historyMenu: { display: { default: "contents", "@container (min-width: 900px)": "none" } },
	chat: { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 },
	thread: { display: "flex", flexDirection: "column", gap: space.lg, width: "100%", maxWidth: 760, marginInline: "auto", padding: space.lg, boxSizing: "border-box" },
	about: { display: "flex", alignItems: "center", gap: space.sm, margin: 0, fontSize: font.sm, color: color.muted, minWidth: 0 },
	aboutText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	hello: { display: "grid", justifyItems: "center", gap: space.md, paddingBlock: space.xxl, textAlign: "center" },
	helloTitle: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: "-0.01em" },
	helloHint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	composer: { display: "grid", gap: space.sm, width: "100%", maxWidth: 760, marginInline: "auto", paddingInline: space.lg, paddingBottom: space.lg, boxSizing: "border-box", flexShrink: 0 },
})

const AskPageNoDeps = Html.component(AskLogic).make({
	view: (h, model) => {
		const chat = chatOf(h.queries.chats, model.chat)
		const chats = AsyncResult.isSuccess(h.queries.chats) ? h.queries.chats.value : []
		const on = askOn(h.queries.credits)
		const scope = chat?.scope ?? h.props.scope
		const about = aboutLine(chat, h.props.scope, h.props.scope.kind === "workspace" ? null : h.props.scope.ref)
		const loading = model.chat !== null && chat === null && !AsyncResult.isSuccess(h.queries.chats)
		const empty = chat === null && model.asking === null
		const approvals = chat === null ? [] : chat.turns.filter((t) => t.write?.status === "waiting").map((t) => writeApproval(chat.id, t, me)).filter((a) => a !== null)
		const thread = h.div.attrs(sx(styles.thread)).children(
			about !== null && h.p.attrs(sx(styles.about)).children(h.span.attrs(sx(styles.aboutText)).children(about)),
			!on && Callout(h, { tone: "warning" }, "Ask is switched off. An admin turns it on under Settings, Credits."),
			loading ? SkeletonList(h, { label: "Loading the chat", count: 4 })
				: empty ? h.div.attrs(sx(styles.hello)).children(
					h.h2.attrs(sx(styles.helloTitle)).children(scope.kind === "workspace" ? "Ask about the workspace" : `Ask about this ${scope.kind}`),
					h.p.attrs(sx(styles.helloHint)).children("Answers come from what's here, with the issues they lean on cited. A change waits for your Confirm."),
					PromptSuggestions(h, {
						variant: "chips",
						suggestions: starters(scope.kind).map((s, i) => ({ id: `starter-${i}`, title: s })),
						onSelect: (s) => AskMessage.Sent({ text: s.title, request: s.id }),
					}),
				)
				: ConversationView(h, {
					key: `chat:${chat?.id ?? "new"}`,
					props: { messages: messagesOf(chat, model.asking, model.rated, h.props.now), me: me.id, label: "Chat", actionsBelow: true, timeZone },
					onEmit: only({ RequestedAction: ({ message, action, choice }) => AskMessage.Acted({ message, action, ...(choice === undefined ? {} : { choice }) }) }),
				}),
			...approvals.map((a) => Approval(h, {
				key: `approval:${a.id}`,
				props: { ...a, outcome: model.outcome?.request === a.id ? model.outcome : null },
				onEmit: only({ RequestedPick: ({ choice }) => AskMessage.Picked({ approval: a.id, choice }) }),
			})),
		)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, {
				sidebarId: SIDEBAR,
				trail: [{ label: "Ask" }],
				actions: [
					// the history's stand-in where it doesn't fit beside the chat
					chats.length > 0 && h.span.attrs(sx(styles.historyMenu)).children(Menu(h, {
						key: "history",
						props: { label: "Chats", entries: chats.map((c) => ({ _tag: "Item" as const, value: c.id, label: c.title })), emphasis: "ghost", size: "sm", align: "end" },
						onEmit: only({ RequestedPick: ({ value }) => AskMessage.Opened({ chat: value }) }),
					})),
					h.a.attrs({ href: askHref(h.props.scope), ...sx(...buttonStyle({ size: "sm" })) }).children("New chat"),
				],
			}),
			h.div.attrs(sx(styles.split)).children(
				h.nav.attrs({ "aria-label": "Chats", ...sx(styles.history) }).children(ConversationList(h, {
					key: "chats",
					props: {
						conversations: chats.map((c) => ({ id: c.id, title: c.title, updatedAt: c.at })),
						...(model.chat === null ? {} : { current: model.chat }),
						now: h.props.now,
						timeZone,
						href: askHref(workspaceScope, CHAT_ID).replace(CHAT_ID, ":id"),
						share: false,
					},
					onEmit: only({ RequestedDelete: ({ id }) => AskMessage.Deleted({ chat: id }) }),
				})),
				h.div.attrs(sx(styles.chat)).children(
					h.div.attrs(sx(frame.scroll)).children(thread),
					h.div.attrs(sx(styles.composer)).children(
						AiInputs(h, {
							key: "inputs",
							props: { inputs: model.inputs, disabled: answering(model.asking) || !on },
							onEmit: { Added: ({ inputs }) => AskMessage.Attached({ inputs }), Removed: ({ id }) => AskMessage.Detached({ id }) },
						}),
						Composer(h, {
							key: "composer",
							props: {
								label: "Ask a question",
								placeholder: scope.kind === "workspace" ? "Ask about anything in the workspace" : `Ask about this ${scope.kind}`,
								autoFocus: true,
								hints: false,
								disabledReason: on ? null : "Ask is switched off.",
								outcome: model.send,
								running: answering(model.asking) && model.asking?.turn !== null,
							},
							onEmit: only({ RequestedSend: ({ text, request }) => AskMessage.Sent({ text, request: request ?? "send" }), RequestedStop: () => AskMessage.PressedStop() }),
						}),
					),
				),
			),
			Sheet(h, {
				key: "sources",
				open: model.sources !== null,
				title: "Sources",
				size: "sm",
				onOpenChange: (open) => (open ? undefined : AskMessage.ShowedSources({ turn: null })),
				children: SourceList(h, { citations: citationsOf(chat, model.asking, model.sources), inApp: true }),
			}),
		)
	},
})

export const AskPage = AskPageNoDeps.pipe(Component.provide(Layer.mergeAll(
	Layer.mergeAll(ListChats.layer, AskWorkspace.layer, ChangeChat.layer).pipe(Layer.provide(AskLive)),
	GetCredits.layer.pipe(Layer.provide(CreditsLive)),
)))
