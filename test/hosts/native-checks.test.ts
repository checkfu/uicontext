import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { ChecksEvents, type ChecksProps } from "../../src/Checks.core.ts"
import { Checks } from "../../src/native/Checks.ts"
import { role, run } from "./native.ts"

// CI checks on a phone: the browser's core (../../src/Checks.core.ts), with Re-run and the switches.

const press = { x: 0, y: 0 }

const props: ChecksProps = {
	id: "512",
	checks: [
		{ name: "Typecheck", status: "passed", required: true, duration: 41_000 },
		{ name: "Unit tests", status: "failed", required: true, description: "2 of 318 failed", duration: 72_000 },
		{ name: "Preview", status: "pending", required: false },
	],
	autoFix: false,
	autoMerge: true,
	can: ["rerun", "auto"],
}

describe("checks on native", () => {
	it("counts the checks, says why one failed, and re-runs it", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Checks, props)
			yield* play.expect(Locator.text("Failed · 2 of 318 failed")).toExist()
			yield* play.expect(Locator.text("1m 12s")).toExist()
			yield* play.expect(Locator.text("Waits on 1 failed check.")).toExist()
			yield* play.fire(role("button", { name: "Re-run Unit tests" }), "press", press)
			expect(play.root.emitted).toEqual([ChecksEvents.RequestedRerun({ id: "512", check: "Unit tests" })])
		})))

	it("holds Re-run while a request travels, and shows a refusal", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Checks, { ...props, outcome: { _tag: "Refused", request: "rerun:Unit tests", reason: "The runner is offline." } })
			yield* play.expect(role("alert", { name: "The runner is offline." })).toExist()
			const held = yield* Play.make(Checks, { ...props, outcome: { _tag: "Pending", request: "rerun:Unit tests" } })
			yield* held.expect(Locator.text("Starting…")).toExist()
		})))

	it("offers no Re-run without the right to", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Checks, { ...props, can: [] })
			yield* play.expect(role("button", { name: "Re-run Unit tests" })).toBeAbsent()
		})))
})
