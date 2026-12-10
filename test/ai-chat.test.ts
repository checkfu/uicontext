import { Effect, Layer, Ref, Stream } from "effect"
import { describe, expect, it } from "vitest"
import { percentText } from "../src/chat/ContextMeter.ts"
import { dateGroupOf, groupByDate, matchesQuery } from "../src/chat/ConversationList.ts"
import { groupModels } from "../src/chat/ModelPicker.ts"
import { promptOf } from "../src/chat/PromptSuggestions.ts"
import { speakable } from "../src/chat/ReadAloud.ts"
import { answerPieces, chatTitle, contextShare, costTier, estimateTokens, formatTokens, priceText } from "../src/domain/Chat.ts"
import { pathOf, siblingOf, titleFrom, type ChatNode } from "../src/templates/ai-chat/domain/Chat.ts"
import { Chats, ChatsFixture } from "../src/templates/ai-chat/services/Chats.ts"
import { answerTo, kindOf } from "../src/templates/ai-chat/services/answers.ts"
import { chunksFor, models, suggestions } from "../src/templates/ai-chat/services/seed.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"

// The AI chat pieces' rules: token and price words, the sidebar's date groups and search, the
// versions of a conversation, and the sample service's answers, stops and deletes.

describe("chat domain words", () => {
	it("reads token counts and prices as people do", () => {
		expect([formatTokens(900), formatTokens(2_400), formatTokens(128_000), formatTokens(1_000_000), formatTokens(-1)]).toEqual(["900", "2.4K", "128K", "1M", "—"])
		expect(costTier({ price: { input: 0.1, output: 0.4 } })).toBe(1)
		expect(costTier({ price: { input: 3, output: 15 } })).toBe(2)
		expect(costTier({ price: { input: 15, output: 75 } })).toBe(3)
		expect(costTier({})).toBeUndefined()
		expect(priceText({ price: { input: 0.25, output: 1.25 } })).toBe("$0.25 in, $1.25 out per million tokens")
		expect(estimateTokens("abcdefgh")).toBe(2)
	})

	it("never says 0% for a started chat, nor 100% before it's full", () => {
		expect(percentText(0)).toBe("0%")
		expect(percentText(0.001)).toBe("1%")
		expect(percentText(0.996)).toBe("99%")
		expect(percentText(1)).toBe("100%")
		expect(contextShare({ limit: 100, system: 60, files: 60, conversation: 0 })).toBe(1)
	})

	it("names a chat from its first question, cut at a word", () => {
		expect(chatTitle("  Who has   the most open issues?\nand why")).toBe("Who has the most open issues?")
		expect(chatTitle("Which of the export issues still need a reviewer before Friday's release goes out", 40)).toBe("Which of the export issues still need a…")
	})

	it("streams an answer a few words at a time, losing nothing", () => {
		const answer = "Three issues are open, two of them urgent.\n\n- WEB-12"
		expect(answerPieces(answer, 3)).toEqual(["Three issues are ", "open, two of ", "them urgent.\n\n- ", "WEB-12"])
		expect(answerPieces(answer).join("")).toBe(answer)
		expect(answerPieces("")).toEqual([])
	})

	it("groups models by family in the order they come", () => {
		expect(groupModels(models).map((g) => g.group)).toEqual(["Quill", "Ember", "Open models"])
	})

	it("sends a suggestion's own prompt, or its title and detail", () => {
		expect(promptOf({ id: "a", title: "Plan a launch", detail: "in six weeks" })).toBe("Plan a launch in six weeks")
		expect(promptOf({ id: "b", title: "Hi", prompt: "Say hello" })).toBe("Say hello")
	})

	it("reads replies aloud without their code or markup", () => {
		expect(speakable("Use **this**:\n\n```ts\nconst a = 1\n```\n\nThen [see docs](https://x.dev).")).toBe("Use this: Code omitted. Then see docs.")
		expect(speakable("Keep *one* ~~old~~ `snake_case` and `a_b` __name__, then | a > b.")).toBe("Keep one old snake_case and a_b name, then a b.")
	})
})

describe("conversation list", () => {
	const now = "2026-11-30T16:00:00.000Z"
	it("puts chats under Today, Yesterday, the previous 7 and 30 days, months and years", () => {
		const at = (hours: number) => new Date(Date.parse(now) - hours * 3_600_000).toISOString()
		expect(dateGroupOf(at(1), now, "UTC")).toBe("Today")
		expect(dateGroupOf(at(20), now, "UTC")).toBe("Yesterday")
		expect(dateGroupOf(at(24 * 4), now, "UTC")).toBe("Previous 7 days")
		expect(dateGroupOf(at(24 * 20), now, "UTC")).toBe("Previous 30 days")
		expect(dateGroupOf("2026-08-03T10:00:00Z", now, "UTC")).toBe("August")
		expect(dateGroupOf("2025-08-03T10:00:00Z", now, "UTC")).toBe("2025")
		expect(dateGroupOf("not a date", now, "UTC")).toBe("Older")
	})

	it("follows the reader's calendar day, not UTC's", () => {
		// 03:00 UTC is still the evening before in Los Angeles
		expect(dateGroupOf("2026-11-30T03:00:00Z", "2026-11-30T16:00:00Z", "America/Los_Angeles")).toBe("Yesterday")
		expect(dateGroupOf("2026-11-30T03:00:00Z", "2026-11-30T16:00:00Z", "UTC")).toBe("Today")
	})

	it("groups newest first and keeps each heading once", () => {
		const groups = groupByDate([
			{ updatedAt: "2026-11-20T10:00:00Z" }, { updatedAt: "2026-11-30T15:00:00Z" }, { updatedAt: "2026-11-30T09:00:00Z" },
		], now, "UTC")
		expect(groups.map((g) => [g.label, g.items.length])).toEqual([["Today", 2], ["Previous 30 days", 1]])
	})

	it("matches every word of a search, in any order and case", () => {
		expect(matchesQuery("Postgres or SQLite for the admin tool", "sqlite ADMIN")).toBe(true)
		expect(matchesQuery("Postgres or SQLite", "mysql")).toBe(false)
		expect(matchesQuery("日本語のメール", "メール")).toBe(true)
	})
})

describe("conversation versions", () => {
	const node = (id: string, parent: string | null, role: "user" | "assistant" = "user"): ChatNode => ({ id, parent, role, body: id, at: "" })
	const nodes = [node("q1", null), node("a1", "q1", "assistant"), node("a1b", "q1", "assistant"), node("q2", "a1b"), node("q1b", null), node("a2", "q1b", "assistant")]

	it("shows the newest version under each parent by default", () => {
		expect(pathOf(nodes, {}).map((p) => `${p.node.id} ${p.index}/${p.count}`)).toEqual(["q1b 2/2", "a2 1/1"])
	})

	it("follows the selected versions, and a pick over what's stored", () => {
		expect(pathOf(nodes, { root: "q1" }).map((p) => p.node.id)).toEqual(["q1", "a1b", "q2"])
		expect(pathOf(nodes, { root: "q1" }, { q1: "a1" }).map((p) => p.node.id)).toEqual(["q1", "a1"])
	})

	it("steps between siblings, and not past the ends", () => {
		expect(siblingOf(nodes, "a1b", -1)?.id).toBe("a1")
		expect(siblingOf(nodes, "a1b", 1)).toBeUndefined()
		expect(siblingOf(nodes, "q1", 1)?.id).toBe("q1b")
	})

	it("titles a chat from its first words, cut at a word", () => {
		expect(titleFrom("## Plan a launch")).toBe("Plan a launch")
		expect(titleFrom("")).toBe("Untitled chat")
		expect(titleFrom("Write a retry helper for our webhook sender in TypeScript please")).toBe("Write a retry helper for our webhook sender in…")
	})
})

describe("sample answers match the question", () => {
	it("maps prompts to the kind of answer they need", () => {
		const cases: ReadonlyArray<readonly [string, string]> = [
			["Compare Postgres and SQLite for a desktop app, with a table and a code sample", "compare"],
			["React vs Vue for a small dashboard?", "compare"],
			["Write a retry helper in TypeScript", "code"],
			["A function that slugifies titles", "code"],
			["SQL window function for running totals", "code"],
			["Plan a product launch for a mobile app in six weeks", "plan"],
			["Onboarding checklist for new hires", "plan"],
			["Rewrite standup notes for the exec update", "write"],
			["Draft an email to Dana about the export fix", "write"],
			["Explain CRDTs to a new engineer", "explain"],
			["Why is my pod stuck in CrashLoopBackOff?", "debug"],
			["My build fails with a TypeError", "debug"],
			["Summarize the vendor contract", "summarize"],
			["Names for an internal deploy bot", "ideas"],
			["Lisbon trip: three days, no car", "plan"],
			["Quarterly estimated taxes, sole proprietor", "clarify"],
			["Write the full guide to deploying this", "long"],
			["Give me the 500-line table of calling codes", "huge-code"],
		]
		expect(cases.map(([prompt]) => [prompt, kindOf(prompt)])).toEqual(cases)
		expect(kindOf("anything", true)).toBe("image")
	})

	it("answers a comparison with a table, its recommendation, and the code it asked for", () => {
		const answer = answerTo("Compare Postgres and SQLite for a desktop app, with a table and a code sample", false, 0)
		expect(answer.text).toContain("| | Postgres | SQLite |")
		expect(answer.text).toContain("For a desktop app, **SQLite**")
		expect(answer.text).toContain("```ts")
		expect(answer.text).not.toContain("withRetry")
	})

	it("gives code for code, steps for a plan, prose for writing, a list for ideas", () => {
		expect(answerTo("Write a retry helper in TypeScript", false, 0).text).toContain("withRetry")
		expect(answerTo("Write a function to parse csv rows", false, 0).text).toMatch(/export const parseCsvRows/u)
		expect(answerTo("Plan a team offsite in 4 weeks", false, 0).text).toMatch(/Week 4/u)
		expect(answerTo("Draft an email to Dana about the export fix", false, 0).text).toContain("Hi Dana,")
		expect(answerTo("Names for an internal deploy bot", false, 0).text).toMatch(/^Some names for an internal deploy bot:/u)
	})

	it("restates a request it can't place and asks one question, never an unrelated answer", () => {
		const answer = answerTo("Quarterly estimated taxes, sole proprietor", false, 0)
		expect(answer.text).toContain("“Quarterly estimated taxes, sole proprietor”")
		expect(answer.text.match(/\?/gu)?.length).toBe(1)
		expect(answer.text).not.toMatch(/```|\|/u)
	})

	it("writes a different version for Try again", () => {
		expect(answerTo("Write a retry helper in TypeScript", false, 1).text).not.toBe(answerTo("Write a retry helper in TypeScript", false, 0).text)
	})
})

describe("sample Chats service", () => {
	const run = <A, E>(effect: Effect.Effect<A, E, Chats>) =>
		Effect.runPromise(effect.pipe(Effect.provide(Chats.sample), Effect.provide(Layer.succeed(SampleLatency, 0))))

	it("thinks only with a reasoning model", () => {
		const quick = chunksFor({ text: "Hi", reasoning: "think", kind: "clarify" }, models.find((m) => m.id === "quill-4-mini"), "x")
		expect(quick.some((c) => c._tag === "Thinking")).toBe(false)
		const careful = chunksFor({ text: "Hi", reasoning: "think", kind: "clarify" }, models.find((m) => m.id === "quill-4"), "x")
		expect(careful[0]?._tag).toBe("Thinking")
	})

	it("starts a chat with its first message and stores the answer as the selected version", () =>
		run(Effect.gen(function* () {
			const chats = yield* Chats
			yield* Stream.runDrain(chats.ask({ conversation: "new-1", model: "quill-4", user: { id: "u1", parent: null, body: "Compare Postgres and SQLite" }, reply: { id: "r1", parent: "u1" } }))
			const chat = yield* chats.conversation("new-1")
			expect(chat.title).toBe("Compare Postgres and SQLite")
			expect(pathOf(chat.nodes, chat.selected).map((p) => p.node.id)).toEqual(["u1", "r1"])
			expect(chat.nodes.find((n) => n.id === "r1")?.body).toContain("| Setup |")
			yield* Stream.runDrain(chats.ask({ conversation: "new-1", model: "ember-pro", reply: { id: "r2", parent: "u1" } }))
			const again = yield* chats.conversation("new-1")
			expect(pathOf(again.nodes, again.selected).map((p) => `${p.node.id} ${p.index}/${p.count}`)).toEqual(["u1 1/1", "r2 2/2"])
			// trying again with another model leaves the chat's own model alone
			expect(again.model).toBe("quill-4")
		})))

	it("keeps what a stopped answer wrote, marked stopped", () =>
		run(Effect.gen(function* () {
			const chats = yield* Chats
			const taken = yield* Ref.make(0)
			yield* chats.ask({ conversation: "new-2", model: "quill-4-mini", user: { id: "u1", parent: null, body: "Write the full guide" }, reply: { id: "r1", parent: "u1" } }).pipe(
				Stream.filter((c) => c._tag === "Text"),
				Stream.take(3),
				Stream.tap(() => Ref.update(taken, (n) => n + 1)),
				Stream.runDrain,
			)
			const chat = yield* chats.conversation("new-2")
			const answer = chat.nodes.find((n) => n.id === "r1")
			expect(answer?.end?.status).toBe("stopped")
			expect(answer?.body.length).toBeGreaterThan(0)
			expect(answer?.body.length).toBeLessThan(200)
		})))

	it("deletes a chat and brings it back", () =>
		run(Effect.gen(function* () {
			const chats = yield* Chats
			yield* chats.remove("crdts")
			expect((yield* chats.list).conversations.some((c) => c.id === "crdts")).toBe(false)
			yield* chats.restore("crdts")
			expect((yield* chats.list).conversations.find((c) => c.id === "crdts")?.pinned).toBe(true)
		})))

	it("shares a snapshot, counts it, and stops sharing", () =>
		run(Effect.gen(function* () {
			const chats = yield* Chats
			const link = yield* chats.share("webhook-retries", false)
			expect(link.messages).toBe(2)
			expect((yield* chats.list).conversations.find((c) => c.id === "webhook-retries")?.shared).toBe(true)
			yield* chats.unshare("webhook-retries")
			expect((yield* chats.conversation("webhook-retries")).link).toBeNull()
		})))

	it("starts from the stress case or an empty account", async () => {
		const listOf = (fixture: "worst" | "empty") => Effect.runPromise(Effect.gen(function* () {
			const chats = yield* Chats
			return { list: yield* chats.list, project: fixture === "worst" ? yield* chats.project("board") : undefined }
		}).pipe(Effect.provide(Chats.sample), Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(ChatsFixture, fixture)))))
		const worst = await listOf("worst")
		expect(worst.list.conversations.length).toBeGreaterThan(200)
		expect(worst.list.conversations.map((c) => c.title)).toContain("J")
		expect(worst.list.projects.map((p) => p.name)).toContain("مشروع إطلاق التطبيق في الرياض")
		expect(worst.project?.files).toHaveLength(14)
		const empty = await listOf("empty")
		expect(empty.list).toEqual({ conversations: [], projects: [] })
	})
})

describe("answers that make things, research and fit the question", () => {
	const run = <A, E>(effect: Effect.Effect<A, E, Chats>) =>
		Effect.runPromise(effect.pipe(Effect.provide(Chats.sample), Effect.provide(Layer.succeed(SampleLatency, 0))))

	it("reads each suggestion as the answer it demonstrates", () => {
		expect(suggestions.map((s) => kindOf(promptOf(s)))).toEqual(["page", "chart", "document", "research", "code", "compare", "quick"])
		expect(kindOf("make it dark", false, { artifact: { id: "a", kind: "page", title: "T", language: "html", source: "" } })).toBe("revise")
		// without an artifact, "make it dark" is just a request to place
		expect(kindOf("make it dark")).not.toBe("revise")
		expect(kindOf("What's the weather like?", false, { research: true })).toBe("research")
	})

	it("answers a quick question in one line", () => {
		expect(answerTo("Convert 350°F to Celsius", false, 0).text).toBe("**177 °C.** Most ovens round it to 180 °C.")
		expect(answerTo("Convert 100 C to F", false, 0).text).toBe("**212 °F.**")
	})

	it("cites only sources it found, and searches before it writes", () => {
		const answer = answerTo("Research how passkey adoption changed this year", false, 0)
		const labels = new Set((answer.citations ?? []).map((c) => c.label))
		const markers = [...answer.text.matchAll(/\[(\d+)\]/gu)].map((m) => m[1])
		expect(markers.length).toBeGreaterThan(3)
		expect(markers.every((m) => labels.has(m!))).toBe(true)
		expect(answer.calls?.map((c) => c.status)).toEqual(["succeeded", "succeeded", "succeeded"])
		const chunks = chunksFor(answer, models.find((m) => m.id === "quill-4"), "x")
		const order = chunks.map((c) => c._tag).filter((t, i, all) => all[i - 1] !== t)
		expect(order).toEqual(["Thinking", "Thought", "Step", "Sources", "Text"])
	})

	it("thinks less at low effort and longer at high", () => {
		const answer = answerTo("Explain CRDTs to a new engineer", false, 0)
		const model = models.find((m) => m.id === "quill-4")
		const seconds = (effort: "low" | "medium" | "high") => chunksFor(answer, model, "x", { effort }).flatMap((c) => (c._tag === "Thought" ? [c.seconds] : []))
		expect(seconds("low")).toEqual([])
		expect(seconds("high")[0]!).toBeGreaterThan(seconds("medium")[0]!)
	})

	it("keeps every version of an artifact, and a follow-up revises the newest", () =>
		run(Effect.gen(function* () {
			const chats = yield* Chats
			yield* Stream.runDrain(chats.ask({ conversation: "art", model: "quill-4", user: { id: "u1", parent: null, body: "Make a landing page for a coffee subscription called Morning Ritual" }, reply: { id: "r1", parent: "u1" } }))
			yield* Stream.runDrain(chats.ask({ conversation: "art", model: "quill-4", user: { id: "u2", parent: "r1", body: "make it dark" }, reply: { id: "r2", parent: "u2" } }))
			const chat = yield* chats.conversation("art")
			const artifact = chat.artifacts?.[0]
			expect(chat.artifacts).toHaveLength(1)
			expect(artifact?.title).toBe("Morning Ritual landing page")
			expect(artifact?.versions.map((v) => v.message)).toEqual(["r1", "r2"])
			expect(artifact?.versions[0]?.source).toContain("--bg: #fbf8f4")
			expect(artifact?.versions[1]?.source).toContain("--bg: #14110f")
			expect(chat.nodes.find((n) => n.id === "r2")?.artifact).toEqual({ id: artifact?.id, version: 2 })
		})))

	it("starts a chat in a project and answers from its files", () =>
		run(Effect.gen(function* () {
			const chats = yield* Chats
			const chunks = yield* Stream.runCollect(chats.ask({ conversation: "proj", model: "quill-4", project: "launch", user: { id: "u1", parent: null, body: "Summarize the launch brief" }, reply: { id: "r1", parent: "u1" } }))
			expect([...chunks].some((c) => c._tag === "Step" && c.step.title === "Searched project knowledge")).toBe(true)
			const chat = yield* chats.conversation("proj")
			expect(chat.project).toBe("launch")
			expect(chat.nodes.find((n) => n.id === "r1")?.body).toContain("Launch brief v4.pdf")
		})))

	it("adds, removes and instructs a project's knowledge, and refuses what's too big", () =>
		run(Effect.gen(function* () {
			const chats = yield* Chats
			yield* chats.addFiles("thesis", [{ name: "Heat map.csv", size: 2_000, type: "text/csv" }])
			const added = yield* chats.project("thesis")
			expect(added.files[0]?.name).toBe("Heat map.csv")
			yield* chats.removeFile("thesis", added.files[0]!.id)
			yield* chats.setInstructions("thesis", "Cite every number.")
			const after = yield* chats.project("thesis")
			expect(after.files.some((f) => f.name === "Heat map.csv")).toBe(false)
			expect(after.instructions).toBe("Cite every number.")
			const refused = yield* Effect.flip(chats.addFiles("thesis", [{ name: "Raw footage.mov", size: 2_000_000_000, type: "video/quicktime" }]))
			expect(refused._tag).toBe("ChatRefused")
		})))
})
