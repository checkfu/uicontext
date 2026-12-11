import { Schema } from "effect"

// Chat: what an AI chat app talks about besides its messages. The models a person can pick and what
// each is good at, how full a conversation's context window is, and the conversations and projects
// in the sidebar. Times are ISO strings, sizes are tokens, prices are US dollars per million tokens.

/** What a model can do beyond text in and text out. */
export const ModelCapability = /* @__PURE__ */ Schema.Literals(["vision", "reasoning", "fast", "tools", "files"])
export type ModelCapability = typeof ModelCapability.Type

/** The words people read for each capability. */
export const capabilityLabel: Readonly<Record<ModelCapability, string>> = {
	vision: "Vision",
	reasoning: "Reasoning",
	fast: "Fast",
	tools: "Tools",
	files: "Files",
}

export const ChatModel = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what people call it: "Swift 2" */
	name: Schema.String,
	/** the heading it sits under in the picker: a family or a provider */
	group: Schema.String,
	/** one short line on what it's for: "Everyday tasks, quick answers" */
	description: Schema.optional(Schema.String),
	capabilities: Schema.Array(ModelCapability),
	/** the context window, in tokens */
	context: Schema.Number,
	/** dollars per million tokens, in and out */
	price: Schema.optional(Schema.Struct({ input: Schema.Number, output: Schema.Number })),
	/** why it can't be picked right now ("On the Pro plan"), or left out */
	unavailable: Schema.optional(Schema.String),
})
export type ChatModel = typeof ChatModel.Type

/** "128K", "1M", "2.4K", "900": a token count as people read it. */
export const formatTokens = (n: number): string => {
	if (!Number.isFinite(n) || n < 0) return "—"
	if (n < 1000) return String(Math.round(n))
	const [value, unit] = n >= 1_000_000 ? [n / 1_000_000, "M"] : [n / 1000, "K"]
	const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10
	return `${rounded}${unit}`
}

/** "$", "$$" or "$$$": how a model's output price compares, for a glance in a list. */
export const costTier = (model: Pick<ChatModel, "price">): 1 | 2 | 3 | undefined => {
	if (model.price === undefined) return undefined
	return model.price.output < 5 ? 1 : model.price.output < 30 ? 2 : 3
}

const dollars = (n: number) => (n < 1 ? `$${n.toFixed(2)}` : Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`)

/** "$3 in, $15 out per million tokens": the price in words. */
export const priceText = (model: Pick<ChatModel, "price">): string | undefined =>
	model.price === undefined ? undefined : `${dollars(model.price.input)} in, ${dollars(model.price.output)} out per million tokens`

/** Where a conversation's context window goes, in tokens. */
export const ContextUsage = /* @__PURE__ */ Schema.Struct({
	/** the window's size */
	limit: Schema.Number,
	/** instructions, memory and tools the app sends with every turn */
	system: Schema.Number,
	/** attached files and images */
	files: Schema.Number,
	/** the messages so far */
	conversation: Schema.Number,
})
export type ContextUsage = typeof ContextUsage.Type

export const usedTokens = (usage: ContextUsage) => usage.system + usage.files + usage.conversation

/** How full the window is, from 0 to 1. */
export const contextShare = (usage: ContextUsage) => (usage.limit <= 0 ? 1 : Math.min(1, usedTokens(usage) / usage.limit))

/** From here on the meter warns: the next long answer may not fit. */
export const CONTEXT_WARNING = 0.8

/** A rough count for text before a tokenizer has seen it: about four characters a token. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4)

/** A chat's name from its first question: the first line, cut at a word past `max` characters. */
export const chatTitle = (question: string, max = 60): string => {
	const line = question.trim().split("\n")[0]!.replace(/\s+/gu, " ")
	if (line.length <= max) return line
	const cut = line.slice(0, max)
	return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), Math.floor(max / 2))).trimEnd()}…`
}

/** An answer as a stream sends it: a few words at a time, each piece with its trailing space. */
export const answerPieces = (answer: string, words = 3): ReadonlyArray<string> => {
	const all = answer.match(/\S+\s*/gu) ?? []
	const out: Array<string> = []
	for (let i = 0; i < all.length; i += words) out.push(all.slice(i, i + words).join(""))
	return out
}

export const ChatProject = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
})
export type ChatProject = typeof ChatProject.Type

/** A file a project's assistant reads in every chat: its name, size in bytes and when it was added (ISO). */
export const KnowledgeFile = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	size: Schema.Number,
	/** the media type: "application/pdf" */
	type: Schema.optional(Schema.String),
	addedAt: Schema.String,
})
export type KnowledgeFile = typeof KnowledgeFile.Type

/** A conversation as the sidebar lists it. */
export const ConversationSummary = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** "Untitled chat" until the app names it */
	title: Schema.String,
	/** when it last changed, ISO */
	updatedAt: Schema.String,
	pinned: Schema.optional(Schema.Boolean),
	/** the project it's filed under, or left out */
	project: Schema.optional(Schema.NullOr(Schema.String)),
	/** a link to it is live */
	shared: Schema.optional(Schema.Boolean),
})
export type ConversationSummary = typeof ConversationSummary.Type

/** How a person rated a reply. */
export const Rating = /* @__PURE__ */ Schema.Literals(["good", "bad"])
export type Rating = typeof Rating.Type

/** What a person can say went wrong with a reply, as quick picks. */
export const feedbackReasons = [
	{ id: "inaccurate", label: "Not accurate" },
	{ id: "unhelpful", label: "Not helpful" },
	{ id: "instructions", label: "Didn't follow instructions" },
	{ id: "long", label: "Too long" },
	{ id: "unsafe", label: "Harmful or unsafe" },
] as const

/** How hard a reasoning model thinks before it answers. */
export const Effort = /* @__PURE__ */ Schema.Literals(["low", "medium", "high"])
export type Effort = typeof Effort.Type

/** A prompt an empty chat offers to start with: a card or a chip. */
export interface PromptSuggestion {
	readonly id: string
	/** the bold first words: "Plan a launch" */
	readonly title: string
	/** the rest, muted: "for a mobile app in six weeks" */
	readonly detail?: string | undefined
	/** what gets sent; the title and detail when left out */
	readonly prompt?: string | undefined
	/** a chip's mark: page, chart, document, search, code, table, idea, or none */
	readonly icon?: string | undefined
}
