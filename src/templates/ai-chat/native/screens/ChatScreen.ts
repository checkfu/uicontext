import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Duration, Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Citation, type ConversationMessage, ToolCall } from "../../../../Conversation.core.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../locale/key.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip, ChipList } from "../../../../native/Chip.ts"
import { Composer } from "../../../../native/Composer.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { ChatScreen as ChatLayout, ConversationView } from "../../../../native/Conversation.ts"
import { SkeletonList } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { ArtifactKind, type ChatNode, ChatsTag, type Conversation, pathOf, ROOT } from "../../domain/Chat.ts"
import { GetConversation } from "../../queries/GetConversation.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ReloadChats } from "../../queries/ReloadChats.ts"
import { Chats } from "../../services/Chats.ts"
import { suggestions } from "../../services/seed.ts"

// A chat on a phone: the native ConversationView, the reader's messages as bubbles on the end side,
// with the composer pinned above the keyboard. An answer streams in as it's written, thinking first
// and its tool calls above it; while it runs, Send is Stop. A new chat starts with an empty screen
// and takes its id from the app.

const ArtifactStart = Schema.Struct({ id: Schema.String, kind: ArtifactKind, title: Schema.String, language: Schema.String, version: Schema.Number })

export const ChatScreenMessage = UiSchema.TaggedEnum({
	Sent: { text: Schema.String },
	PressedStop: {},
	PressedRetry: {},
	StreamedAnswer: {
		id: Schema.String,
		chunk: Schema.Union([
			Schema.TaggedStruct("Thinking", { text: Schema.String }),
			Schema.TaggedStruct("Thought", { seconds: Schema.Number }),
			Schema.TaggedStruct("Step", { step: ToolCall }),
			Schema.TaggedStruct("Text", { text: Schema.String }),
			Schema.TaggedStruct("Sources", { citations: Schema.Array(Citation) }),
			Schema.TaggedStruct("ArtifactStarted", { artifact: ArtifactStart }),
			Schema.TaggedStruct("ArtifactText", { text: Schema.String }),
		]),
	},
	CompletedAnswer: { id: Schema.String },
})

/** Streams the answer in as it's written. Stopping it interrupts the stream; the service keeps what arrived. */
export class AskAssistant extends Command.Service<AskAssistant>()("ai-chat/native/AskAssistant", {
	args: {
		conversation: Schema.String,
		model: Schema.String,
		user: Schema.Struct({ id: Schema.String, parent: Schema.NullOr(Schema.String), body: Schema.String }),
		reply: Schema.Struct({ id: Schema.String, parent: Schema.String }),
	},
	success: ChatScreenMessage,
	stream: true,
	invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => (request) =>
		chats.ask(request).pipe(
			Stream.map((chunk) => ChatScreenMessage.StreamedAnswer({ id: request.reply.id, chunk })),
			Stream.concat(Stream.succeed(ChatScreenMessage.CompletedAnswer({ id: request.reply.id }))),
		)))
}

/** Asks for the chats again a moment after a change the stream doesn't report: a stop, a new chat. */
export class RefreshChats extends Command.Service<RefreshChats>()("ai-chat/native/RefreshChats", {
	invalidates: () => [ChatsTag], mode: "switch",
}) {
	static readonly layer = this.toLayer(() => Effect.sleep(Duration.millis(60)))
}

/** The answer being written, until the stored chat has it. */
const Working = Schema.Struct({
	id: Schema.String,
	parent: Schema.String,
	user: Schema.NullOr(Schema.Struct({ id: Schema.String, parent: Schema.NullOr(Schema.String), body: Schema.String })),
	model: Schema.String,
	body: Schema.String,
	thinking: Schema.Boolean,
	steps: Schema.Array(ToolCall),
	sources: Schema.Number,
	status: Schema.Literals(["running", "done", "stopped"]),
})
type Working = typeof Working.Type

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	empty: { flex: 1, justifyContent: "center" },
	prompts: { flexShrink: 1, justifyContent: "center" },
	loading: { padding: t.space.lg },
} as const))

/** Every message, stored and on its way, and which version shows under each parent. */
const treeOf = (conversation: Conversation | undefined, working: Working | null) => {
	const nodes: Array<ChatNode> = [...(conversation?.nodes ?? [])]
	const has = new Set(nodes.map((n) => n.id))
	const picked: Record<string, string> = {}
	if (working !== null && !has.has(working.id)) {
		if (working.user !== null && !has.has(working.user.id)) {
			nodes.push({ ...working.user, role: "user", at: "" })
			picked[working.user.parent ?? ROOT] = working.user.id
		}
		nodes.push({
			id: working.id, parent: working.parent, role: "assistant", body: working.body, at: "", model: working.model,
			...(working.steps.length === 0 ? {} : { steps: working.steps }),
			...(working.status === "stopped" ? { end: { status: "stopped" as const, reason: "Stopped" } } : {}),
		})
		picked[working.parent] = working.id
	}
	return pathOf(nodes, conversation?.selected ?? {}, picked).map((p) => p.node)
}

const you = { id: "you", name: "You", kind: "person" as const }
const assistant = { id: "assistant", name: "Assistant", kind: "agent" as const }

export const ChatScreen = Native.component({
	name: "ChatScreen",
	props: Schema.Struct({
		id: Schema.String,
		/** a new chat, not stored until its first message */
		fresh: Schema.Boolean,
		now: Schema.String,
	}),
	model: Schema.Struct({ working: Schema.NullOr(Working), sent: Schema.Number }),
	message: ChatScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		conversation: { query: GetConversation, args: ({ props, model }) => (props.fresh && model.sent === 0 ? undefined : { id: props.id }) },
		settings: { query: GetSettings, args: () => ({}) },
	},
}).make({
	init: () => ({ working: null, sent: 0 }),
	update: {
		Sent: ($, { text }) => {
			const body = text.trim()
			if (body === "" || $.model.working?.status === "running") return $.model
			const stored = AsyncResult.getOrElse($.queries.conversation, () => undefined)
			const settings = AsyncResult.getOrElse($.queries.settings, () => undefined)
			const model = stored?.model ?? settings?.settings.defaultModel ?? "quill-4"
			const parent = treeOf(stored, $.model.working).at(-1)?.id ?? null
			const userId = `${$.props.id}-m${Date.parse($.props.now).toString(36)}-${$.model.sent}`
			const user = { id: userId, parent, body }
			const reply = { id: `${userId}-a`, parent: userId }
			return $.evolve({
				sent: (n) => n + 1,
				working: () => ({ id: reply.id, parent: userId, user, model, body: "", thinking: false, steps: [], sources: 0, status: "running" as const }),
			}).run(AskAssistant.make({ conversation: $.props.id, model, user, reply }), RefreshChats.make())
		},
		PressedStop: ($) => {
			const w = $.model.working
			if (w?.status !== "running") return $.model
			return $.evolve({ working: () => ({ ...w, status: "stopped" as const }) }).run(Command.interrupt(AskAssistant), RefreshChats.make())
		},
		StreamedAnswer: ($, { id, chunk }) => {
			const w = $.model.working
			if (w === null || w.id !== id || w.status !== "running") return $.model
			switch (chunk._tag) {
				case "Thinking": return $.evolve({ working: () => ({ ...w, thinking: true }) })
				case "Step": return $.evolve({ working: () => ({ ...w, steps: [...w.steps.filter((s) => s.id !== chunk.step.id), chunk.step] }) })
				case "Text": return $.evolve({ working: () => ({ ...w, body: w.body + chunk.text }) })
				case "Sources": return $.evolve({ working: () => ({ ...w, sources: chunk.citations.length }) })
				default: return $.model
			}
		},
		CompletedAnswer: ($, { id }) => {
			const w = $.model.working
			return w === null || w.id !== id || w.status !== "running" ? $.model : $.evolve({ working: () => ({ ...w, status: "done" as const }) })
		},
		PressedRetry: ($) => $.run(ReloadChats.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.conversation
		const working = model.working
		const running = working?.status === "running"
		const failed = !h.props.fresh && AsyncResult.isFailure(result) && working === null
		const loading = !h.props.fresh && !AsyncResult.isSuccess(result) && !failed && working === null
		const path = treeOf(AsyncResult.getOrElse(result, () => undefined), working)
		const messages = path.map((node): ConversationMessage => {
			const live = working !== null && working.status === "running" && working.id === node.id
			const steps = node.steps ?? []
			return {
				id: node.id,
				actor: node.role === "user" ? you : assistant,
				body: node.body,
				at: node.at === "" ? h.props.now : node.at,
				...(live && node.body === "" && steps.length === 0 ? { reasoning: { thinking: true } } : {}),
				...(steps.length === 0 ? {} : { steps }),
				...(node.citations === undefined ? {} : { citations: node.citations }),
				...(node.end === undefined ? {} : { end: node.end }),
				...(live ? { streaming: true } : {}),
			}
		})
		const body = failed
			? h.view.style(s.empty).children(EmptyState(h, {
					title: "Couldn't load this chat.",
					hint: "Check your connection and try again.",
					actions: Button(h, { label: "Try again", onPress: ChatScreenMessage.PressedRetry() }),
				}))
			: loading
				? h.view.style(s.loading).children(SkeletonList(h, { label: "Loading the chat", count: 6 }))
				: path.length === 0
					? h.view.style(s.empty).children(EmptyState(h, {
						title: "How can I help today?",
						headingLevel: 2,
						// the browser's prompts: a press sends one
						actions: ChipList(h, { label: "Suggestions" }, suggestions.slice(0, 4).map((x) => Chip(h, { label: x.title, onPress: ChatScreenMessage.Sent({ text: x.prompt ?? x.title }) }).key(x.id))).style(s.prompts),
					}))
					: ConversationView(h, {
							key: "conversation",
							props: { messages, me: you.id, label: "Messages", actionsBelow: true },
							onEmit: only({ RequestedAction: () => undefined }),
						})
		return h.view.style(s.screen).prop("testID", `chat-${h.props.id}`).children(
			ChatLayout(h, {
				thread: body,
				composer: Composer(h, {
					key: "composer",
					props: { label: "Message the assistant", placeholder: "Ask anything", running, autoFocus: h.props.fresh },
					onEmit: only({
						RequestedSend: ({ text }) => ChatScreenMessage.Sent({ text }),
						RequestedStop: () => ChatScreenMessage.PressedStop(),
					}),
				}),
			}),
		)
	},
})
