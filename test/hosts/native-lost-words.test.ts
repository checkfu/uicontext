import * as Native from "@effect/ui-native/Native"
import { TestDevice } from "@effect/ui-native/testing"
import { UiSchema } from "effect/ui"
import { Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { it } from "vitest"
import { Button } from "../../src/native/Button.ts"
import { lostWords } from "../../src/native/canvas/LostWords.ts"
import { role, run } from "./native.ts"

// On a phone too, words typed in a shape someone else removed are said back before they're gone.

const Message = UiSchema.TaggedEnum({ PressedLose: {} })
const Host = Native.component({ name: "LostWordsHost", model: Schema.Struct({}), message: Message }).make({
	init: () => ({}),
	update: { PressedLose: ($) => $.run(lostWords("half a thought ")) },
	view: (h) => Button(h, { label: "Lose", onPress: Message.PressedLose() }),
})

it("says the words back in an alert", () =>
	run(
		Effect.gen(function* () {
			const play = yield* Play.make(Host, {})
			yield* play.fire(role("button", { name: "Lose" }), "press", { x: 0, y: 0 })
			const device = yield* TestDevice.TestDevice
			device.answerAlert("OK")
		}),
	))
