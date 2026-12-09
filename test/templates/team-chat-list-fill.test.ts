import { Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { fillSummary, ListFillEvents, ListFillLogic, ListFillMessage, proposalProps } from "../../src/templates/team-chat/list-fill.ts"
import { ApplyFill, FillList, OpenFill, ReadFill } from "../../src/templates/team-chat/queries/ChannelAi.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { columnLabel, withColumn } from "../../src/templates/team-chat/domain/ChannelTools.ts"
import { Chat } from "../../src/templates/team-chat/services/Chat.ts"
import { ChannelAi, dueIn } from "../../src/templates/team-chat/services/ChannelAi.ts"

// Fill a list column with AI: it proposes a value per item from what people said, with the message it
// rests on. Nothing changes until the reader applies one, and applying sets only that column.

const run = <A, E>(effect: Effect.Effect<A, E, ChannelAi | Chat | TestClock.TestClock>) =>
	effect.pipe(
		Effect.provide(ChannelAi.sample.pipe(Layer.provideMerge(Chat.sample))),
		Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())),
		Effect.runPromise,
	)

describe("team chat: fill a list column with AI", () => {
	it("reads deadlines the way people write them", () => {
		expect(dueIn("Press kit to the agency by Friday", "2026-11-30T10:00:00.000Z")).toBe("2026-12-04")
		expect(dueIn("embargo lifts at 9 AM on the 18th", "2026-11-30T10:00:00.000Z")).toBe("2026-12-18")
		expect(dueIn("legal is done by Dec 12", "2026-11-30T10:00:00.000Z")).toBe("2026-12-12")
		expect(dueIn("no date here", "2026-11-30T10:00:00.000Z")).toBeNull()
		const item = { id: "i", title: "x", status: "todo" as const, priority: "p2" as const, owner: null, due: null }
		expect(withColumn(item, "status", "later")).toEqual(item)
		expect(withColumn(item, "owner", "maya").owner).toBe("maya")
		expect(columnLabel("status", "doing", () => null)).toBe("In progress")
		expect(columnLabel("due", null, () => null)).toBe("None")
	})

	it("proposes with sources, changes nothing until applied, then sets only that column", () =>
		run(Effect.gen(function* () {
			const ai = yield* ChannelAi
			const chat = yield* Chat
			const before = (yield* chat.tools("launch-q3")).list!.items
			const asked = yield* ai.fillList({ conversation: "launch-q3", column: "status" })
			expect(asked.status).toBe("reading")
			expect((yield* Effect.flip(ai.applyFill({ id: asked.id, items: null }))).reason).toMatch(/still reading/u)
			yield* TestClock.adjust("2 seconds")
			const ready = yield* ai.fill(asked.id)
			expect(ready.status).toBe("ready")
			const hero = ready.proposals.find((p) => p.item === "launch-4")
			expect(hero?.value).toBe("done")
			expect(hero?.cites[0]?.who).toBe("Lena Fischer")
			expect((yield* chat.tools("launch-q3")).list!.items).toEqual(before)
			const applied = yield* ai.applyFill({ id: asked.id, items: ["launch-4"] })
			expect(applied.proposals.find((p) => p.item === "launch-4")?.status).toBe("applied")
			const after = (yield* chat.tools("launch-q3")).list!.items
			expect(after.find((i) => i.id === "launch-4")).toEqual({ ...before.find((i) => i.id === "launch-4")!, status: "done" })
			expect(after.filter((i) => i.id !== "launch-4")).toEqual(before.filter((i) => i.id !== "launch-4"))
			// once nothing waits, the fill is done
			let last = applied
			for (const p of applied.proposals.filter((x) => x.status === "pending")) last = yield* ai.skipFill({ id: asked.id, item: p.item })
			expect(last.status).toBe("done")
			expect(yield* ai.openFill("launch-q3")).toBeNull()
		})))

	it("refuses a list that isn't there, and a fill thrown away stays away", () =>
		run(Effect.gen(function* () {
			const ai = yield* ChannelAi
			expect((yield* Effect.flip(ai.fillList({ conversation: "random", column: "owner" }))).reason).toMatch(/no list/u)
			const asked = yield* ai.fillList({ conversation: "launch-q3", column: "due" })
			yield* TestClock.adjust("2 seconds")
			yield* ai.discardFill(asked.id)
			expect((yield* Effect.flip(ai.applyFill({ id: asked.id, items: null }))).reason).toMatch(/already settled/u)
		})))
})

describe("team chat: the list's AI fill", () => {
	const fill = { id: "f1", conversation: "c", column: "owner" as const, status: "reading" as const, read: 12, at: "2026-12-01T00:00:00.000Z", proposals: [{ item: "i1", value: "lena", status: "pending" as const, cites: [{ message: "m1", conversation: "c", who: "Lena Fischer", text: "I'll take it" }] }] }
	const props = { conversation: "c", items: [{ id: "i1", title: "Press kit", status: "todo" as const, priority: "p2" as const, owner: null, due: null }], people: [{ id: "lena", name: "Lena Fischer" }] }

	it("asks for the picked column, reads until ready, and tells the list when a proposal lands", () => {
		const s = Story.start(ListFillLogic, props)
		s.resolve(OpenFill, null)
		s.send(ListFillMessage.PickedColumn({ value: "later" }))
		expect(s.current.model.busy).toBe(false)
		s.send(ListFillMessage.PickedColumn({ value: "owner" }))
		s.resolve(FillList, fill)
		expect(fillSummary(s.current.model.fill!)).toBe("Reading 12 messages for owner…")
		s.resolve(ReadFill, { ...fill, status: "ready" })
		expect(fillSummary(s.current.model.fill!)).toBe("1 change proposed. Only you see this until you apply.")
		expect(proposalProps("owner", fill.proposals[0]!, (id) => (id === "lena" ? "Lena Fischer" : null))).toMatchObject({ value: { value: "lena", label: "Lena Fischer" }, status: "pending", reason: "Lena Fischer: “I'll take it”" })
		s.send(ListFillMessage.PressedApply({ item: "i1" }))
		s.resolve(ApplyFill, { ...fill, status: "done", proposals: [{ ...fill.proposals[0]!, status: "applied" }] }).emitted(ListFillEvents.ChangedList())
		expect(fillSummary(s.current.model.fill!)).toBe("All settled.")
	})
})
