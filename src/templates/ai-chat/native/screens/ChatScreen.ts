import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Duration, Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Citation, type ConversationMessage, type MessageAction, ToolCall } from "../../../../Conversation.core.ts"
import { Effort, Rating } from "../../../../domain/Chat.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../locale/key.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { Chip, ChipList } from "../../../../native/Chip.ts"
import { Composer } from "../../../../native/Composer.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Menu } from "../../../../native/Menu.ts"
import { ChatScreen as ChatLayout, ConversationView } from "../../../../native/Conversation.ts"
import { SkeletonList } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { ArtifactKind, type ChatNode, ChatsTag, type Conversation, pathOf, ROOT, SettingsTag, siblingOf } from "../../domain/Chat.ts"
import { GetConversation } from "../../queries/GetConversation.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ReloadChats } from "../../queries/ReloadChats.ts"
import { Chats } from "../../services/Chats.ts"
import { suggestions } from "../../services/seed.ts"
import { rateAnswer } from "../../writes.ts"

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
	/** a message's action, from its sheet or the row under the newest answer */
	RequestedAction: { message: Schema.String, action: Schema.String, body: Schema.optional(Schema.String), choice: Schema.optional(Schema.String), reasons: Schema.optional(Schema.Array(Schema.String)) },
	SettledChange: {},
	FailedChange: {},
	PressedDismissNotice: {},
	/** the model and effort pickers above the composer */
	PickedModel: { model: Schema.String },
	PressedDefaultModel: {},
	PickedEffort: { effort: Schema.String },
})

/** Streams the answer in as it's written. Stopping it interrupts the stream; the service keeps what arrived. */
export class AskAssistant extends Command.Service<AskAssistant>()("ai-chat/native/AskAssistant", {
	args: {
		conversation: Schema.String,
		model: Schema.String,
		/** the person's new message; left out to answer `reply.parent` again */
		user: Schema.optional(Schema.Struct({ id: Schema.String, parent: Schema.NullOr(Schema.String), body: Schema.String })),
		reply: Schema.Struct({ id: Schema.String, parent: Schema.String }),
		/** how hard a reasoning model thinks */
		effort: Schema.optional(Effort),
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

const settled = <A, E>(effect: Effect.Effect<A, E>) =>
	effect.pipe(Effect.match({ onSuccess: () => ChatScreenMessage.SettledChange(), onFailure: () => ChatScreenMessage.FailedChange() }))

/** Shows another version of a reply, or of an edited message, and keeps it shown. */
export class SelectVersion extends Command.Service<SelectVersion>()("ai-chat/native/SelectVersion", {
	args: { conversation: Schema.String, parent: Schema.String, child: Schema.String }, success: ChatScreenMessage, mode: "queue", invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ conversation, parent, child }) => settled(chats.select(conversation, parent, child))))
}

/** A thumbs up or down on an answer, or what was wrong with it. */
export class RateAnswer extends Command.Service<RateAnswer>()("ai-chat/native/RateAnswer", {
	args: { conversation: Schema.String, message: Schema.String, rating: Schema.NullOr(Rating), reasons: Schema.Array(Schema.String), comment: Schema.String },
	success: ChatScreenMessage, mode: "queue", invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => (args) => settled(rateAnswer(chats, args))))
}

/** Answers the rest of a stored chat with another model. */
export class ChangeModel extends Command.Service<ChangeModel>()("ai-chat/native/ChangeModel", {
	args: { conversation: Schema.String, model: Schema.String }, success: ChatScreenMessage, mode: "switch", invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ conversation, model }) => settled(chats.setModel(conversation, model))))
}

/** Makes a model the one new chats start with. */
export class SaveDefaultModel extends Command.Service<SaveDefaultModel>()("ai-chat/native/SaveDefaultModel", {
	args: { model: Schema.String }, success: ChatScreenMessage, invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ model }) =>
		settled(Effect.flatMap(chats.settings, (settings) => chats.saveSettings({ ...settings, defaultModel: model })))))
}

const efforts: ReadonlyArray<{ readonly value: Effort; readonly label: string }> = [{ value: "low", label: "Low" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" }]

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
	notice: { marginHorizontal: t.space.lg, marginBottom: t.space.sm },
	pickers: { flexDirection: "row", gap: t.space.xs, paddingHorizontal: t.space.sm },
} as const))

/** Every message, stored and on its way, and the path shown: the version picked under each parent. */
const treeOf = (conversation: Conversation | undefined, working: Working | null, chosen: Readonly<Record<string, string>> = {}) => {
	const nodes: Array<ChatNode> = [...(conversation?.nodes ?? [])]
	const has = new Set(nodes.map((n) => n.id))
	const picked: Record<string, string> = { ...chosen }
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
	return { nodes, path: pathOf(nodes, conversation?.selected ?? {}, picked) }
}

const you = { id: "you", name: "You", kind: "person" as const }
const assistant = { id: "assistant", name: "Assistant", kind: "agent" as const }

const ChatModel = Schema.Struct({
	working: Schema.NullOr(Working),
	sent: Schema.Number,
	/** the version shown under each parent, before the stored chat has the switch */
	picked: Schema.Record(Schema.String, Schema.String),
	/** ratings given here, before the stored chat has them */
	rated: Schema.Record(Schema.String, Schema.NullOr(Rating)),
	notice: Schema.NullOr(Schema.String),
	/** a model picked before the chat is stored, which then keeps its own */
	model: Schema.NullOr(Schema.String),
	effort: Effort,
})
type ChatModel = typeof ChatModel.Type

/**
 * Sends the person's message after `parent`, the end of the path or an edited message's parent, to
 * `model`, and asks for an answer: the next model, and the commands to run.
 */
const ask = (state: ChatModel, chat: { readonly id: string; readonly now: string }, model: string, text: string, parent: string | null) => {
	const body = text.trim()
	if (body === "" || state.working?.status === "running") return undefined
	const userId = `${chat.id}-m${Date.parse(chat.now).toString(36)}-${state.sent}`
	const user = { id: userId, parent, body }
	const reply = { id: `${userId}-a`, parent: userId }
	return {
		model: { ...state, sent: state.sent + 1, notice: null, working: { id: reply.id, parent: userId, user, model, body: "", thinking: false, steps: [], sources: 0, status: "running" as const } },
		commands: [AskAssistant.make({ conversation: chat.id, model, user, reply, effort: state.effort }), RefreshChats.make()] as const,
	}
}

/** The model the next answer comes from: the one picked here, the chat's own, or the default. */
const currentModel = (stored: Conversation | undefined, state: ChatModel, settings: AsyncResult.AsyncResult<{ readonly settings: { readonly defaultModel: string } }, unknown>) =>
	state.model ?? stored?.model ?? AsyncResult.getOrElse(settings, () => undefined)?.settings.defaultModel ?? "quill-4"

export const ChatScreen = Native.component({
	name: "ChatScreen",
	props: Schema.Struct({
		id: Schema.String,
		/** a new chat, not stored until its first message */
		fresh: Schema.Boolean,
		now: Schema.String,
	}),
	model: ChatModel,
	message: ChatScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		conversation: { query: GetConversation, args: ({ props, model }) => (props.fresh && model.sent === 0 ? undefined : { id: props.id }) },
		settings: { query: GetSettings, args: () => ({}) },
	},
}).make({
	init: () => ({ working: null, sent: 0, picked: {}, rated: {}, notice: null, model: null, effort: "medium" }),
	update: {
		Sent: ($, { text }) => {
			const stored = AsyncResult.getOrElse($.queries.conversation, () => undefined)
			const modelOf = () => currentModel(stored, $.model, $.queries.settings)
			const next = ask($.model, $.props, modelOf(), text, treeOf(stored, $.model.working, $.model.picked).path.at(-1)?.node.id ?? null)
			return next === undefined ? $.model : $.set(next.model).run(...next.commands)
		},
		RequestedAction: ($, { message, action, body, choice, reasons }) => {
			const stored = AsyncResult.getOrElse($.queries.conversation, () => undefined)
			const { nodes } = treeOf(stored, $.model.working, $.model.picked)
			const node = nodes.find((n) => n.id === message)
			if (node === undefined) return $.model
			const modelOf = () => currentModel(stored, $.model, $.queries.settings)
			switch (action) {
				case "retry": {
					if (node.parent === null || $.model.working?.status === "running") return $.model
					const model = choice ?? node.model ?? modelOf()
					const reply = { id: `${node.parent}-r${Date.parse($.props.now).toString(36)}-${$.model.sent}`, parent: node.parent }
					return $.evolve({
						sent: (n) => n + 1,
						working: () => ({ id: reply.id, parent: reply.parent, user: null, model, body: "", thinking: false, steps: [], sources: 0, status: "running" as const }),
					}).run(AskAssistant.make({ conversation: $.props.id, model, reply, effort: $.model.effort }), RefreshChats.make())
				}
				// an edit is a new version of the message, answered again; the old one stays a version back
				case "edit": {
					const next = body === undefined ? undefined : ask($.model, $.props, modelOf(), body, node.parent)
					return next === undefined ? $.model : $.set(next.model).run(...next.commands)
				}
				case "previous-branch":
				case "next-branch": {
					const sibling = siblingOf(nodes, message, action === "previous-branch" ? -1 : 1)
					if (sibling === undefined) return $.model
					const parent = node.parent ?? ROOT
					return $.evolve({ picked: (all) => ({ ...all, [parent]: sibling.id }) })
						.run(SelectVersion.make({ conversation: $.props.id, parent, child: sibling.id }))
				}
				case "good":
				case "bad": {
					const current = message in $.model.rated ? $.model.rated[message] : node.feedback
					const rating = current === action ? null : action
					return $.evolve({ rated: (all) => ({ ...all, [message]: rating }) })
						.run(RateAnswer.make({ conversation: $.props.id, message, rating, reasons: [], comment: "" }))
				}
				case "feedback":
					return $.run(RateAnswer.make({ conversation: $.props.id, message, rating: "bad", reasons: reasons ?? [], comment: body ?? "" }))
				default:
					return $.model
			}
		},
		SettledChange: ($) => $.model,
		FailedChange: ($) => $.evolve({ notice: () => "That didn't save. Try again." }),
		PressedDismissNotice: ($) => $.evolve({ notice: () => null }),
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
		// a stored chat answers with the new model from here on; a new one starts with it
		PickedModel: ($, { model }) => {
			const stored = AsyncResult.getOrElse($.queries.conversation, () => undefined)
			return stored === undefined ? $.evolve({ model }) : $.evolve({ model }).run(ChangeModel.make({ conversation: $.props.id, model }))
		},
		PressedDefaultModel: ($) => $.run(SaveDefaultModel.make({ model: currentModel(AsyncResult.getOrElse($.queries.conversation, () => undefined), $.model, $.queries.settings) })),
		PickedEffort: ($, { effort }) => (Schema.is(Effort)(effort) ? $.evolve({ effort }) : $.model),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.conversation
		const working = model.working
		const running = working?.status === "running"
		const failed = !h.props.fresh && AsyncResult.isFailure(result) && working === null
		const loading = !h.props.fresh && !AsyncResult.isSuccess(result) && !failed && working === null
		const { path } = treeOf(AsyncResult.getOrElse(result, () => undefined), working, model.picked)
		const settingsValue = AsyncResult.getOrElse(h.queries.settings, () => undefined)
		const models = settingsValue?.models ?? []
		const current = currentModel(AsyncResult.getOrElse(result, () => undefined), model, h.queries.settings)
		const currentName = models.find((m) => m.id === current)?.name ?? current
		const thinks = models.find((m) => m.id === current)?.capabilities.includes("reasoning") === true
		const pickers = models.length > 0 && h.view.style(s.pickers).children(
			Menu(h, {
				key: "model",
				props: {
					label: currentName,
					size: "sm",
					emphasis: "ghost",
					icon: "chevron",
					entries: [
						{ _tag: "Radio", group: "model", label: "Model", value: current, options: models.map((m) => ({ value: m.id, label: m.name })) },
						...(settingsValue?.settings.defaultModel === current ? [] : [{ _tag: "Item" as const, value: "default", label: `Use ${currentName} for new chats` }]),
					],
				},
				onEmit: only({
					RequestedPickRadio: ({ value }) => ChatScreenMessage.PickedModel({ model: value }),
					RequestedPick: () => ChatScreenMessage.PressedDefaultModel(),
				}),
			}),
			thinks && Menu(h, {
				key: "effort",
				props: {
					label: `Effort: ${efforts.find((e) => e.value === model.effort)?.label ?? model.effort}`,
					size: "sm",
					emphasis: "ghost",
					icon: "chevron",
					entries: [{ _tag: "Radio", group: "effort", label: "Effort", value: model.effort, options: efforts }],
				},
				onEmit: only({ RequestedPickRadio: ({ value }) => ChatScreenMessage.PickedEffort({ effort: value }) }),
			}),
		)
		const messages = path.map(({ node, index, count }): ConversationMessage => {
			const live = working !== null && working.status === "running" && working.id === node.id
			const steps = node.steps ?? []
			const mine = node.role === "user"
			const feedback = node.id in model.rated ? model.rated[node.id] ?? undefined : node.feedback
			const others = models.filter((m) => m.id !== node.model)
			// the browser's actions, less the ones a phone has no place for yet: copy and read aloud
			const actions: ReadonlyArray<MessageAction> = live || running ? [] : mine
				? [{ id: "edit", label: "Edit" }]
				: [
					{ id: "retry", label: "Try again", ...(others.length === 0 ? {} : { choices: others.map((m) => ({ id: m.id, label: m.name })) }) },
					{ id: "good", label: "Good answer", pressed: feedback === "good" },
					{ id: "bad", label: "Bad answer", pressed: feedback === "bad" },
				]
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
				...(feedback === undefined ? {} : { feedback }),
				...(count > 1 ? { branch: { index, count } } : {}),
				actions,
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
							onEmit: { RequestedAction: (event) => ChatScreenMessage.RequestedAction(event) },
						})
		return h.view.style(s.screen).prop("testID", `chat-${h.props.id}`).children(
			ChatLayout(h, {
				thread: model.notice === null ? body : h.view.style({ flex: 1 }).children(
					body,
					h.view.style(s.notice).children(Callout(h, { tone: "danger" }, h.view.style({ flexDirection: "row", alignItems: "center", gap: themeOf(h).space.md }).children(
						h.text.style({ flex: 1 }).children(model.notice),
						Button(h, { label: "Dismiss", size: "sm", emphasis: "ghost", onPress: ChatScreenMessage.PressedDismissNotice() }),
					))),
				),
				composer: h.view.children(pickers, Composer(h, {
					key: "composer",
					props: { label: "Message the assistant", placeholder: "Ask anything", running, autoFocus: h.props.fresh },
					onEmit: only({
						RequestedSend: ({ text }) => ChatScreenMessage.Sent({ text }),
						RequestedStop: () => ChatScreenMessage.PressedStop(),
					}),
				})),
			}),
		)
	},
})
