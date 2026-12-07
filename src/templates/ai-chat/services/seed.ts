import type { Effort, ChatModel } from "../../../domain/Chat.ts"
import type { PromptSuggestion } from "../../../chat/PromptSuggestions.ts"
import type { ChatArtifact, ChatNode, ChatSettings, Conversation, Project, ReplyChunk } from "../domain/Chat.ts"
import { type Answer, answerTo } from "./answers.ts"
import { history } from "./history.ts"

// Sample data for the chat app: the models, the person's projects and past chats, and the answers
// the sample assistant writes. Times are hours before the service starts, so the sidebar's groups
// (Today, Yesterday, Previous 7 days…) always read right. Delete this file once your backend answers.

export const models: ReadonlyArray<ChatModel> = [
	{ id: "quill-4", name: "Quill 4", group: "Quill", description: "Careful answers, code and documents", capabilities: ["vision", "reasoning", "tools"], context: 200_000, price: { input: 3, output: 15 } },
	{ id: "quill-4-mini", name: "Quill 4 Mini", group: "Quill", description: "Quick everyday questions", capabilities: ["fast", "vision", "tools"], context: 128_000, price: { input: 0.25, output: 1.25 } },
	{ id: "quill-4-deep", name: "Quill 4 Deep", group: "Quill", description: "Hard problems: proofs, plans, debugging", capabilities: ["reasoning", "tools"], context: 200_000, price: { input: 15, output: 75 } },
	{ id: "ember-pro", name: "Ember Pro", group: "Ember", description: "Long documents and whole codebases", capabilities: ["vision", "files"], context: 1_000_000, price: { input: 2.5, output: 10 } },
	{ id: "ember-flash", name: "Ember Flash", group: "Ember", description: "Fast and cheap at any length", capabilities: ["fast", "files"], context: 1_000_000, price: { input: 0.1, output: 0.4 } },
	{ id: "fjord-70b", name: "Fjord 70B", group: "Open models", description: "Runs on your own servers", capabilities: ["fast"], context: 32_000, price: { input: 0.6, output: 0.6 } },
	{ id: "atlas-vision", name: "Atlas Vision", group: "Open models", capabilities: ["vision", "reasoning"], context: 64_000, price: { input: 1, output: 4 }, unavailable: "On the Pro plan" },
]

export const defaultSettings: ChatSettings = {
	theme: "system",
	defaultModel: "quill-4",
	instructions: "I'm a product engineer at a fintech startup. Prefer TypeScript, keep answers short, and show code before explaining it.",
	memory: true,
}

/** The person's projects, with what each one's assistant reads; `now` in milliseconds. */
export const seedProjects = (now: number): ReadonlyArray<Project> => {
	const at = (hours: number) => new Date(now - hours * 3_600_000).toISOString()
	return [
		{
			id: "launch",
			name: "Q1 launch",
			description: "Everything for the mobile launch: the plan, the pricing page and the announcement.",
			instructions: "We're launching the mobile app on March 3. Write for busy readers: the decision first, then the reason. Use our product name, Parley, never “the app”.",
			files: [
				{ id: "f1", name: "Launch brief v4.pdf", size: 284_000, type: "application/pdf", addedAt: at(30) },
				{ id: "f2", name: "Pricing research, interviews with 12 customers.docx", size: 96_000, type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", addedAt: at(52) },
				{ id: "f3", name: "Signups by month.csv", size: 1_900, type: "text/csv", addedAt: at(54) },
			],
		},
		{
			id: "thesis",
			name: "Thesis: urban heat islands",
			description: "Chapter drafts and sources for the thesis on surface temperature in desert cities.",
			instructions: "",
			files: [{ id: "f4", name: "Chapter 2 draft.docx", size: 142_000, type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", addedAt: at(80) }],
		},
	]
}

/** What an empty chat offers: each chip runs a real answer, so the first press shows what the app does. */
export const suggestions: ReadonlyArray<PromptSuggestion> = [
	{ id: "page", icon: "page", title: "Make a landing page", prompt: "Make a landing page for a coffee subscription called Morning Ritual" },
	{ id: "chart", icon: "chart", title: "Chart signups by month", prompt: "Chart our monthly signups for this year" },
	{ id: "document", icon: "document", title: "Draft a launch post", prompt: "Draft a launch announcement for our mobile app, called Parley for mobile" },
	{ id: "research", icon: "search", title: "Research passkey adoption", prompt: "Research how passkey adoption changed this year" },
	{ id: "code", icon: "code", title: "Write a retry helper", prompt: "Write a retry helper with exponential backoff in TypeScript" },
	{ id: "compare", icon: "table", title: "Compare Postgres and SQLite", prompt: "Compare Postgres and SQLite for a small team's internal tool" },
	{ id: "quick", icon: "idea", title: "Convert 350°F to Celsius", prompt: "Convert 350°F to Celsius" },
]

export const me = { id: "talia", name: "Talia Brennan", kind: "person" as const }
export const assistant = { id: "assistant", name: "Assistant", kind: "agent" as const }

/** How the next answer is written, and where its artifact goes. */
export interface ChunkOptions {
	readonly effort?: Effort
	/** the artifact it writes: its id, and which version this is */
	readonly artifact?: { readonly id: string; readonly version: number }
	/** files in the chat's project, which it searches first */
	readonly knowledge?: ReadonlyArray<string>
}

/** "high" effort thinks it through twice: the plan, then the checks. */
const thoughtsFor = (answer: Answer, effort: Effort) =>
	effort === "high"
		? `${answer.reasoning}\n\nBefore writing: check the edge cases, the numbers, and whether the shape of the answer fits the question. Cut anything they didn't ask for.`
		: answer.reasoning

/** The pieces of an answer in the order they stream: thoughts, tool calls, sources, the text, then an artifact. */
export const chunksFor = (
	answer: Answer,
	model: ChatModel | undefined,
	prompt: string,
	options: ChunkOptions = {},
): ReadonlyArray<ReplyChunk> => {
	const chunks: Array<ReplyChunk> = []
	const effort = options.effort ?? "medium"
	if (model?.capabilities.includes("reasoning") === true && effort !== "low") {
		const thoughts = thoughtsFor(answer, effort)
		for (const piece of thoughts.match(/\S+\s*/gu) ?? []) chunks.push({ _tag: "Thinking", text: piece })
		chunks.push({ _tag: "Thought", seconds: Math.max(2, Math.round(thoughts.length / (effort === "high" ? 9 : 18))) })
	}
	const knowledge = options.knowledge ?? []
	if (knowledge.length > 0 && answer.kind !== "quick") {
		const files = knowledge.slice(0, 3).map((name, i) => ({ id: `k${i}`, label: `K${i + 1}`, title: name, kind: "file", source: "Project knowledge" }))
		const call = { id: "knowledge", tool: "files", title: "Searched project knowledge", active: "Searching project knowledge", sources: files, summary: knowledge.length === 1 ? "1 file" : `${Math.min(3, knowledge.length)} files` }
		chunks.push({ _tag: "Step", step: { ...call, status: "running" } }, { _tag: "Step", step: { ...call, status: "succeeded", duration: "0.6s" } })
	}
	for (const call of answer.calls ?? []) {
		chunks.push({ _tag: "Step", step: { ...call, status: "running" } }, { _tag: "Step", step: call })
	}
	if ((answer.citations ?? []).length > 0) chunks.push({ _tag: "Sources", citations: answer.citations ?? [] })
	if ((answer.calls ?? []).length === 0 && model?.capabilities.includes("tools") === true && /latest|today|current|news|price|search/iu.test(prompt)) {
		chunks.push({ _tag: "Step", step: { id: "search", title: "Searched the web", status: "running", input: JSON.stringify({ query: prompt.slice(0, 80) }, null, 2) } })
		chunks.push({ _tag: "Step", step: { id: "search", title: "Searched the web", status: "succeeded", duration: "1.4s", input: JSON.stringify({ query: prompt.slice(0, 80) }, null, 2), result: JSON.stringify({ results: 8, top: "docs.example.dev" }, null, 2) } })
	}
	// a few words at a time, as tokens arrive; long answers in bigger pieces
	const size = answer.text.length > 6_000 ? 48 : 14
	for (let i = 0; i < answer.text.length; i += size) chunks.push({ _tag: "Text", text: answer.text.slice(i, i + size) })
	const made = answer.made
	if (made !== undefined) {
		const where = options.artifact ?? { id: "artifact", version: 1 }
		chunks.push({ _tag: "ArtifactStarted", artifact: { id: where.id, kind: made.kind, title: made.title, language: made.language, version: where.version } })
		// code arrives a line or two at a time
		for (let i = 0; i < made.source.length; i += 90) chunks.push({ _tag: "ArtifactText", text: made.source.slice(i, i + 90) })
		const after = answer.after === undefined ? "" : `\n\n${answer.after}`
		for (let i = 0; i < after.length; i += size) chunks.push({ _tag: "Text", text: after.slice(i, i + size) })
	}
	return chunks
}

// --- past chats ------------------------------------------------------------------------------------

interface SeedChat {
	readonly id: string
	readonly title: string
	readonly hoursAgo: number
	readonly pinned?: boolean
	readonly project?: string
	readonly model?: string
	/** what the person asked; the title when left out */
	readonly prompts?: ReadonlyArray<string>
}

const seedChats: ReadonlyArray<SeedChat> = [
	{
		id: "webhook-retries",
		title: "Retry logic for webhook deliveries",
		hoursAgo: 0.4,
		prompts: ["Write a retry helper for our webhook sender in TypeScript. It should back off and not hammer the receiver."],
	},
	{ id: "postgres-sqlite", title: "Postgres or SQLite for the admin tool", hoursAgo: 3, prompts: ["Compare Postgres and SQLite for our internal admin tool. Five engineers, one service."] },
	{ id: "signups-chart", title: "Monthly signups chart for the board deck", hoursAgo: 1.5, project: "launch", prompts: ["Chart our monthly signups for this year", "Add our goal line"] },
	{ id: "passkeys", title: "Passkey adoption this year", hoursAgo: 4, prompts: ["Research how passkey adoption changed this year"] },
	{ id: "standup", title: "Rewrite standup notes for the exec update", hoursAgo: 6 },
	{ id: "launch-plan", title: "Six-week launch plan", hoursAgo: 26, project: "launch", prompts: ["Plan a launch for our mobile app in six weeks."] },
	{ id: "crdts", title: "Explain CRDTs to a new engineer", hoursAgo: 30, pinned: true, prompts: ["Explain CRDTs like I'm a new engineer on the team."] },
	{ id: "pricing-page", title: "Pricing page copy, three tiers", hoursAgo: 52, project: "launch" },
	{ id: "heat-sources", title: "Sources on surface temperature in Phoenix", hoursAgo: 74, project: "thesis" },
	{ id: "sql-window", title: "SQL window function for running totals", hoursAgo: 99 },
	{ id: "flight", title: "Lisbon trip: three days, no car", hoursAgo: 130 },
	{ id: "regex", title: "Regex for Brazilian CPF numbers", hoursAgo: 190 },
	{ id: "interview", title: "Interview questions for a staff designer", hoursAgo: 260 },
	{ id: "lit-review", title: "Structure for the literature review chapter", hoursAgo: 330, project: "thesis", model: "quill-4-deep" },
	{ id: "budget", title: "Team offsite budget in a table", hoursAgo: 480 },
	{ id: "k8s", title: "Why is my pod stuck in CrashLoopBackOff?", hoursAgo: 640 },
	{ id: "naming", title: "Names for an internal deploy bot", hoursAgo: 900 },
	{ id: "contract", title: "Plain-language summary of the vendor contract", hoursAgo: 1_600 },
	{ id: "tax", title: "Quarterly estimated taxes, sole proprietor", hoursAgo: 3_100 },
	{ id: "onboarding", title: "Onboarding checklist for new hires", hoursAgo: 8_200 },
	{ id: "kanji", title: "日本語のメールを丁寧に書き直す", hoursAgo: 9_400 },
]

/** The sample chats, timed against `now` (milliseconds). */
export const seedConversations = (now: number): ReadonlyArray<Conversation> =>
	seedChats.map((chat) => {
		const at = (hours: number) => new Date(now - hours * 3_600_000).toISOString()
		const model = chat.model ?? "quill-4"
		const nodes: Array<ChatNode> = []
		const artifacts: Array<ChatArtifact> = []
		const told = history[chat.id]
		const prompts = told?.map((turn) => turn.prompt) ?? chat.prompts ?? [chat.title]
		let parent: string | null = null
		prompts.forEach((prompt, t) => {
			const user: ChatNode = { id: `${chat.id}-u${t}`, parent, role: "user", body: prompt, at: at(chat.hoursAgo + 0.05 - t * 0.02) }
			nodes.push(user)
			// the first chat was answered twice: the person asked for another version
			const versions = chat.id === "webhook-retries" ? 2 : 1
			for (let v = 0; v < versions; v++) {
				const last = artifacts.at(-1)
				const latest = last?.versions.at(-1)
				const turn = told?.[t]
				const answer: Answer = turn !== undefined ? { kind: "write", text: turn.answer, reasoning: turn.reasoning } : answerTo(prompt, false, v, last === undefined || latest === undefined ? {} : { artifact: { id: last.id, kind: last.kind, title: last.title, language: last.language, source: latest.source } })
				const id = `${chat.id}-a${t}-${v}`
				const written = at(chat.hoursAgo - t * 0.02 - v * 0.01)
				let artifact: ChatNode["artifact"]
				if (answer.made !== undefined) {
					const existing = artifacts.find((a) => a.id === answer.made?.id)
					const version = { source: answer.made.source, at: written, message: id }
					if (existing === undefined) {
						artifacts.push({ id: `${chat.id}-artifact`, kind: answer.made.kind, title: answer.made.title, language: answer.made.language, versions: [version] })
						artifact = { id: `${chat.id}-artifact`, version: 1 }
					} else {
						artifacts.splice(artifacts.indexOf(existing), 1, { ...existing, versions: [...existing.versions, version] })
						artifact = { id: existing.id, version: existing.versions.length + 1 }
					}
				}
				nodes.push({
					id,
					parent: user.id,
					role: "assistant",
					body: answer.after === undefined ? answer.text : `${answer.text}\n\n${answer.after}`,
					at: written,
					model,
					reasoning: { text: answer.reasoning, seconds: 4 + v * 3 },
					...(answer.calls === undefined ? {} : { steps: answer.calls }),
					...(answer.citations === undefined ? {} : { citations: answer.citations }),
					...(artifact === undefined ? {} : { artifact }),
				})
			}
			parent = nodes.at(-1)!.id
		})
		return {
			id: chat.id,
			title: chat.title,
			updatedAt: at(chat.hoursAgo),
			...(chat.pinned === true ? { pinned: true } : {}),
			...(chat.project === undefined ? {} : { project: chat.project }),
			model,
			nodes,
			selected: {},
			link: null,
			...(artifacts.length === 0 ? {} : { artifacts }),
		}
	})

/** What the sample transcriber hears: the words of a request, more of them the longer someone talks. */
export const spokenWords = "Can you summarize the three biggest risks in the launch plan and suggest one mitigation for each"

export const transcriptAt = (seconds: number) => {
	const words = spokenWords.split(" ")
	return words.slice(0, Math.min(words.length, Math.max(1, Math.round(seconds * 2.6)))).join(" ")
}

/** Many chats at once, for the worst case: two hundred, across two years. */
export const manyConversations = (now: number): ReadonlyArray<Conversation> =>
	Array.from({ length: 200 }, (_, i) => ({
		id: `bulk-${i}`,
		title: i % 17 === 0
			? "A very long conversation title that someone typed as their whole first message without stopping to think about the sidebar"
			: `${["Draft", "Review", "Question about", "Notes on", "Fix for"][i % 5]} ${["the billing export", "Q3 roadmap", "flaky test in CI", "onboarding email", "rate limits"][i % 5]} #${i + 1}`,
		updatedAt: new Date(now - i * 3.7 * 3_600_000).toISOString(),
		model: "quill-4",
		nodes: [],
		selected: {},
		link: null,
	}))

// --- the fixtures ----------------------------------------------------------------------------------

const longEmail = "bartholomew.fitzgerald@northwind-industries-holdings.example.com"
const longUrl = "https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved"
const longFile = "Q3 Board Deck — FINAL (revised) v12 [approved by legal].pdf"
const cameraFile = "IMG_20250914_183022_HDR_portrait_edited_edited.HEIC"

/**
 * The worst case's projects: a long name, right-to-left and CJK names, one letter, no files and
 * fourteen files with long names and sizes from 1 byte to 1.28 GB.
 */
export const worstProjects = (now: number): ReadonlyArray<Project> => {
	const at = (hours: number) => new Date(now - hours * 3_600_000).toISOString()
	return [
		{
			id: "board",
			name: "Board meeting prep for Northwind Industries Holdings, fiscal year 2027 planning cycle",
			description: `Everything Aleksandra Wiśniewska-Kowalczyk sends before the board meets. Questions go to ${longEmail}.`,
			instructions: "Answer for a board audience: the decision first, then the numbers, then the risks. ".repeat(12).trim(),
			files: [
				{ id: "w-f1", name: longFile, size: 48_213_504, type: "application/pdf", addedAt: at(2) },
				{ id: "w-f2", name: cameraFile, size: 3_204_112, type: "image/heic", addedAt: at(30) },
				{ id: "w-f3", name: "a.txt", size: 1, type: "text/plain", addedAt: at(40) },
				{ id: "w-f4", name: "Benachrichtigungseinstellungen-Übersicht-2026.xlsx", size: 1_284_000_000, addedAt: at(9_000) },
				...Array.from({ length: 10 }, (_, i) => ({
					id: `w-f${i + 5}`, name: `Q3 Board Deck — FINAL (revised) v${i + 1} [approved by legal].pdf`, size: 1_284 * (i + 1), type: "application/pdf", addedAt: at(100 + i * 50),
				})),
			],
		},
		{ id: "rtl", name: "مشروع إطلاق التطبيق في الرياض", description: "", instructions: "", files: [] },
		{ id: "cjk", name: "王秀英的毕业论文", description: "城市热岛效应的章节草稿和资料来源。", instructions: "", files: [{ id: "w-cjk", name: "第二章草稿.docx", size: 0, addedAt: at(5) }] },
		{ id: "j", name: "J", description: "", instructions: "", files: [] },
	]
}

const worstChat = (
	now: number,
	chat: { readonly id: string; readonly title: string; readonly hoursAgo: number; readonly ask: string; readonly answer: string; readonly attachments?: ChatNode["attachments"] },
	extra: Partial<Conversation> = {},
): Conversation => {
	const at = (hours: number) => new Date(now - hours * 3_600_000).toISOString()
	return {
		id: chat.id,
		title: chat.title,
		updatedAt: at(chat.hoursAgo),
		model: "quill-4",
		nodes: [
			{ id: `${chat.id}-u`, parent: null, role: "user", body: chat.ask, at: at(chat.hoursAgo + 0.01), ...(chat.attachments === undefined ? {} : { attachments: chat.attachments }) },
			{ id: `${chat.id}-a`, parent: `${chat.id}-u`, role: "assistant", body: chat.answer, at: at(chat.hoursAgo), model: "quill-4" },
		],
		selected: {},
		link: null,
		...extra,
	}
}

/**
 * The worst case's chats: titles that are a URL, one letter, emoji, Arabic, Japanese, a German
 * compound, blank and very long; a message with long attachments; then two hundred more across two years.
 */
export const worstConversations = (now: number): ReadonlyArray<Conversation> => [
	worstChat(now, {
		id: "w-url", title: longUrl, hoursAgo: 0.1,
		ask: `Summarize the comments on ${longUrl} and send the list to ${longEmail}.`,
		answer: `I read the 1,284 unresolved comments. The three that block the launch are from **Aleksandra Wiśniewska-Kowalczyk**, **Christopher Alexander Montgomery III** and **J**.\n\nI'll send the list to ${longEmail} once you confirm.`,
		attachments: [
			{ id: "w-att1", name: longFile, size: 48_213_504, type: "application/pdf" },
			{ id: "w-att2", name: cameraFile, size: 3_204_112, type: "image/heic" },
		],
	}, { pinned: true, project: "board" }),
	worstChat(now, { id: "w-j", title: "J", hoursAgo: 0.5, ask: "j", answer: "Did you mean to send more? Tell me what you'd like to do." }),
	worstChat(now, { id: "w-emoji", title: "🦊👩🏽‍💻 Fox's onboarding plan", hoursAgo: 1, ask: "Plan 👩🏽‍💻 Priya's first week", answer: "Here's a five-day plan for 👩🏽‍💻 Priya." }),
	worstChat(now, {
		id: "w-rtl", title: "ملخص اجتماع فريق المنتج يوم الأحد", hoursAgo: 2, ask: "لخص ملاحظات الاجتماع في ثلاث نقاط",
		answer: "١. الإطلاق في ٣ مارس.\n٢. التسعير لم يحسم بعد.\n٣. نور الهدى عبد الرحمن تتابع مع الفريق القانوني.",
	}, { project: "rtl" }),
	worstChat(now, { id: "w-cjk", title: "顧客の請求書でPDFの会社名が切れる問題を調査する", hoursAgo: 3, ask: "顧客の請求書でPDFの会社名が切れる問題を調べて", answer: "会社名が長い場合、PDFのセルの幅を超えて切れています。" }, { project: "cjk" }),
	worstChat(now, { id: "w-german", title: "Benachrichtigungseinstellungen", hoursAgo: 5, ask: "Übersetze Benachrichtigungseinstellungen", answer: "Notification settings." }),
	worstChat(now, { id: "w-blank", title: "Untitled chat", hoursAgo: 7, ask: "   ", answer: "Your message was empty. What can I help with?" }, { project: "board" }),
	worstChat(now, {
		id: "w-long", hoursAgo: 26,
		title: "Invoice PDF cuts off long company names when the customer's legal entity includes a parenthetical registration number, and support has 1,284 tickets about it",
		ask: "Why do invoices cut off long company names?",
		answer: "The template sets a fixed width on the name cell. Names like “Konstantin Oberhauser-Wettstein Holdings (Registration No. 9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f)” run past it.",
	}),
	...manyConversations(now).map((chat) => ({ ...chat, updatedAt: new Date(Date.parse(chat.updatedAt) - 40 * 3_600_000).toISOString() })),
]
