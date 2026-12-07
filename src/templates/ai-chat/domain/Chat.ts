import { Query } from "effect/ui"
import { Schema } from "effect"
import { Effort, ChatModel, ChatProject, ContextUsage, ConversationSummary, estimateTokens, KnowledgeFile, Rating } from "../../../domain/Chat.ts"
import { SharedLink, Citation, MessageAttachment, ToolCall } from "../../../Conversation.core.ts"

// The chat app's own words. A conversation is a tree of messages: editing a message or asking for
// another answer adds a sibling, and `selected` says which sibling shows under each parent. What
// the reader sees is the path from the first message down through the selected children. An answer
// can make an artifact (a page, a chart, a document, code) that opens beside the chat; a later
// answer that changes it adds a version, so every version stays. A project gathers chats with the
// files and instructions the assistant reads in each of them.

export { ToolCall }

export const ArtifactKind = /* @__PURE__ */ Schema.Literals(["document", "page", "chart", "code"])
export type ArtifactKind = typeof ArtifactKind.Type

/** Something an answer made, with every version, oldest first. */
export const ChatArtifact = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	kind: ArtifactKind,
	title: Schema.String,
	/** html, markdown, tsx…: how it previews, and the download's extension */
	language: Schema.String,
	versions: Schema.Array(Schema.Struct({
		source: Schema.String,
		at: Schema.String,
		/** the answer that wrote it */
		message: Schema.String,
	})),
})
export type ChatArtifact = typeof ChatArtifact.Type

export const ChatNode = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the message it answers or follows; null for a conversation's first */
	parent: Schema.NullOr(Schema.String),
	role: Schema.Literals(["user", "assistant"]),
	/** Markdown */
	body: Schema.String,
	at: Schema.String,
	/** the model that wrote an answer */
	model: Schema.optional(Schema.String),
	reasoning: Schema.optional(Schema.Struct({ text: Schema.String, seconds: Schema.Number })),
	steps: Schema.optional(Schema.Array(ToolCall)),
	/** the sources its `[n]` markers name */
	citations: Schema.optional(Schema.Array(Citation)),
	/** the artifact it made or changed, and which version (from 1) */
	artifact: Schema.optional(Schema.Struct({ id: Schema.String, version: Schema.Number })),
	attachments: Schema.optional(Schema.Array(MessageAttachment)),
	feedback: Schema.optional(Rating),
	/** an answer someone stopped, or one that failed */
	end: Schema.optional(Schema.Struct({ status: Schema.Literals(["stopped", "failed"]), reason: Schema.optional(Schema.String) })),
})
export type ChatNode = typeof ChatNode.Type

export const Conversation = /* @__PURE__ */ Schema.Struct({
	...ConversationSummary.fields,
	model: Schema.String,
	nodes: Schema.Array(ChatNode),
	/** under each parent (or "root"), the child that shows */
	selected: Schema.Record(Schema.String, Schema.String),
	link: Schema.NullOr(SharedLink),
	/** what its answers made */
	artifacts: Schema.optional(Schema.Array(ChatArtifact)),
})
export type Conversation = typeof Conversation.Type

/** A project: its chats share its files and instructions. */
export const Project = /* @__PURE__ */ Schema.Struct({
	...ChatProject.fields,
	/** a line about what it's for */
	description: Schema.String,
	/** how the assistant should behave and answer in this project; empty for none */
	instructions: Schema.String,
	files: Schema.Array(KnowledgeFile),
})
export type Project = typeof Project.Type

/** How the next answer is written: research on or off, and how hard a reasoning model thinks. */
export const AskOptions = /* @__PURE__ */ Schema.Struct({ research: Schema.Boolean, effort: Effort })
export type AskOptions = typeof AskOptions.Type

export const ChatList = /* @__PURE__ */ Schema.Struct({
	conversations: Schema.Array(ConversationSummary),
	projects: Schema.Array(ChatProject),
})
export type ChatList = typeof ChatList.Type

export const Theme = /* @__PURE__ */ Schema.Literals(["system", "light", "dark"])
export type Theme = typeof Theme.Type

export const ChatSettings = /* @__PURE__ */ Schema.Struct({
	theme: Theme,
	defaultModel: Schema.String,
	/** what the assistant is told about the person and how to answer, sent with every chat */
	instructions: Schema.String,
	/** the assistant remembers facts across chats */
	memory: Schema.Boolean,
})
export type ChatSettings = typeof ChatSettings.Type

export const Catalog = /* @__PURE__ */ Schema.Struct({ models: Schema.Array(ChatModel) })

export class ProjectNotFound extends Schema.TaggedError<ProjectNotFound>()("ProjectNotFound", { id: Schema.String }) {}
export class ChatNotFound extends Schema.TaggedError<ChatNotFound>()("ChatNotFound", { id: Schema.String }) {}
export class ChatRefused extends Schema.TaggedError<ChatRefused>()("ChatRefused", { reason: Schema.String }) {}

export const ChatsTag = Query.Tag("ai-chat/chats")
export const SettingsTag = Query.Tag("ai-chat/settings")
export const ProjectsTag = Query.Tag("ai-chat/projects")

/** A piece of an answer as it arrives. */
export type ReplyChunk =
	| { readonly _tag: "Thinking"; readonly text: string }
	| { readonly _tag: "Thought"; readonly seconds: number }
	| { readonly _tag: "Step"; readonly step: ToolCall }
	| { readonly _tag: "Text"; readonly text: string }
	| { readonly _tag: "Sources"; readonly citations: ReadonlyArray<Citation> }
	/** an artifact starts: a new one, or the next version of `id` */
	| { readonly _tag: "ArtifactStarted"; readonly artifact: { readonly id: string; readonly kind: ArtifactKind; readonly title: string; readonly language: string; readonly version: number } }
	| { readonly _tag: "ArtifactText"; readonly text: string }

export const ROOT = "root"

/** The children of `parent` (null for the first messages), oldest first. */
export const childrenOf = (nodes: ReadonlyArray<ChatNode>, parent: string | null) => nodes.filter((n) => n.parent === parent)

/** A message on the visible path, with which of its versions it is. */
export interface PathNode {
	readonly node: ChatNode
	readonly index: number
	readonly count: number
}

/**
 * What the reader sees: from the first message down, the selected child under each, or the newest
 * when none is selected. `picked` overrides `selected` (a switch the server hasn't stored yet).
 */
export const pathOf = (nodes: ReadonlyArray<ChatNode>, selected: Readonly<Record<string, string>>, picked: Readonly<Record<string, string>> = {}) => {
	const path: Array<PathNode> = []
	let parent: string | null = null
	for (let depth = 0; depth < 10_000; depth++) {
		const children = childrenOf(nodes, parent)
		if (children.length === 0) break
		const key = parent ?? ROOT
		const want = picked[key] ?? selected[key]
		const index = Math.max(0, want === undefined ? children.length - 1 : children.findIndex((c) => c.id === want))
		const node = children[index] ?? children.at(-1)!
		path.push({ node, index: index + 1, count: children.length })
		parent = node.id
	}
	return path
}

/** The sibling `step` places from `id`, for "‹ 2 / 3 ›". */
export const siblingOf = (nodes: ReadonlyArray<ChatNode>, id: string, step: -1 | 1) => {
	const node = nodes.find((n) => n.id === id)
	if (node === undefined) return undefined
	const siblings = childrenOf(nodes, node.parent)
	return siblings[siblings.indexOf(node) + step]
}

/** Where the context window goes for the visible path, estimated from its text. */
export const usageOf = (path: ReadonlyArray<ChatNode>, settings: ChatSettings | undefined, limit: number): ContextUsage => ({
	limit,
	system: 1_800 + estimateTokens(settings?.instructions ?? "") + (settings?.memory === true ? 650 : 0),
	files: path.reduce((sum, n) => sum + (n.attachments ?? []).reduce((s, a) => s + Math.min(60_000, Math.ceil((a.size ?? 4_000) / 6)), 0), 0),
	conversation: path.reduce((sum, n) => sum + estimateTokens(n.body) + estimateTokens(n.reasoning?.text ?? ""), 0),
})

/** The newest version of the artifact the chat made last, for a follow-up to change. */
export const latestArtifact = (conversation: Pick<Conversation, "artifacts"> | undefined) => {
	const artifact = conversation?.artifacts?.at(-1)
	const version = artifact?.versions.at(-1)
	return artifact === undefined || version === undefined ? undefined : { id: artifact.id, kind: artifact.kind, title: artifact.title, language: artifact.language, source: version.source }
}

/** "Untitled chat" until it's named: the first words of the first message, cut at a word. */
export const titleFrom = (text: string) => {
	const line = text.replace(/[#*_`>]/gu, "").trim().split("\n")[0] ?? ""
	if (line === "") return "Untitled chat"
	if (line.length <= 48) return line
	const cut = line.slice(0, 48)
	return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 24)).trimEnd()}…`
}

export const contextOf = (models: ReadonlyArray<ChatModel>, id: string) => models.find((m) => m.id === id)?.context ?? 128_000
