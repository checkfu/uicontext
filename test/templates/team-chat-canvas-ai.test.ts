import { Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { toMarkdown } from "../../src/Blocks.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { CanvasAiEvents, CanvasAiLogic, CanvasAiMessage, canvasDraftProps } from "../../src/templates/team-chat/canvas-ai.ts"
import { canvasDraftTitle } from "../../src/templates/team-chat/domain/ChannelTools.ts"
import { AskCanvas, OpenCanvasDraft, ReadCanvasDraft, SettleCanvasDraft } from "../../src/templates/team-chat/queries/ChannelAi.ts"
import { Chat } from "../../src/templates/team-chat/services/Chat.ts"
import { ChannelAi } from "../../src/templates/team-chat/services/ChannelAi.ts"

// Ask AI on a canvas: the AI writes a draft the canvas reads as it fills in; nothing changes until the
// reader confirms, and then their own save adds it to the canvas or replaces it.

const run = <A, E>(effect: Effect.Effect<A, E, ChannelAi | Chat | TestClock.TestClock>) =>
	effect.pipe(
		Effect.provide(ChannelAi.sample.pipe(Layer.provideMerge(Chat.sample))),
		Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())),
		Effect.runPromise,
	)

describe("team chat: Ask AI on a canvas", () => {
	it("writes a draft from the canvas and the conversation, and changes the canvas only on confirm", () =>
		run(Effect.gen(function* () {
			const ai = yield* ChannelAi
			const chat = yield* Chat
			const before = (yield* chat.tools("launch-q3")).canvas!
			const asked = yield* ai.askCanvas({ conversation: "launch-q3", prompt: "Turn this into a launch checklist", fromConversation: true })
			expect(asked.status).toBe("writing")
			expect((yield* ai.openDraft("launch-q3"))?.id).toBe(asked.id)
			yield* TestClock.adjust("600 millis")
			expect((yield* ai.draft(asked.id)).text.length).toBeGreaterThan(0)
			// a draft still being written can't go on the canvas
			expect((yield* Effect.flip(ai.settle({ id: asked.id, destination: "append", text: "x" }))).reason).toMatch(/still writing/u)
			yield* TestClock.adjust("30 seconds")
			const done = yield* ai.draft(asked.id)
			expect(done.status).toBe("draft")
			expect(done.text).toContain("- [ ]")
			expect(done.text).toContain("From the conversation")
			expect((yield* chat.tools("launch-q3")).canvas!.blocks).toEqual(before.blocks)
			expect(yield* ai.settle({ id: asked.id, destination: "append", text: "## Next\n\n- Book the room" })).toBe("Added to Q3 launch plan.")
			const after = (yield* chat.tools("launch-q3")).canvas!
			expect(after.blocks.length).toBeGreaterThan(before.blocks.length)
			expect(toMarkdown(after.blocks)).toContain("Book the room")
			expect(yield* ai.openDraft("launch-q3")).toBeNull()
			// settled once is settled
			expect((yield* Effect.flip(ai.settle({ id: asked.id, destination: "replace", text: "x" }))).reason).toMatch(/already settled/u)
		})))

	it("stops with what it wrote, replaces on confirm, and refuses an empty ask", () =>
		run(Effect.gen(function* () {
			const ai = yield* ChannelAi
			const chat = yield* Chat
			expect((yield* Effect.flip(ai.askCanvas({ conversation: "launch-q3", prompt: "  ", fromConversation: false }))).reason).toMatch(/what to write/u)
			const asked = yield* ai.askCanvas({ conversation: "launch-q3", prompt: "Sum up what we decided", fromConversation: false })
			yield* TestClock.adjust("700 millis")
			yield* ai.stop(asked.id)
			const stopped = yield* ai.draft(asked.id)
			expect(stopped.status).toBe("draft")
			yield* TestClock.adjust("30 seconds")
			expect((yield* ai.draft(asked.id)).text).toBe(stopped.text)
			yield* ai.settle({ id: asked.id, destination: "replace", text: "Only this." })
			expect(toMarkdown((yield* chat.tools("launch-q3")).canvas!.blocks).trim()).toBe("Only this.")
		})))

	it("opens the prompt's draft, closes the prompt, and tells the canvas when the draft lands", () => {
		const draft = { id: "d1", conversation: "c", prompt: "Write a plan", fromConversation: true, status: "writing" as const, text: "", at: "2026-12-01T00:00:00.000Z" }
		const s = Story.start(CanvasAiLogic, { conversation: "c", title: "Plan", asking: true })
		s.resolve(OpenCanvasDraft, null)
		s.send(CanvasAiMessage.SubmittedAsk())
		expect(s.current.emitted).toEqual([])
		s.send(CanvasAiMessage.ChangedPrompt({ value: "Write a plan" }))
		s.send(CanvasAiMessage.SubmittedAsk()).emitted(CanvasAiEvents.RequestedCloseAsk())
		s.resolve(AskCanvas, draft).emitted(CanvasAiEvents.ChangedDrafting({ on: true }))
		s.resolve(ReadCanvasDraft, { ...draft, text: "## Pl" })
		s.resolve(ReadCanvasDraft, { ...draft, status: "draft", text: "## Plan" })
		expect(s.current.model.draft?.status).toBe("draft")
		expect(canvasDraftProps("Plan", { ...s.current.model, draft: s.current.model.draft! }).destinations.map((d) => d.id)).toEqual(["append", "replace"])
		s.send(CanvasAiMessage.Confirmed({ destination: "append", text: "## Plan" }))
		s.resolve(SettleCanvasDraft, "Added to Plan.").emitted(CanvasAiEvents.ChangedCanvas())
		s.send(CanvasAiMessage.Closed()).emitted(CanvasAiEvents.ChangedDrafting({ on: false }))
		expect(canvasDraftTitle("x".repeat(80))).toMatch(/…$/u)
	})
})
