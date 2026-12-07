import * as Native from "@effect/ui-native/Native"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { a11yState } from "../../src/native/AccessibilityState.ts"
import { Checkbox } from "../../src/native/Checkbox.ts"
import { run } from "./native.ts"

describe("accessibility state", () => {
	it("is the same object for the same flags", () => {
		expect(a11yState({ selected: true })).toBe(a11yState({ selected: true }))
		expect(a11yState({ selected: true })).not.toBe(a11yState({ selected: false }))
		expect(a11yState({ checked: "mixed", disabled: true })).toEqual({ checked: "mixed", disabled: true })
	})

	it("isn't sent again when a row renders with the same state", () =>
		run(
			Effect.gen(function* () {
				const Rows = Native.component({
					name: "Rows",
					props: Schema.Struct({}),
					model: Schema.Struct({ n: Schema.Number }),
					message: Schema.Struct({ _tag: Schema.Literal("Bumped") }),
				}).make({
					init: () => ({ n: 0 }),
					update: { Bumped: ($) => $.evolve({ n: (n) => n + 1 }) },
					view: (h, model) =>
						h.view.children(
							...["a", "b", "c"].map((id) => Checkbox(h, { key: id, checked: id === "b", label: id, onToggle: () => ({ _tag: "Bumped" }) as const })),
							h.text.prop("testID", "count").on("press", { _tag: "Bumped" } as const).children(String(model.n)),
						),
				})
				const play = yield* Play.make(Rows, {})
				const host = (yield* TestHost.TestHost).host
				host.clearOperations()
				yield* play.fire(Locator.testId("count"), "press", { x: 0, y: 0 })
				yield* TestHost.settle
				expect(host.operations().filter((o) => o.includes("accessibilityState"))).toEqual([])
			}),
		))
})
