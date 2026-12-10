import { Effect, Layer, Stream } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { type AskChunk, type AskQuestion, answerOver, piecesOf, scopeOf, writeApproval, writeOf } from "../../src/templates/issue-tracker/domain/Ask.ts"
import { type Asking, messagesOf } from "../../src/templates/issue-tracker/ask.ts"
import { defaultStates } from "../../src/templates/issue-tracker/domain/Workspace.ts"
import { Ask } from "../../src/templates/issue-tracker/services/Ask.ts"
import { Credits } from "../../src/templates/issue-tracker/services/Credits.ts"
import { Issues } from "../../src/templates/issue-tracker/services/Issues.ts"

// Ask: questions answered from what the chat is about, every issue named is cited, and a change waits
// for the asker's Confirm before their own writes make it.

const run = <A, E>(effect: Effect.Effect<A, E, Ask | Issues | Credits | TestClock.TestClock>) =>
	effect.pipe(
		Effect.provide(Ask.sample.pipe(Layer.provideMerge(Layer.mergeAll(Issues.sample, Credits.sample)))),
		Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())),
		Effect.runPromise,
	)

/** Asks and waits for the whole answer: the chat it went to. */
const asked = (question: AskQuestion) => Effect.gen(function* () {
	const chunks = yield* Stream.runCollect((yield* Ask).ask(question))
	const started = chunks.find((c) => c._tag === "Started")
	return started?._tag === "Started" ? started.chat : ""
})

const issue = (id: string, title: string, state: string, priority: string | null, assignee: string | null) => {
	const s = defaultStates.find((x) => x.id === state)!
	return { id, kind: "issue" as const, title: `${id} ${title}`, text: "", href: `/issues/${id}`, issue: { id, state: s.id, category: s.category, priority, assignee } }
}

describe("issue tracker: ask", () => {
	it("reads an address's scope, and anything else as the workspace", () => {
		expect(scopeOf("issue", "WEB-12")).toEqual({ kind: "issue", ref: "WEB-12" })
		expect(scopeOf("nonsense", "x")).toEqual({ kind: "workspace", ref: "" })
		expect(scopeOf("cycle", undefined)).toEqual({ kind: "workspace", ref: "" })
	})

	it("cites every issue an answer names, and says so when nothing matches", () => {
		const open = defaultStates.find((s) => s.category === "unstarted")!.id
		const done = defaultStates.find((s) => s.category === "completed")!.id
		const sources = [
			issue("WEB-1", "Export invoices as CSV", open, "urgent", null),
			issue("WEB-2", "Dark mode for settings", open, "low", "priya"),
			issue("WEB-3", "Checkout crash on Safari", done, "high", "kwame"),
		]
		const risk = answerOver("What looks at risk?", "the workspace", sources, defaultStates, "kwame")
		expect(risk.citations.map((c) => c.id)).toEqual(["WEB-1"])
		expect(risk.answer).toMatch(/1 urgent or high priority issue still open in the workspace, 1 of them with nobody on it/u)
		expect(risk.answer).toContain("[1]")
		const match = answerOver("anything about invoices export?", "the workspace", sources, defaultStates, "kwame")
		expect(match.citations[0]?.id).toBe("WEB-1")
		expect(answerOver("pricing page copy", "Cycle 3", sources, defaultStates, "kwame").answer).toBe("Nothing in Cycle 3 talks about that. Try other words, or ask about the whole workspace.")
	})

	it("proposes a change only when it can tell which issues and what to", () => {
		const open = defaultStates.find((s) => s.category === "unstarted")!.id
		const sources = [issue("WEB-1", "Export invoices", open, null, null), issue("WEB-2", "Export receipts", open, null, null), issue("WEB-9", "Dark mode", open, null, null)]
		const done = defaultStates.find((s) => s.category === "completed")!
		expect(writeOf("Move the export issues to done", sources, defaultStates, "kwame")).toMatchObject({ key: "status", value: done.id, issues: ["WEB-1", "WEB-2"], label: `Move 2 issues to ${done.name}` })
		expect(writeOf("Assign WEB-9 to me", sources, defaultStates, "kwame")).toMatchObject({ key: "assignee", value: "kwame", issues: ["WEB-9"] })
		expect(writeOf("Assign WEB-9 to nobody-here", sources, defaultStates, "kwame")).toBeNull()
		expect(answerOver("Move them somewhere", "the workspace", sources, defaultStates, "kwame").write).toBeNull()
	})

	it("keeps a chat on what it started about, and waits for Confirm before changing anything", () =>
		run(Effect.gen(function* () {
			const ask = yield* Ask
			const issues = yield* Issues
			const target = (yield* issues.list).find((i) => i.values["assignee"] !== "kwame")!
			const asks = Effect.map((yield* Credits).credits, ({ uses }) => uses.filter((u) => u.feature === "ask").length)
			const asksBefore = yield* asks
			const chat = yield* asked({ chat: null, question: "Who's working on it?", scope: { kind: "issue", ref: target.id }, files: [] })
			// a follow-up in the chat can't widen it
			yield* asked({ chat, question: `Assign ${target.id} to me`, scope: { kind: "workspace", ref: "" }, files: [{ id: "f1", name: "shot.png", type: "image/png" }] })
			const [saved] = yield* ask.chats
			expect(saved?.scope).toEqual({ kind: "issue", ref: target.id })
			expect(saved?.about.startsWith(target.id)).toBe(true)
			// one issue: where it stands and who has it, cited
			expect(saved!.turns[0]!.answer).toMatch(new RegExp(`^${target.id} .+ is .+, and (.+ has it|nobody is on it yet) \\[1\\]\\.`, "u"))
			const turn = saved!.turns[1]!
			expect(turn.write).toMatchObject({ status: "waiting", issues: [target.id], value: "kwame" })
			expect((yield* issues.list).find((i) => i.id === target.id)?.values["assignee"]).not.toBe("kwame")
			expect(writeApproval(chat, turn, { id: "kwame", name: "Kwame" })?.state).toEqual({ _tag: "Pending" })
			yield* ask.change({ _tag: "Answer", chat, turn: turn.id, confirm: true })
			expect((yield* issues.list).find((i) => i.id === target.id)?.values["assignee"]).toBe("kwame")
			expect((yield* Effect.flip(ask.change({ _tag: "Answer", chat, turn: turn.id, confirm: false }))).reason).toBe("This change was already answered.")
			const after = (yield* ask.chats)[0]!
			const messages = messagesOf(after, null, {}, "2026-12-01T00:00:00.000Z")
			expect(messages.find((m) => m.id === `${turn.id}:q`)?.attachments?.map((a) => a.name)).toEqual(["shot.png"])
			expect(messages.find((m) => m.id === turn.id)?.body).toMatch(/\*\*Confirmed\.\*\* Done: assign 1 issue to /u)
			// each question draws on credits
			expect((yield* asks) - asksBefore).toBe(2)
		})))

	it("declines without a change, rates an answer, and deletes a chat", () =>
		run(Effect.gen(function* () {
			const ask = yield* Ask
			const issues = yield* Issues
			const before = yield* issues.list
			const chat = yield* asked({ chat: null, question: "Close every issue", scope: { kind: "workspace", ref: "" }, files: [] })
			const turn = (yield* ask.chats)[0]!.turns[0]!
			expect(turn.write?.status).toBe("waiting")
			yield* ask.change({ _tag: "Answer", chat, turn: turn.id, confirm: false })
			expect(yield* issues.list).toEqual(before)
			yield* ask.change({ _tag: "Rate", chat, turn: turn.id, rating: "good" })
			expect((yield* ask.chats)[0]!.turns[0]).toMatchObject({ rating: "good", write: { status: "declined" } })
			yield* ask.change({ _tag: "Delete", chat })
			expect(yield* ask.chats).toEqual([])
			expect((yield* Effect.flip(asked({ chat: null, question: "  ", scope: { kind: "workspace", ref: "" }, files: [] }))).reason).toBe("Write a question.")
		})))

	it("streams an answer a few words at a time, then stores it whole with what it proposes", () =>
		run(Effect.gen(function* () {
			const ask = yield* Ask
			const chunks: ReadonlyArray<AskChunk> = yield* Stream.runCollect(ask.ask({ chat: null, question: "Close every issue", scope: { kind: "workspace", ref: "" }, files: [] }))
			expect(chunks[0]?._tag).toBe("Started")
			expect(chunks.at(-1)?._tag).toBe("Finished")
			const written = chunks.flatMap((c) => (c._tag === "Wrote" ? [c.text] : [])).join("")
			const [turn] = (yield* ask.chats)[0]!.turns
			expect(written).toBe(turn!.answer)
			expect(turn).toMatchObject({ write: { status: "waiting" } })
			expect(turn!.stopped).toBeUndefined()
			expect(piecesOf("one two three four")).toEqual(["one two three ", "four"])
		})))

	it("stops an answer where it got to: stored as far as it went, proposing nothing", () =>
		run(Effect.gen(function* () {
			const ask = yield* Ask
			const issues = yield* Issues
			const before = yield* issues.list
			let started: AskChunk | undefined
			const chunks = yield* Stream.runCollect(ask.ask({ chat: null, question: "Close every issue", scope: { kind: "workspace", ref: "" }, files: [] }).pipe(
				Stream.tap((c) => {
					if (c._tag === "Started") started = c
					// Stop right after the first words land
					return c._tag === "Wrote" && started?._tag === "Started" ? ask.change({ _tag: "Stop", chat: started.chat, turn: started.turn }).pipe(Effect.orDie) : Effect.void
				}),
			))
			expect(chunks.filter((c) => c._tag === "Wrote")).toHaveLength(1)
			expect(chunks.some((c) => c._tag === "Finished")).toBe(false)
			const [turn] = (yield* ask.chats)[0]!.turns
			expect(turn).toMatchObject({ stopped: true, write: null })
			const first = chunks[1]
			expect(turn!.answer).toBe(first?._tag === "Wrote" ? first.text.trimEnd() : "")
			expect(yield* issues.list).toEqual(before)
			// nothing left to stop
			expect((yield* Effect.flip(ask.change({ _tag: "Stop", chat: (yield* ask.chats)[0]!.id, turn: turn!.id }))).reason).toBe("That answer is already in.")
			// the stopped answer says so; one still arriving shows its words with the caret
			const stopped = messagesOf((yield* ask.chats)[0]!, null, {}, "2026-12-01T00:00:00.000Z").at(-1)
			expect(stopped?.end).toEqual({ status: "stopped" })
			const asking: Asking = { question: "Who has what?", files: [], request: "r", chat: "c", turn: "t", body: "Who has ", citations: [], stopping: false, done: false }
			expect(messagesOf(null, asking, {}, "2026-12-01T00:00:00.000Z").at(-1)).toMatchObject({ id: "t", body: "Who has ", streaming: true })
		})))
})
