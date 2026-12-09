import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import type { RunSummary } from "../../src/domain/Run.ts"
import { RunHistoryEvents, type RunHistoryProps } from "../../src/Runs.core.ts"
import { RunHistory } from "../../src/native/RunHistory.ts"
import { role, run, styleOf } from "./native.ts"

// Run history on a phone: the browser's rules (../../src/Runs.core.ts) drawn as a list on a card.

const press = { x: 0, y: 0 }

const runs: ReadonlyArray<RunSummary> = [
	{ id: "r3", title: "Invoice sync", status: "failed", reason: "Rate limit exceeded", trigger: "Schedule", startedAt: "2026-11-29T16:00:00Z", sideEffects: true, can: ["replay", "delete"] },
	{ id: "r2", title: "New lead to CRM", status: "running", trigger: "Webhook", startedAt: "2026-11-29T15:10:00Z", can: ["stop"] },
	{ id: "r1", title: "Weekly digest", status: "succeeded", trigger: "Schedule", startedAt: "2026-11-28T09:00:00Z", durationMs: 2100, can: ["delete"] },
]
const props: RunHistoryProps = { label: "Runs", runs, status: "ready", timeZone: "UTC", locale: "en-US" }

describe("run history on native", () => {
	it("opens a run, stops one, and asks before a replay that repeats its writes", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(RunHistory, props)
				expect(styleOf(play.root.get(Locator.testId("run-r1"))).accessibilityLabel).toMatch(/^Succeeded, Weekly digest, Sat, Nov 28/u)
				yield* play.fire(Locator.testId("run-r1"), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(RunHistoryEvents.RequestedOpen({ id: "r1" }))
				yield* play.fire(Locator.testId("run-stop-r2"), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(RunHistoryEvents.RequestedStop({ id: "r2" }))
				yield* play.fire(Locator.testId("run-replay-r3"), "press", press)
				yield* play.expect(Locator.text("Replay this run?")).toExist()
				yield* play.fire(role("button", { name: "Replay" }).pipe(Locator.inside(Locator.tag("modal"))), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(RunHistoryEvents.RequestedReplay({ ids: ["r3"], from: "failed" }))
			}),
		))

	it("filters by outcome, and ticks runs for a bulk delete", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(RunHistory, { ...props, selectable: true })
				yield* play.fire(role("button", { name: "Failed 1" }), "press", press)
				yield* play.expect(Locator.testId("run-r1")).toBeAbsent()
				yield* play.fire(role("button", { name: "All 3" }), "press", press)
				yield* play.fire(role("checkbox", { name: /^Select Weekly digest/u }), "press", press)
				yield* play.expect(Locator.text("1 selected")).toExist()
				yield* play.fire(role("button", { name: "Delete" }), "press", press)
				yield* play.fire(role("button", { name: "Delete" }).pipe(Locator.inside(Locator.tag("modal"))), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(RunHistoryEvents.RequestedDelete({ ids: ["r1"] }))
			}),
		))

	it("says what an empty history means", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(RunHistory, { ...props, runs: [], empty: { title: "No runs yet", hint: "Run now starts one." } })
				yield* play.expect(Locator.text("Run now starts one.")).toExist()
			}),
		))
})
