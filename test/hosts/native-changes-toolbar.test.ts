import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, it } from "vitest"
import { ChangesToolbar, type ChangesToolbarOptions } from "../../src/native/ChangesToolbar.ts"
import type { ChangesToolbarOptions as WebOptions } from "../../src/ChangesToolbar.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, role, run } from "./native.ts"

parity<Accepts<Omit<ChangesToolbarOptions<never>, "end">, Omit<WebOptions<never>, "end">>>(true)

// Files and Commits on a phone: a tap switches what shows under the bar.

const View = Schema.Literals(["files", "commits"])
const Bar = Native.component({
	name: "Bar",
	model: Schema.Struct({ view: View }),
	message: UiSchema.TaggedEnum({ Viewed: { view: View } }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ view: "files" as const }),
	update: { Viewed: ($, { view }) => $.evolve({ view }) },
	view: (h, model) => h.view.children(
		ChangesToolbar(h, { view: model.view, files: 6, commits: 3, additions: 12, deletions: 4, onView: (view) => ({ _tag: "Viewed" as const, view }) }),
		h.text.children(`showing ${model.view}`),
	),
})

describe("changes toolbar on native", () => {
	it("switches between files and commits", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Bar, {})
			yield* play.expect(Locator.text("showing files")).toExist()
			yield* play.fire(role("button", { name: "Commits 3" }), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("showing commits")).toExist()
		})))
})
