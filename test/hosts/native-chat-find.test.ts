import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, it } from "vitest"
import type { FindBarOptions as WebFindBarOptions } from "../../src/ChatFind.ts"
import { FindBar, type FindBarOptions, findMatches, stepMatch } from "../../src/native/ChatFind.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, role, run } from "./native.ts"

parity<Accepts<FindBarOptions<never>, WebFindBarOptions<never>>>(true)

// Find in Chat on a phone: typing counts the matches, the arrows step through them, Done closes.

const parts = [{ id: "a", text: "Sort the rows" }, { id: "b", text: "sorted, then sort again" }]
const press = { x: 0, y: 0 }

const Bar = Native.component({
	name: "Bar",
	props: Schema.Struct({}),
	model: Schema.Struct({ query: Schema.String, index: Schema.Number, open: Schema.Boolean }),
	message: UiSchema.TaggedEnum({ Edited: { query: Schema.String }, Stepped: { by: Schema.Literals([1, -1]) }, Closed: {} }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ query: "", index: 0, open: true }),
	update: {
		Edited: ($, { query }) => $.evolve({ query, index: Math.max(0, findMatches(parts, query).length - 1) }),
		Stepped: ($, { by }) => $.evolve({ index: stepMatch($.model.index, by, findMatches(parts, $.model.query).length) }),
		Closed: ($) => $.evolve({ open: false }),
	},
	view: (h, model) => h.view.children(
		model.open
			? FindBar(h, { query: model.query, index: model.index, total: findMatches(parts, model.query).length, edited: (query) => ({ _tag: "Edited" as const, query }), stepped: (by) => ({ _tag: "Stepped" as const, by }), closed: () => ({ _tag: "Closed" as const }) })
			: h.text.children("closed"),
	),
})

describe("find in chat on native", () => {
	it("counts the matches, starts at the newest, steps back and closes", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Bar, {})
			yield* play.fire(Locator.testId("chat-find"), "input", { value: "sort" })
			yield* play.expect(Locator.text("3 of 3")).toExist()
			yield* play.fire(role("button", { name: "Previous match" }), "press", press)
			yield* play.expect(Locator.text("2 of 3")).toExist()
			yield* play.fire(Locator.testId("chat-find"), "input", { value: "nothing" })
			yield* play.expect(Locator.text("No results")).toExist()
			yield* play.fire(role("button", { name: "Close find" }), "press", press)
			yield* play.expect(Locator.text("closed")).toExist()
		})))
})
