import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, it } from "vitest"
import { SettingCard } from "../../src/native/SettingCard.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { role, run } from "./native.ts"

// A live setting in an agent's answer on a phone: the switch and the choice ask for a value, and a
// locked one can't.

const press = { x: 0, y: 0 }

const Answer = Native.component({
	name: "Answer",
	model: Schema.Struct({ cleanup: Schema.Boolean, review: Schema.String }),
	message: UiSchema.TaggedEnum({ Changed: { id: Schema.String, value: Schema.Union([Schema.Boolean, Schema.String]) } }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ cleanup: false, review: "one" }),
	update: { Changed: ($, { id, value }) => (id === "cleanup" ? $.evolve({ cleanup: value === true }) : $.evolve({ review: String(value) })) },
	view: (h, model) => h.view.children(
		SettingCard(h, { key: "cleanup", title: "Delete branches after merge", control: { _tag: "Switch", on: model.cleanup }, onChange: (value) => ({ _tag: "Changed" as const, id: "cleanup", value }) }),
		SettingCard(h, {
			key: "review", title: "Reviews before merge",
			control: { _tag: "Choice", value: model.review, options: [{ value: "one", label: "One" }, { value: "two", label: "Two" }] },
			onChange: (value) => ({ _tag: "Changed" as const, id: "review", value }),
		}),
		SettingCard(h, { key: "spend", title: "Spend limit", control: { _tag: "Choice", value: "200", options: [{ value: "200", label: "$200" }] }, locked: "Only owners change this.", onChange: (value) => ({ _tag: "Changed" as const, id: "spend", value }) }),
		h.text.children(`cleanup ${String(model.cleanup)} review ${model.review}`),
	),
})

describe("setting card on native", () => {
	it("changes a switch and a choice, and says why a locked one can't", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Answer, {})
			yield* play.fire(role("switch", { name: "Delete branches after merge" }), "change", { checked: true })
			yield* play.expect(Locator.text("cleanup true review one")).toExist()
			yield* play.fire(role("button", { name: "One" }), "press", press)
			yield* play.fire(role("radio", { name: "Two" }), "press", press)
			yield* play.expect(Locator.text("cleanup true review two")).toExist()
			yield* play.expect(Locator.text("Only owners change this.")).toExist()
		})))
})
