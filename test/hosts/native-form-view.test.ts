import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { FormView } from "../../src/native/FormView.ts"
import { role, run } from "./native.ts"

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllEnvs()
})

describe("native form view", () => {
	it("opens a date question on the reader's day, not UTC's", () => {
		vi.stubEnv("TZ", "America/New_York")
		// the evening of November 30 in New York
		vi.useFakeTimers({ now: Date.parse("2026-12-01T01:00:00Z"), toFake: ["Date"] })
		return run(Effect.gen(function* () {
			const play = yield* Play.make(FormView, { label: "Trip", records: [], fields: [{ key: "start", label: "Start", kind: "date" }], view: { layout: "form", form: { title: "Trip", fields: [{ key: "start" }] } }, locale: "en-US" })
			yield* play.fire(role("button", { name: /^Start/u }), "press", {})
			yield* play.expect(Locator.text("November 2026")).toExist()
			expect(play.root.model()).toBeDefined()
		}))
	})
})
