import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { MemoryViewerEvents, type MemoryViewerProps } from "../../src/Memory.core.ts"
import { MemoryViewer } from "../../src/native/Memory.ts"
import { role, run } from "./native.ts"

// Memory on a phone: the browser's core (../../src/Memory.core.ts), changed by touch.

const press = { x: 0, y: 0 }

const props: MemoryViewerProps = {
	id: "wren",
	label: "What Wren remembers",
	timeZone: "UTC",
	locale: "en-US",
	can: ["correct", "forget", "approve", "reset"],
	memory: { state: "on" },
	entries: [
		{ id: "m1", text: "Bea wants prices per 12 oz bag.", state: "remembered", group: "Preferences", savedAt: "2026-12-01T09:00:00Z" },
		{ id: "m2", text: "Halden is the preferred importer.", state: "remembered", group: "Suppliers" },
		{ id: "m3", text: "Lantern Roasters is the closest rival.", state: "proposed", author: "Taught by Sam" },
	],
}

describe("memory on native", () => {
	it("approves a proposed entry, corrects one in place, and forgets one after asking", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(MemoryViewer, props)
				yield* play.expect(role("heading", { name: "To review (1)" })).toExist()
				yield* play.expect(role("heading", { name: "Suppliers" })).toExist()
				yield* play.fire(role("button", { name: "Approve: Lantern Roasters is the closest rival." }), "press", press)
				yield* play.fire(role("button", { name: "Correct: Bea wants prices per 12 oz bag." }), "press", press)
				yield* play.fire(Locator.testId("memory-m1-draft"), "input", { value: "Bea wants prices per 12 oz and per kilo." })
				yield* play.fire(role("button", { name: "Save" }), "press", press)
				yield* play.fire(role("button", { name: "Forget: Halden is the preferred importer." }), "press", press)
				yield* play.expect(Locator.text("Forget this?")).toExist()
				yield* play.fire(role("button", { name: "Forget" }), "press", press)
				expect(play.root.emitted).toEqual([
					MemoryViewerEvents.RequestedApprove({ id: "wren", entry: "m3" }),
					MemoryViewerEvents.RequestedCorrect({ id: "wren", entry: "m1", text: "Bea wants prices per 12 oz and per kilo." }),
					MemoryViewerEvents.RequestedForget({ id: "wren", entry: "m2" }),
				])
			}),
		))

	it("searches, and says when nothing matches", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(MemoryViewer, props)
				yield* play.fire(Locator.testId("memory-wren-search"), "input", { value: "kilo" })
				yield* play.expect(Locator.text("Nothing remembered matches “kilo”.")).toExist()
				yield* play.fire(role("button", { name: "Clear search" }), "press", press)
				yield* play.expect(role("heading", { name: "Suppliers" })).toExist()
			}),
		))

	it("draws hundreds of entries a page at a time", () =>
		run(
			Effect.gen(function* () {
				const entries = Array.from({ length: 250 }, (_, i) => ({ id: `n${i}`, text: `Note ${i + 1}.`, state: "remembered" as const }))
				const play = yield* Play.make(MemoryViewer, { ...props, entries })
				yield* play.expect(Locator.text("Note 100.")).toExist()
				yield* play.expect(Locator.text("Note 101.", { exact: false })).toBeAbsent()
				yield* play.fire(role("button", { name: "Show 100 more" }), "press", press)
				yield* play.expect(Locator.text("Note 200.")).toExist()
				yield* play.expect(role("button", { name: "Show 50 more" })).toExist()
			}),
		))
})
