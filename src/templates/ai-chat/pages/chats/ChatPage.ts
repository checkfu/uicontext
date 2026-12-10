import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Duration, Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { Effort, EffortPicker, ResearchToggle } from "../../../../chat/ComposerControls.ts"
import { ContextMeter } from "../../../../chat/ContextMeter.ts"
import { ModelPicker } from "../../../../chat/ModelPicker.ts"
import { PromptSuggestions, promptOf } from "../../../../chat/PromptSuggestions.ts"
import { speak } from "../../../../chat/ReadAloud.ts"
import { ShareConversation } from "../../../../chat/ShareConversation.ts"
import { VoiceInput } from "../../../../chat/VoiceInput.ts"
import { Dialog } from "../../../../Dialog.ts"
import { type ChatModel, Rating } from "../../../../domain/Chat.ts"
import { ArtifactPanel } from "../../../../Artifact.ts"
import { Citation, SourceList } from "../../../../Cite.ts"
import { Composer, ComposerFile } from "../../../../Composer.ts"
import { SidebarButton } from "../../../../AppShell.ts"
import { type ConversationMessage, ConversationView, type MessageAction, type MessageArtifact } from "../../../../Conversation.ts"
import { ConversationViewport } from "../../../../ConversationViewport.ts"
import { EmptyState } from "../../../../States.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx, liveRegion } from "../../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, tracking, weight } from "../../../../tokens.stylex.ts"
import { frame, FrameIcon } from "../../../../AppFrame.ts"
import { ProjectHome } from "../../components/ProjectHome.ts"
import { chatType } from "../../components/typography.ts"
import {
	ArtifactKind, type ChatArtifact, type ChatNode, ChatsTag, contextOf, type Conversation, pathOf, ROOT, siblingOf, ToolCall, usageOf,
} from "../../domain/Chat.ts"
import { GetConversation } from "../../queries/GetConversation.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListChats } from "../../queries/ListChats.ts"
import { ReloadChats } from "../../queries/ReloadChats.ts"
import { AiChatRoute, homeHref, projectHref } from "../../routes.ts"
import { rateAnswer } from "../../writes.ts"
import { Chats, ChatsLive } from "../../services/Chats.ts"
import { assistant, me, suggestions } from "../../services/seed.ts"
import { iconStroke } from "../../../../IconStroke.ts"
import { formatNumber } from "../../../../domain/Format.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../Locale.ts"

// `/`, `/p/:id` and `/c/:id`: one chat. An empty chat greets the person and offers prompts that each
// run a real answer; in a project, it opens on the project's home, with its chats and knowledge.
// From the first message on, the answer streams in under it, following the newest words until the
// person scrolls up. Tool calls fold into one past-tense row each, sources become numbered chips
// with a panel that lists them all, and a page, chart, document or component opens beside the chat
// as an artifact, with its Preview, its Code and every version. Stop keeps what was written. Retry
// writes another version, with this model or another; editing an earlier message branches from it.
// The composer takes files, talks, switches models and effort, and turns research on.

const ArtifactStart = Schema.Struct({ id: Schema.String, kind: ArtifactKind, title: Schema.String, language: Schema.String, version: Schema.Number })

export const ChatPageMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	SentComposer: { text: Schema.String, files: Schema.Array(ComposerFile) },
	/** an agent sends a message as the person */
	RequestedSend: { text: Schema.String },
	PickedSuggestion: { prompt: Schema.String },
	RequestedStopComposer: {},
	RequestedActionThread: { message: Schema.String, action: Schema.String, body: Schema.optional(Schema.String), choice: Schema.optional(Schema.String), reasons: Schema.optional(Schema.Array(Schema.String)) },
	PickedModel: { model: Schema.String },
	RequestedDefaultModel: { model: Schema.String },
	PickedEffort: { effort: Effort },
	ToggledResearch: {},
	RequestedSummaryContext: {},
	SpokeVoice: { audio: Schema.instanceOf(Blob), seconds: Schema.Number },
	FinishedVoice: { audio: Schema.instanceOf(Blob), seconds: Schema.Number },
	CancelledVoice: {},
	ClickedShare: {},
	RequestedCloseShare: {},
	RequestedLinkShare: { showName: Schema.Boolean },
	RequestedDeleteShare: {},
	RequestedViewPanel: { view: Schema.Literals(["preview", "code"]) },
	PickedVersionPanel: { version: Schema.String },
	RequestedClosePanel: {},
	ClickedClosePanel: {},
	ClickedClosePreview: {},
	ClickedDismissNotice: {},
	ClickedCancelQueued: {},
	StreamedAnswer: { id: Schema.String, chunk: Schema.Union([
		Schema.TaggedStruct("Thinking", { text: Schema.String }),
		Schema.TaggedStruct("Thought", { seconds: Schema.Number }),
		Schema.TaggedStruct("Step", { step: ToolCall }),
		Schema.TaggedStruct("Text", { text: Schema.String }),
		Schema.TaggedStruct("Sources", { citations: Schema.Array(Citation) }),
		Schema.TaggedStruct("ArtifactStarted", { artifact: ArtifactStart }),
		Schema.TaggedStruct("ArtifactText", { text: Schema.String }),
	]) },
	CompletedAnswer: { id: Schema.String },
	SucceededTranscribe: { text: Schema.String, final: Schema.Boolean },
	FailedTranscribe: { reason: Schema.String },
	CompletedReadAloud: { id: Schema.String, spoken: Schema.Boolean },
	SucceededShare: {},
	SucceededSummarize: { id: Schema.String },
	FailedRequest: { reason: Schema.String },
	SettledChange: {},
})
type ChatPageMessage = typeof ChatPageMessage.Type

export const ChatPageEvents = UiSchema.TaggedEnum({
	/** open the share dialog for this chat */
	RequestedShare: {},
	RequestedCloseShare: {},
})

// --- commands --------------------------------------------------------------------------------------

const Attachments = Schema.Array(Schema.Struct({
	id: Schema.String, name: Schema.String, size: Schema.optional(Schema.Number), type: Schema.optional(Schema.String), preview: Schema.optional(Schema.String),
}))

const AskArgs = {
	conversation: Schema.String,
	model: Schema.String,
	user: Schema.optional(Schema.Struct({
		id: Schema.String,
		parent: Schema.NullOr(Schema.String),
		body: Schema.String,
		attachments: Schema.optional(Attachments),
	})),
	reply: Schema.Struct({ id: Schema.String, parent: Schema.String }),
	research: Schema.Boolean,
	effort: Effort,
	project: Schema.optional(Schema.String),
}

/** Streams the answer in as it's written. Stopping it interrupts the stream; the service keeps what arrived. */
export class AskAssistant extends Command.Service<AskAssistant>()("ai-chat/AskAssistant", {
	args: AskArgs, success: ChatPageMessage, stream: true, invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => (request) =>
		chats.ask(request).pipe(
			Stream.map((chunk) => ChatPageMessage.StreamedAnswer({ id: request.reply.id, chunk })),
			Stream.concat(Stream.succeed(ChatPageMessage.CompletedAnswer({ id: request.reply.id }))),
		)))
}

/** Asks the chats again a moment after a change the stream doesn't report (a stop, a new chat). */
export class RefreshChats extends Command.Service<RefreshChats>()("ai-chat/RefreshChats", {
	invalidates: () => [ChatsTag], mode: "switch",
}) {
	static readonly layer = this.toLayer(() => Effect.sleep(Duration.millis(60)))
}

const change = <A, E>(effect: Effect.Effect<A, E>) =>
	effect.pipe(Effect.match({ onSuccess: () => ChatPageMessage.SettledChange(), onFailure: () => ChatPageMessage.FailedRequest({ reason: "That didn't save. Try again." }) }))

export class SelectVersion extends Command.Service<SelectVersion>()("ai-chat/SelectVersion", {
	args: { conversation: Schema.String, parent: Schema.String, child: Schema.String }, success: ChatPageMessage, mode: "queue", invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ conversation, parent, child }) => change(chats.select(conversation, parent, child))))
}

export class RateAnswer extends Command.Service<RateAnswer>()("ai-chat/RateAnswer", {
	args: { conversation: Schema.String, message: Schema.String, rating: Schema.NullOr(Rating), reasons: Schema.Array(Schema.String), comment: Schema.String },
	success: ChatPageMessage, mode: "queue", invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ conversation, message, rating, reasons, comment }) =>
		change(rateAnswer(chats, { conversation, message, rating, reasons, comment }))))
}

export class ChangeModel extends Command.Service<ChangeModel>()("ai-chat/ChangeModel", {
	args: { conversation: Schema.String, model: Schema.String }, success: ChatPageMessage, mode: "switch", invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ conversation, model }) => change(chats.setModel(conversation, model))))
}

export class SaveDefaultModel extends Command.Service<SaveDefaultModel>()("ai-chat/SaveDefaultModel", {
	args: { model: Schema.String }, success: ChatPageMessage, invalidates: () => [],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ model }) =>
		change(Effect.flatMap(chats.settings, (settings) => chats.saveSettings({ ...settings, defaultModel: model })))))
}

export class ShareChat extends Command.Service<ShareChat>()("ai-chat/ShareChat", {
	args: { id: Schema.String, showName: Schema.NullOr(Schema.Boolean) }, success: ChatPageMessage, invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ id, showName }) =>
		(showName === null ? chats.unshare(id) : Effect.asVoid(chats.share(id, showName))).pipe(Effect.match({
			onSuccess: () => ChatPageMessage.SucceededShare(),
			onFailure: () => ChatPageMessage.FailedRequest({ reason: "The link didn't change. Try again." }),
		}))))
}

export class SummarizeChat extends Command.Service<SummarizeChat>()("ai-chat/SummarizeChat", {
	args: { id: Schema.String, into: Schema.String }, success: ChatPageMessage, invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ id, into }) =>
		chats.summarize(id, into).pipe(Effect.match({
			onSuccess: (created) => ChatPageMessage.SucceededSummarize({ id: created }),
			onFailure: () => ChatPageMessage.FailedRequest({ reason: "Couldn't start the new chat. Try again." }),
		}))))
}

/** Turns speech into text: `final` for the whole recording, otherwise the words heard so far. */
export class Transcribe extends Command.Service<Transcribe>()("ai-chat/Transcribe", {
	args: { audio: Schema.instanceOf(Blob), seconds: Schema.Number, final: Schema.Boolean }, success: ChatPageMessage, mode: "switch",
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ audio, seconds, final }) =>
		chats.transcribe(audio, seconds).pipe(Effect.match({
			onSuccess: (text) => ChatPageMessage.SucceededTranscribe({ text, final }),
			onFailure: ({ reason }) => (final ? ChatPageMessage.FailedTranscribe({ reason }) : ChatPageMessage.SucceededTranscribe({ text: "", final })),
		}))))
}

/** Reads an answer aloud with the browser's voice; Stop interrupts it. */
export class ReadAnswer extends Command.Service<ReadAnswer>()("ai-chat/ReadAnswer", {
	args: { id: Schema.String, text: Schema.String }, success: ChatPageMessage, mode: "switch",
}) {
	static readonly layer = this.toLayer(({ id, text }) =>
		Effect.map(speak(text), (result) => ChatPageMessage.CompletedReadAloud({ id, spoken: result === "ended" })))
}

// --- model -----------------------------------------------------------------------------------------

const Working = Schema.Struct({
	id: Schema.String,
	parent: Schema.String,
	/** the person's message this answers, until the chat has it */
	user: Schema.NullOr(Schema.Struct({ id: Schema.String, parent: Schema.NullOr(Schema.String), body: Schema.String, attachments: Schema.optional(Attachments) })),
	model: Schema.String,
	body: Schema.String,
	thinking: Schema.String,
	seconds: Schema.Number,
	steps: Schema.Array(ToolCall),
	citations: Schema.Array(Citation),
	/** the artifact it's writing, with the source so far */
	artifact: Schema.NullOr(Schema.Struct({ ...ArtifactStart.fields, source: Schema.String })),
	status: Schema.Literals(["running", "done", "stopped"]),
})
type Working = typeof Working.Type

/** What shows beside the chat: an artifact (which version, and which side), or a reply's sources. */
const Panel = Schema.Union([
	Schema.TaggedStruct("Artifact", {
		id: Schema.String,
		/** from 1; the newest when null */
		version: Schema.NullOr(Schema.Number),
		view: Schema.Literals(["preview", "code"]),
		/** opened by an answer still writing it: Code while it's written, Preview once it's done */
		following: Schema.Boolean,
	}),
	Schema.TaggedStruct("Sources", { message: Schema.String }),
])
type Panel = typeof Panel.Type

const ChatPageModel = Schema.Struct({
	working: Schema.NullOr(Working),
	/** versions picked here and not stored yet: under each parent, the child that shows */
	picked: Schema.Record(Schema.String, Schema.String),
	rated: Schema.Record(Schema.String, Schema.NullOr(Rating)),
	/** the model picked before the chat stored it */
	model: Schema.NullOr(Schema.String),
	effort: Effort,
	/** the next message is researched: searched, read and cited */
	research: Schema.Boolean,
	/** numbers this page's new messages */
	sent: Schema.Number,
	/** the newest message the person sent, for the viewport to jump to */
	latest: Schema.NullOr(Schema.String),
	heard: Schema.String,
	speaking: Schema.NullOr(Schema.String),
	shareBusy: Schema.Boolean,
	panel: Schema.NullOr(Panel),
	preview: Schema.NullOr(Schema.Struct({ code: Schema.String, language: Schema.String })),
	notice: Schema.NullOr(Schema.String),
	/** what the person sent while an answer was still being written: it goes once that answer ends */
	queued: Schema.NullOr(Schema.Struct({ text: Schema.String, files: Schema.Array(ComposerFile) })),
})
type ChatPageModel = typeof ChatPageModel.Type

const ChatPageProps = Schema.Struct({
	/** the chat's id; for a new chat, the id it gets once the first message is sent */
	id: Schema.String,
	/** nothing sent yet: the chat doesn't exist until the first message */
	fresh: Schema.Boolean,
	now: Schema.String,
	/** a fresh id for "Start a new chat with a summary" */
	nextId: Schema.String,
	/** the share dialog is open; the app owns it, so the sidebar's Share can open it too */
	sharing: Schema.Boolean,
	/** a new chat in this project: the page opens on the project's home */
	project: Schema.optional(Schema.String),
	/** the first name the greeting uses */
	person: Schema.optional(Schema.String),
	/** a phone: an artifact opens over the chat only when asked */
	phone: Schema.optional(Schema.Boolean),
	/** the app shell's sidebar: on a phone the header's first button opens it */
	sidebarId: Schema.optional(Schema.String),
})
type ChatPageProps = typeof ChatPageProps.Type

// --- styles ----------------------------------------------------------------------------------------

const narrow = "@container (max-width: 639px)"
const stacked = "@container (max-width: 960px)"
const panelIn = stylex.keyframes({ from: { opacity: 0, transform: "translateX(16px)" }, to: { opacity: 1, transform: "none" } })
const panelFade = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })
const styles = stylex.create({
	page: { position: "relative", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", height: "100%", minHeight: 0, minWidth: 0, containerType: "inline-size", backgroundColor: color.panel },
	// the chat narrows to about 45% and the artifact takes the rest
	withPanel: { gridTemplateColumns: { default: "minmax(0, 0.82fr) minmax(0, 1fr)", [stacked]: "minmax(0, 1fr)" } },
	chat: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gridTemplateRows: "auto minmax(0, 1fr) auto", minHeight: 0, minWidth: 0, containerType: "inline-size" },
	bar: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minHeight: density.header,
		paddingInline: { default: space.xl, [narrow]: space.md },
	},
	trail: { display: "flex", alignItems: "center", gap: space.sm, flexGrow: 1, minWidth: 0, margin: 0, fontSize: font.base, fontWeight: weight.medium },
	crumb: { flexShrink: 1, minWidth: 0, maxWidth: "40%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, textDecoration: "none", borderRadius: corner.tag, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` } },
	crumbSep: { flexShrink: 0, color: color.faint },
	title: { flexShrink: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	column: { boxSizing: "border-box", width: "100%", maxWidth: "46rem", marginInline: "auto", paddingInline: { default: space.xl, [narrow]: space.md } },
	thread: { paddingBlock: space.xl },
	dock: { paddingBottom: { default: space.lg, [narrow]: space.sm }, paddingTop: space.xs },
	hint: { margin: 0, marginTop: space.sm, color: color.faint, fontSize: font.xs, textAlign: "center" },
	hero: { display: "flex", flexDirection: "column", justifyContent: "center", gap: space.xl, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", paddingBlock: space.xxl },
	projectHero: { minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	greeting: {
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
		gap: space.md,
		margin: 0,
		fontSize: { default: 40, [narrow]: 30 },
		fontWeight: weight.regular,
		letterSpacing: tracking.display,
		lineHeight: leading.title,
		textAlign: "center",
		textWrap: "balance",
	},
	spark: { flexShrink: 0, color: color.warning },
	notice: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		margin: 0,
		marginBottom: space.sm,
		paddingBlock: space.sm,
		paddingInline: space.lg,
		borderRadius: corner.control,
		backgroundColor: `color-mix(in srgb, ${color.danger} 10%, ${color.panel})`,
		color: color.fg,
		fontSize: font.sm,
	},
	queued: { display: "flex", alignItems: "center", gap: space.md, margin: 0, marginBottom: space.sm, paddingInline: space.lg, color: color.muted, fontSize: font.sm },
	queuedText: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	frameBox: { display: "block", width: "100%", height: "min(60dvh, 480px)", borderWidth: 0, borderRadius: corner.control, backgroundColor: "white" },
	loading: { padding: space.xl },
	// the model, effort and voice sit at the end, beside Send
	// on a phone the controls that don't fit wrap under the others, rather than squeezing the model's name
	toolsEnd: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: space.xxs, flexGrow: 1000, minWidth: 0 },
	// on a phone the context meter steps aside: the model and the mic need the room
	meter: { display: { default: "contents", [narrow]: "none" } },
	// the panel beside the chat; on a narrow frame, over it
	panel: {
		boxSizing: "border-box",
		minWidth: 0,
		minHeight: 0,
		paddingBlock: { default: space.md, [stacked]: 0 },
		paddingInlineEnd: { default: space.md, [stacked]: 0 },
		position: { default: "relative", [stacked]: "absolute" },
		inset: { default: "auto", [stacked]: 0 },
		zIndex: { default: "auto", [stacked]: 2 },
		backgroundColor: { default: "transparent", [stacked]: color.panel },
		animationName: { default: panelIn, "@media (prefers-reduced-motion: reduce)": panelFade },
		animationDuration: motion.enter,
		animationTimingFunction: motion.easeOut,
	},
	sources: {
		display: "flex",
		flexDirection: "column",
		height: "100%",
		minHeight: 0,
		boxSizing: "border-box",
		borderRadius: { default: corner.card, [stacked]: 0 },
		borderWidth: { default: 1, [stacked]: 0 },
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		overflow: "hidden",
	},
	sourcesHead: { display: "flex", alignItems: "center", gap: space.md, minHeight: density.header, paddingInlineStart: space.lg, paddingInlineEnd: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	sourcesTitle: { flexGrow: 1, margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	sourcesBody: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: space.sm },
	close: {
		display: "grid",
		placeItems: "center",
		width: density.control,
		height: density.control,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
})

// --- logic -----------------------------------------------------------------------------------------

const ChatPageAgent = Agent.contract({
	component: "ChatPage",
	message: ChatPageMessage,
	id: () => "ai-chat-page",
	label: () => "Chat",
	snapshot: {
		schema: Schema.Struct({
			chat: Schema.String,
			answering: Schema.Boolean,
			model: Schema.NullOr(Schema.String),
			research: Schema.Boolean,
			effort: Effort,
			panel: Schema.NullOr(Schema.String),
		}),
		from: (model: ChatPageModel, props: ChatPageProps) => ({
			chat: props.id,
			answering: model.working?.status === "running",
			model: model.model,
			research: model.research,
			effort: model.effort,
			panel: model.panel === null ? null : model.panel._tag === "Artifact" ? `artifact:${model.panel.id}` : "sources",
		}),
	},
	actions: {
		RequestedSend: { description: "Send a message in this chat as the person" },
		RequestedStopComposer: { description: "Stop the answer being written", enabled: (model) => model.working?.status === "running" },
		PickedModel: { description: "Answer with another model, by id" },
		ToggledResearch: { description: "Turn research on or off for the next message: it searches, reads and cites many sources" },
		RequestedClosePanel: { description: "Close the artifact or sources beside the chat", enabled: (model) => model.panel !== null },
	},
})

type Settings = { readonly settings: { readonly defaultModel: string }; readonly models: ReadonlyArray<ChatModel> }
type Queries = {
	readonly conversation: AsyncResult.AsyncResult<Conversation, unknown>
	readonly settings: AsyncResult.AsyncResult<Settings, unknown>
}
type Self = { readonly model: ChatPageModel; readonly props: ChatPageProps; readonly queries: Queries }

const stored = ($: { readonly queries: Queries }) => AsyncResult.getOrElse($.queries.conversation, () => undefined)

const modelOf = ($: Self) =>
	$.model.model ?? stored($)?.model ?? AsyncResult.getOrElse($.queries.settings, () => undefined)?.settings.defaultModel ?? "quill-4"

const fresh = (id: string, parent: string, user: Working["user"], model: string): Working =>
	({ id, parent, user, model, body: "", thinking: "", seconds: 0, steps: [], citations: [], artifact: null, status: "running" })

/** Every message, stored and on its way, and which version shows under each parent. */
const treeOf = (conversation: Conversation | undefined, model: ChatPageModel) => {
	const nodes: Array<ChatNode> = [...(conversation?.nodes ?? [])]
	const has = new Set(nodes.map((n) => n.id))
	const picked: Record<string, string> = { ...model.picked }
	const w = model.working
	if (w !== null && !has.has(w.id)) {
		if (w.user !== null && !has.has(w.user.id)) {
			const { attachments, ...user } = w.user
			nodes.push({ ...user, role: "user", at: "", ...(attachments === undefined ? {} : { attachments }) })
			picked[w.user.parent ?? ROOT] = w.user.id
		}
		nodes.push({
			id: w.id, parent: w.parent, role: "assistant", body: w.body, at: "", model: w.model,
			...(w.thinking === "" ? {} : { reasoning: { text: w.thinking, seconds: w.seconds } }),
			...(w.steps.length === 0 ? {} : { steps: w.steps }),
			...(w.citations.length === 0 ? {} : { citations: w.citations }),
			...(w.artifact === null ? {} : { artifact: { id: w.artifact.id, version: w.artifact.version } }),
			...(w.status === "stopped" ? { end: { status: "stopped" as const, reason: "Stopped" } } : {}),
		})
		picked[w.parent] = w.id
	}
	return { nodes, selected: conversation?.selected ?? {}, picked }
}

/** Every artifact, stored and being written: the one being written has its source so far as its newest version. */
const artifactsOf = (conversation: Conversation | undefined, working: Working | null, now: string): ReadonlyArray<ChatArtifact> => {
	const all = conversation?.artifacts ?? []
	const live = working?.artifact
	if (working === null || live == null) return all
	const version = { source: live.source, at: now, message: working.id }
	const found = all.find((a) => a.id === live.id)
	if (found === undefined) return [...all, { id: live.id, kind: live.kind, title: live.title, language: live.language, versions: [version] }]
	if (found.versions.length >= live.version) return all
	return all.map((a) => (a.id === live.id ? { ...a, versions: [...a.versions, version] } : a))
}

const kindWords: Readonly<Record<string, string>> = { document: "Document", page: "Web page", chart: "Chart", code: "Code" }

/** Sends the person's message after `parent` (the end of the path, or an edited message's parent), and asks for an answer. */
const ask = ($: Self, text: string, parent: string | null, attachments: ReadonlyArray<ComposerFile> = []) => {
	const body = text.trim()
	if ((body === "" && attachments.length === 0) || $.model.working?.status === "running") return undefined
	const n = $.model.sent
	const userId = `${$.props.id}-m${Date.parse($.props.now).toString(36)}-${n}`
	const replyId = `${userId}-a`
	const model = modelOf($)
	const files = attachments.map((f) => ({
		id: `${userId}-${f.id}`, name: f.name, size: f.size, type: f.type, ...(f.preview === null ? {} : { preview: f.preview }),
	}))
	const user = { id: userId, parent, body: body === "" ? "What's in this file?" : body, ...(files.length === 0 ? {} : { attachments: files }) }
	const project = $.props.fresh && n === 0 ? $.props.project : undefined
	return {
		model: {
			...$.model,
			sent: n + 1,
			latest: userId,
			notice: null,
			// research is for one message: the next one starts without it
			research: false,
			working: fresh(replyId, userId, user, model),
		},
		commands: [
			AskAssistant.make({ conversation: $.props.id, model, user, reply: { id: replyId, parent: userId }, research: $.model.research, effort: $.model.effort, ...(project === undefined ? {} : { project }) }),
			RefreshChats.make(),
			...($.props.fresh ? [Router.replace(AiChatRoute, AiChatRoute.Chat({ params: { id: $.props.id } })).pipe(Command.asNoop)] : []),
		],
	}
}

const pathEnd = ($: Self) => {
	const tree = treeOf(stored($), $.model)
	return pathOf(tree.nodes, tree.selected, tree.picked).at(-1)?.node.id ?? null
}

/** Another answer to `parent`, by `model`. */
const retry = ($: Self, parent: string, model: string) => {
	if ($.model.working?.status === "running") return undefined
	const replyId = `${parent}-r${Date.parse($.props.now).toString(36)}-${$.model.sent}`
	return {
		model: { ...$.model, sent: $.model.sent + 1, working: fresh(replyId, parent, null, model) },
		command: AskAssistant.make({ conversation: $.props.id, model, reply: { id: replyId, parent }, research: false, effort: $.model.effort }),
	}
}

const mapWorking = (model: ChatPageModel, id: string, f: (w: Working) => Working) =>
	model.working === null || model.working.id !== id ? model.working : f(model.working)

/** Once an answer that opened its artifact ends, the panel shows the finished artifact's preview. */
const settlePanel = (panel: Panel | null, artifact: Working["artifact"] | undefined): Panel | null =>
	panel?._tag === "Artifact" && panel.following && artifact != null && panel.id === artifact.id
		? { ...panel, following: false, view: artifact.kind === "code" ? "code" : "preview" }
		: panel

const Spark = <M>(h: Html.H<M>) =>
	h.svg.attrs({ viewBox: "0 0 24 24", width: "32", height: "32", fill: "none", "aria-hidden": "true", ...sx(styles.spark) }).children(
		h.path.attrs({ d: "M12 2.5v19M2.5 12h19M5.3 5.3l13.4 13.4M18.7 5.3 5.3 18.7", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round", ...sx(iconStroke.w220) }),
	)

/** "Good morning", by the hour `now` falls on where the reader is. */
export const greetingAt = (now: string, timeZone?: string) => {
	const hour = Number(formatTime(Date.parse(now), { locale: "en-US" }, { hour: "numeric", hourCycle: "h23", ...(timeZone === undefined ? {} : { timeZone }) }))
	return hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"
}

export const ChatPageNoDeps = Html.component({
	name: "ChatPage",
	props: ChatPageProps,
	model: ChatPageModel,
	message: ChatPageMessage,
	queries: {
		conversation: { query: GetConversation, args: ({ props, model }) => (props.fresh && model.sent === 0 ? undefined : { id: props.id }) },
		settings: { query: GetSettings, args: () => ({}) },
		list: { query: ListChats, args: () => ({}) },
	},
	events: ChatPageEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, working: null, speaking: null, shareBusy: false, heard: "", preview: null }),
}).make({
	init: () => ({
		working: null, picked: {}, rated: {}, model: null, effort: "medium", research: false, sent: 0, latest: null, heard: "", speaking: null,
		shareBusy: false, panel: null, preview: null, notice: null, queued: null,
	}),
	subscriptions: ($) => [ChatPageAgent($)],
	update: {
		ClickedRetry: ($) => $.run(ReloadChats.make()),
		SentComposer: ($, { text, files }) => {
			// sent while an answer streams: it waits its turn, as the composer said ("to queue")
			if ($.model.working?.status === "running") {
				return $.evolve({ queued: (q) => q === null ? { text, files } : { text: `${q.text}\n\n${text}`, files: [...q.files, ...files] } })
			}
			const next = ask($, text, pathEnd($), files)
			return next === undefined ? $.model : $.set(next.model).run(...next.commands)
		},
		RequestedSend: ($, { text }) => {
			const next = ask($, text, pathEnd($))
			return next === undefined ? $.model : $.set(next.model).run(...next.commands)
		},
		PickedSuggestion: ($, { prompt }) => {
			const next = ask($, prompt, pathEnd($))
			return next === undefined ? $.model : $.set(next.model).run(...next.commands)
		},
		RequestedStopComposer: ($) => {
			const w = $.model.working
			if (w?.status !== "running") return $.model
			const working = { ...w, status: "stopped" as const }
			const stopped = $.evolve({ working, panel: (panel) => settlePanel(panel, w.artifact) }).run(Command.interrupt(AskAssistant), RefreshChats.make())
			// a message queued behind the stopped answer goes now: stopping was making room for it
			const queued = $.model.queued
			if (queued === null) return stopped
			const settled = { ...$, model: { ...$.model, working, queued: null } }
			const next = ask(settled, queued.text, pathEnd(settled), queued.files)
			return next === undefined ? stopped : $.set(next.model).run(Command.interrupt(AskAssistant), ...next.commands)
		},
		StreamedAnswer: ($, { id, chunk }) => {
			const working = mapWorking($.model, id, (w) => {
				if (w.status !== "running") return w
				switch (chunk._tag) {
					case "Thinking": return { ...w, thinking: w.thinking + chunk.text }
					case "Thought": return { ...w, seconds: chunk.seconds }
					case "Step": return { ...w, steps: [...w.steps.filter((s) => s.id !== chunk.step.id), chunk.step] }
					case "Text": return { ...w, body: w.body + chunk.text }
					case "Sources": return { ...w, citations: chunk.citations }
					case "ArtifactStarted": return { ...w, artifact: { ...chunk.artifact, source: "" } }
					case "ArtifactText": return w.artifact === null ? w : { ...w, artifact: { ...w.artifact, source: w.artifact.source + chunk.text } }
				}
			})
			if (working === $.model.working) return $.model
			// an artifact opens beside the chat as it's written, unless that would cover the chat on a phone
			if (chunk._tag === "ArtifactStarted" && $.props.phone !== true) {
				return $.evolve({ working, panel: { _tag: "Artifact", id: chunk.artifact.id, version: null, view: "code", following: true } })
			}
			return $.evolve({ working })
		},
		CompletedAnswer: ($, { id }) => {
			const working = mapWorking($.model, id, (w) => (w.status === "running" ? { ...w, status: "done" as const } : w))
			const panel = settlePanel($.model.panel, working?.id === id ? working.artifact : undefined)
			const queued = $.model.queued
			if (queued === null || working?.status === "running") return $.evolve({ working, panel })
			const settled = { ...$, model: { ...$.model, working, panel, queued: null } }
			const next = ask(settled, queued.text, pathEnd(settled), queued.files)
			return next === undefined ? $.evolve({ working, panel, queued: null }) : $.set(next.model).run(...next.commands)
		},
		ClickedCancelQueued: ($) => $.evolve({ queued: null }),
		RequestedActionThread: ($, { message, action, body, choice, reasons }) => {
			const conversation = stored($)
			const tree = treeOf(conversation, $.model)
			const node = tree.nodes.find((n) => n.id === message)
			if (node === undefined) return $.model
			switch (action) {
				case "retry": {
					if (node.parent === null) return $.model
					const next = retry($, node.parent, choice ?? modelOf($))
					return next === undefined ? $.model : $.set(next.model).run(next.command)
				}
				case "edit": {
					const next = body === undefined ? undefined : ask($, body, node.parent)
					return next === undefined ? $.model : $.set(next.model).run(...next.commands)
				}
				case "previous-branch":
				case "next-branch": {
					const sibling = siblingOf(tree.nodes, message, action === "previous-branch" ? -1 : 1)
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
					return $.evolve({ notice: null }).run(RateAnswer.make({ conversation: $.props.id, message, rating: "bad", reasons: reasons ?? [], comment: body ?? "" }))
				case "speak":
					return $.model.speaking === message
						? $.evolve({ speaking: null }).run(Command.interrupt(ReadAnswer))
						: $.evolve({ speaking: message }).run(ReadAnswer.make({ id: message, text: node.body }))
				case "run-code":
					return body === undefined ? $.model : $.evolve({ preview: { code: body, language: choice ?? "html" } })
				case "open-artifact": {
					const ref = node.artifact
					if (ref === undefined || choice !== ref.id) return $.model
					const writing = $.model.working?.status === "running" && $.model.working.id === node.id
					const artifact = artifactsOf(conversation, $.model.working, $.props.now).find((a) => a.id === ref.id)
					const view = writing || artifact?.kind === "code" ? "code" : "preview"
					// pressing the card that's already showing closes the panel
					const open = $.model.panel?._tag === "Artifact" && $.model.panel.id === ref.id && ($.model.panel.version ?? artifact?.versions.length) === ref.version
					return $.evolve({ panel: open ? null : { _tag: "Artifact", id: ref.id, version: ref.version, view, following: writing } })
				}
				case "sources": {
					const open = $.model.panel?._tag === "Sources" && $.model.panel.message === message
					return $.evolve({ panel: open ? null : { _tag: "Sources", message } })
				}
				default:
					return $.model
			}
		},
		PickedModel: ($, { model }) => {
			const exists = stored($) !== undefined
			return exists ? $.evolve({ model }).run(ChangeModel.make({ conversation: $.props.id, model })) : $.evolve({ model })
		},
		RequestedDefaultModel: ($, { model }) => $.run(SaveDefaultModel.make({ model })),
		PickedEffort: ($, { effort }) => $.evolve({ effort }),
		ToggledResearch: ($) => $.evolve({ research: (on) => !on }),
		RequestedSummaryContext: ($) => $.run(SummarizeChat.make({ id: $.props.id, into: $.props.nextId })),
		SucceededSummarize: ($, { id }) => $.run(Router.push(AiChatRoute, AiChatRoute.Chat({ params: { id } })).pipe(Command.asNoop)),
		SpokeVoice: ($, { audio, seconds }) => $.run(Transcribe.make({ audio, seconds, final: false })),
		FinishedVoice: ($, { audio, seconds }) => $.run(Transcribe.make({ audio, seconds, final: true })),
		CancelledVoice: ($) => $.evolve({ heard: "" }).run(Command.interrupt(Transcribe)),
		SucceededTranscribe: ($, { text, final }) => {
			if (!final) return $.evolve({ heard: text })
			const next = ask({ ...$, model: { ...$.model, heard: "" } }, text, pathEnd($))
			return next === undefined ? $.evolve({ heard: "" }) : $.set(next.model).run(...next.commands)
		},
		FailedTranscribe: ($, { reason }) => $.evolve({ heard: "", notice: reason }),
		CompletedReadAloud: ($, { id, spoken }) =>
			$.model.speaking !== id ? $.model : $.evolve({ speaking: null, notice: spoken ? null : "This browser can't read aloud." }),
		ClickedShare: ($) => $.emit(ChatPageEvents.RequestedShare()),
		RequestedCloseShare: ($) => $.emit(ChatPageEvents.RequestedCloseShare()),
		RequestedLinkShare: ($, { showName }) => $.evolve({ shareBusy: true }).run(ShareChat.make({ id: $.props.id, showName })),
		RequestedDeleteShare: ($) => $.evolve({ shareBusy: true }).run(ShareChat.make({ id: $.props.id, showName: null })),
		SucceededShare: ($) => $.evolve({ shareBusy: false }),
		RequestedViewPanel: ($, { view }) => $.evolve({ panel: (panel) => (panel?._tag === "Artifact" ? { ...panel, view, following: false } : panel) }),
		PickedVersionPanel: ($, { version }) => $.evolve({ panel: (panel) => (panel?._tag === "Artifact" ? { ...panel, version: Number(version), following: false } : panel) }),
		RequestedClosePanel: ($) => $.evolve({ panel: null }),
		ClickedClosePanel: ($) => $.evolve({ panel: null }),
		ClickedClosePreview: ($) => $.evolve({ preview: null }),
		ClickedDismissNotice: ($) => $.evolve({ notice: null }),
		FailedRequest: ($, { reason }) => $.evolve({ notice: reason, shareBusy: false }),
		SettledChange: ($) => $.model,
	},
	view: (h, model) => {
		const { id, fresh: isFresh, now } = h.props
		const result = h.queries.conversation
		const conversation = AsyncResult.getOrElse(result, () => undefined)
		const settingsResult = AsyncResult.getOrElse(h.queries.settings, () => undefined)
		const list = AsyncResult.getOrElse(h.queries.list, () => undefined)
		const models = settingsResult?.models ?? []
		const current = model.model ?? conversation?.model ?? settingsResult?.settings.defaultModel ?? "quill-4"
		const missing = AsyncResult.isFailure(result) && model.working === null && Option.exists(AsyncResult.error(result), (e) => e._tag === "ChatNotFound")
		if (missing) {
			return h.div.attrs(sx(frame.page)).children(
				EmptyState(h, { headingLevel: 2, title: "This chat doesn't exist", hint: "It may have been deleted, or the link is mistyped.", actions: [h.a.attrs({ href: homeHref() }).children("Start a new chat")] }),
			)
		}
		const loading = !isFresh && conversation === undefined && model.working === null
		const tree = treeOf(conversation, model)
		const path = pathOf(tree.nodes, tree.selected, tree.picked)
		const running = model.working?.status === "running"
		const others = models.filter((m) => m.id !== current)
		const nameOf = (modelId: string | undefined) => models.find((m) => m.id === modelId)?.name
		const artifacts = artifactsOf(conversation, model.working, now)
		const panel = model.panel
		const messages: ReadonlyArray<ConversationMessage> = path.map(({ node, index, count }) => {
			const live = model.working !== null && node.id === model.working.id
			const streaming = live && model.working?.status === "running"
			const mine = node.role === "user"
			const feedback = node.id in model.rated ? model.rated[node.id] ?? undefined : node.feedback
			const actions: ReadonlyArray<MessageAction> = streaming ? [] : mine
				? [{ id: "edit", label: "Edit" }, { id: "copy", label: "Copy", consequential: false }]
				: [
					{ id: "copy", label: "Copy", consequential: false },
					{ id: "retry", label: "Try again", choices: others.map((m) => ({ id: m.id, label: m.name })) },
					{ id: "good", label: "Good answer" },
					{ id: "bad", label: "Bad answer" },
					{ id: "speak", label: model.speaking === node.id ? "Stop reading" : "Read aloud", icon: model.speaking === node.id ? "stop" : "speak", pressed: model.speaking === node.id, consequential: false },
				]
			const made = node.artifact === undefined ? undefined : artifacts.find((a) => a.id === node.artifact?.id)
			const card: MessageArtifact | undefined = made === undefined || node.artifact === undefined ? undefined : {
				id: made.id,
				kind: made.kind,
				title: made.title,
				detail: made.versions.length > 1 ? `${kindWords[made.kind] ?? "Artifact"} · Version ${node.artifact.version}` : kindWords[made.kind] ?? "Artifact",
				writing: streaming,
				open: panel?._tag === "Artifact" && panel.id === made.id && (panel.version ?? made.versions.length) === node.artifact.version,
			}
			return {
				id: node.id,
				actor: mine ? me : assistant,
				body: node.body,
				at: node.at === "" ? now : node.at,
				...(node.attachments === undefined ? {} : { attachments: node.attachments }),
				...(node.reasoning === undefined
					? streaming && node.body === "" && (node.steps ?? []).length === 0 ? { reasoning: { thinking: true } } : {}
					: { reasoning: { text: node.reasoning.text, ...(streaming && node.body === "" ? { thinking: true } : { seconds: node.reasoning.seconds }) } }),
				...(node.steps === undefined ? {} : { steps: node.steps }),
				...(node.citations === undefined ? {} : { citations: node.citations }),
				...(card === undefined ? {} : { artifacts: [card] }),
				...(feedback === undefined ? {} : { feedback }),
				...(node.end === undefined ? {} : { end: node.end }),
				...(streaming ? { streaming: true } : {}),
				...(mine || nameOf(node.model) === undefined ? {} : { meta: nameOf(node.model)! }),
				...(count > 1 ? { branch: { index, count } } : {}),
				actions,
			}
		})
		const empty = messages.length === 0 && !loading
		const usage = usageOf(path.map((p) => p.node), settingsResult?.settings, contextOf(models, current))
		const thinks = models.find((m) => m.id === current)?.capabilities.includes("reasoning") === true
		const project = isFresh && model.sent === 0 ? h.props.project : undefined
		const composer = Composer(h, {
			key: `composer:${id}`,
			props: {
				label: "Message the assistant",
				agentId: "ai-chat-composer",
				placeholder: model.research ? "What should I research?" : project !== undefined ? "Start a chat in this project…" : empty ? "How can I help today?" : "Reply…",
				attachments: true,
				dropAnywhere: true,
				running,
				busy: running,
				autoFocus: true,
				hints: false,
			},
			onEmit: only({
				RequestedSend: ({ text, files }) => ChatPageMessage.SentComposer({ text, files: files ?? [] }),
				RequestedStop: () => ChatPageMessage.RequestedStopComposer(),
			}),
			slots: {
				tools: [
					ResearchToggle(h, { on: model.research, onToggle: ChatPageMessage.ToggledResearch() }),
					h.div.key("end").attrs(sx(styles.toolsEnd)).children(
						!empty && h.span.key("meter").attrs(sx(styles.meter)).children(ContextMeter(h, {
							props: { usage, showPercent: true },
							onEmit: { RequestedSummary: () => ChatPageMessage.RequestedSummaryContext() },
						})),
						models.length > 0 && ModelPicker(h, {
							props: { models, value: current, defaultModel: settingsResult?.settings.defaultModel ?? current, side: "top", agentId: "ai-chat-model" },
							onEmit: { RequestedChange: ({ model: picked }) => ChatPageMessage.PickedModel({ model: picked }), RequestedDefault: ({ model: picked }) => ChatPageMessage.RequestedDefaultModel({ model: picked }) },
						}),
						thinks && EffortPicker(h, {
							props: { value: model.effort, agentId: "ai-chat-effort" },
							onEmit: { RequestedChange: ({ effort }) => ChatPageMessage.PickedEffort({ effort }) },
						}),
						VoiceInput(h, {
							props: { transcript: model.heard, disabled: running },
							onEmit: only({
								Spoke: ({ audio, seconds }) => ChatPageMessage.SpokeVoice({ audio, seconds }),
								Finished: ({ audio, seconds }) => ChatPageMessage.FinishedVoice({ audio, seconds }),
								RequestedCancel: () => ChatPageMessage.CancelledVoice(),
							}),
						}),
					),
				],
			},
		})
		const notice = model.notice !== null && h.p.key("notice").attrs({ role: "alert", ...sx(styles.notice) }).children(
			model.notice,
			Button(h, { size: "sm", emphasis: "ghost" }).on("click", ChatPageMessage.ClickedDismissNotice()).children("Dismiss"),
		)
		const queued = h.p.key("queued").attrs({ role: "status", ...sx(liveRegion.quiet, styles.queued) }).children(
			model.queued !== null ? [h.span.attrs(sx(styles.queuedText)).children(`Sends next: ${model.queued.text}`),
			Button(h, { size: "sm", emphasis: "ghost" }).on("click", ChatPageMessage.ClickedCancelQueued()).children("Cancel")] : null,
		)
		const title = conversation?.title ?? (isFresh ? (project !== undefined ? "" : "New chat") : "")
		const projectId = conversation?.project ?? undefined
		const projectName = projectId == null ? undefined : list?.projects.find((p) => p.id === projectId)?.name
		const person = h.props.person ?? me.name.split(" ")[0]

		// --- beside the chat
		const shownArtifact = panel?._tag === "Artifact" ? artifacts.find((a) => a.id === panel.id) : undefined
		const side = (() => {
			if (panel === null) return false
			if (panel._tag === "Sources") {
				const citations = tree.nodes.find((n) => n.id === panel.message)?.citations ?? []
				return h.aside.key("sources").attrs({ "aria-label": "Sources", ...sx(styles.panel) }).children(
					h.section.attrs(sx(styles.sources)).children(
						h.header.attrs(sx(styles.sourcesHead)).children(
							h.h2.attrs(sx(styles.sourcesTitle)).children(citations.length === 1 ? "1 source" : `${formatNumber(citations.length)} sources`),
							h.button.attrs({ type: "button", "aria-label": "Close sources", title: "Close", ...sx(styles.close) }).on("click", ChatPageMessage.ClickedClosePanel()).children(FrameIcon(h, "close", 16)),
						),
						h.div.attrs(sx(styles.sourcesBody)).children(SourceList(h, { citations })),
					),
				)
			}
			if (shownArtifact === undefined) return false
			const count = shownArtifact.versions.length
			const index = Math.min(count, Math.max(1, panel.version ?? count))
			const version = shownArtifact.versions[index - 1]!
			const writing = running && model.working?.artifact?.id === shownArtifact.id && index === count && model.working.artifact.version === count
			return h.aside.key("artifact").attrs({ "aria-label": shownArtifact.title, ...sx(styles.panel) }).children(
				ArtifactPanel(h, {
					key: shownArtifact.id,
					props: {
						id: shownArtifact.id,
						agentId: "ai-chat-artifact",
						kind: shownArtifact.kind,
						title: shownArtifact.title,
						source: version.source,
						language: shownArtifact.language,
						view: panel.view,
						versions: shownArtifact.versions.map((_, i) => ({ id: String(i + 1), label: `v${i + 1}` })),
						version: String(index),
						editedAt: version.at,
						now,
						writing,
					},
					onEmit: {
						RequestedView: ({ view }) => ChatPageMessage.RequestedViewPanel({ view }),
						RequestedPickVersion: ({ version: picked }) => ChatPageMessage.PickedVersionPanel({ version: picked }),
						RequestedClose: () => ChatPageMessage.RequestedClosePanel(),
					},
				}),
			)
		})()

		const chat = h.div.key("chat").attrs(sx(styles.chat)).children(
			h.header.attrs(sx(styles.bar)).children(
				h.props.sidebarId !== undefined && SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show chats" }),
				h.h1.attrs(sx(styles.trail)).children(
					projectId != null && projectName !== undefined && h.a.attrs({ href: projectHref(projectId), ...sx(styles.crumb) }).children(projectName),
					projectId != null && projectName !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.crumbSep) }).children("/"),
					h.span.attrs(sx(styles.title)).children(title),
				),
				!empty && conversation !== undefined && Button(h, { emphasis: "ghost", size: "sm" })
					.attrs({ "aria-label": "Share chat", title: "Share" })
					.on("click", ChatPageMessage.ClickedShare())
					.children(FrameIcon(h, "upload"), h.span.attrs(sx(frame.hideNarrow)).children("Share")),
			),
			loading
				? QueryView(h, result, {
					label: "Loading the chat",
					fill: true,
					loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading the chat", shape: "rows", count: 5 })),
					copy: { Unreachable: "Couldn’t load this chat." },
					retry: ChatPageMessage.ClickedRetry(),
					ready: () => null,
				})
				: empty && project !== undefined
					? h.div.key("project").attrs(sx(styles.projectHero)).children(
						ProjectHome(h, { key: project, props: { project, now }, slots: { composer: h.div.children(notice, composer) } }),
					)
					: empty
						? h.div.key("hero").attrs(sx(styles.hero)).children(
							h.div.attrs(sx(styles.column)).children(h.h2.attrs(sx(styles.greeting, chatType.serif)).children(Spark(h), `${greetingAt(now)}, ${person}`)),
							h.div.attrs(sx(styles.column)).children(notice, composer),
							h.div.attrs(sx(styles.column)).children(PromptSuggestions(h, { suggestions, variant: "chips", onSelect: (s) => ChatPageMessage.PickedSuggestion({ prompt: promptOf(s) }) })),
						)
						: ConversationViewport(h, {
							key: `viewport:${id}`,
							props: { label: "Conversation", ...(model.latest === null ? {} : { latest: model.latest }) },
							slots: {
								content: h.div.attrs(sx(styles.column, styles.thread)).children(
									ConversationView(h, {
										key: `thread:${id}`,
										props: {
											messages,
											me: me.id,
											label: "Messages",
											agentId: "ai-chat-thread",
											actionsBelow: true,
											runnable: [{ language: "html", label: "Preview" }, { language: "svg", label: "Preview" }],
										},
										onEmit: { RequestedAction: (event) => ChatPageMessage.RequestedActionThread(event) },
									}),
								),
							},
						}),
			!empty && h.div.key("dock").attrs(sx(styles.column, styles.dock)).children(
				notice,
				queued,
				composer,
				h.p.attrs(sx(styles.hint)).children("Answers can be wrong. Check what matters."),
			),
		)

		return h.div.attrs({ "data-panel": panel === null ? undefined : "", ...sx(styles.page, side !== false && styles.withPanel) }).children(
			chat,
			side,
			conversation !== undefined && ShareConversation(h, {
				props: { open: h.props.sharing, title: conversation.title, messages: path.length, link: conversation.link, now, busy: model.shareBusy },
				onEmit: {
					RequestedClose: () => ChatPageMessage.RequestedCloseShare(),
					RequestedLink: ({ showName }) => ChatPageMessage.RequestedLinkShare({ showName }),
					RequestedUpdate: ({ showName }) => ChatPageMessage.RequestedLinkShare({ showName }),
					RequestedDelete: () => ChatPageMessage.RequestedDeleteShare(),
				},
			}),
			Dialog(h, {
				open: model.preview !== null,
				onOpenChange: () => ChatPageMessage.ClickedClosePreview(),
				title: "Preview",
				description: "The code runs in a sandbox with no access to this page.",
				size: "lg",
				children: [
					model.preview !== null && h.iframe.attrs({ title: "Preview", sandbox: "allow-scripts", srcdoc: model.preview.code, ...sx(styles.frameBox) }),
				],
			}),
		)
	},
})

export const ChatPage = ChatPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(
		GetConversation.layer, GetSettings.layer, ListChats.layer, AskAssistant.layer, RefreshChats.layer, SelectVersion.layer, RateAnswer.layer, ChangeModel.layer,
		SaveDefaultModel.layer, ShareChat.layer, SummarizeChat.layer, Transcribe.layer, ReadAnswer.layer,
	).pipe(Layer.provide(ChatsLive)),
))
