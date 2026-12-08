import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { ReplayInputEvents } from "../../src/ReplayInput.core.ts"
import { ReplayInput } from "../../src/native/ReplayInput.ts"
import { run } from "./native.ts"

// Replay with changes on a phone: a value that arrived over several lines is edited over several
// lines, and its breaks go out with Replay.

const press = { x: 0, y: 0 }

describe("replay input on native", () => {
	it("keeps a multi-line value multi-line", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ReplayInput, { label: "Replay", fields: [{ path: "memo", label: "Memo", value: "First line\nSecond line" }, { path: "id", label: "ID", value: "evt_1" }] })
				const multiline = (testID: string) => Locator.elements(play.root.container).find((n) => n.props?.["testID"] === testID)?.props?.["multiline"]
				expect(multiline("replay-input-memo")).toBe(true)
				expect(multiline("replay-input-id")).toBe(false)
				yield* play.fire(Locator.testId("replay-input-replay"), "press", press)
				expect(play.root.emitted).toEqual([ReplayInputEvents.RequestedReplay({ values: { memo: "First line\nSecond line", id: "evt_1" } })])
			}),
		))
})
