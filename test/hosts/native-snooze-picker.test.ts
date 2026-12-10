import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { SnoozePicker, type SnoozePickerOptions } from "../../src/native/SnoozePicker.ts"
import type { SnoozePickerOptions as WebSnoozePickerOptions } from "../../src/SnoozePicker.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, run } from "./native.ts"

// Snooze on a phone: a pick's row hands back its moment.

parity<Accepts<SnoozePickerOptions<never>, WebSnoozePickerOptions<never>>>(true)

const Message = UiSchema.TaggedEnum({ Typed: { text: Schema.String }, Snoozed: { until: Schema.String } })

const Harness = Native.component({
	name: "SnoozeHarness",
	model: Schema.Struct({ text: Schema.String, until: Schema.String }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ text: "", until: "" }),
	update: { Typed: ($, { text }) => $.evolve({ text }), Snoozed: ($, { until }) => $.evolve({ until }) },
	view: (h, model) =>
		h.view.children(
			h.text.prop("testID", "until").children(model.until),
			SnoozePicker(h, { now: "2026-12-09T22:10", locale: "en-US", text: model.text, onText: (text) => Message.Typed({ text }), onChange: (until) => Message.Snoozed({ until }) }),
		),
})

describe("native snooze picker", () => {
	it("hands back a quick pick's moment", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Harness, {})
				yield* play.fire(Locator.testId("snooze-preset-3"), "press", { x: 0, y: 0 })
				expect(Locator.textOf(play.root.get(Locator.testId("until")))).toBe("2026-12-14T09:00")
			}),
		))
})
