import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { pressThumb, Thumb } from "../../src/domain/Thumb.ts"
import { Thumbs, type ThumbsOptions } from "../../src/native/Thumbs.ts"
import { themeSource } from "../../src/native/Theme.ts"
import type { ThumbsOptions as WebThumbsOptions } from "../../src/Thumbs.ts"
import { type Accepts, parity, role, run } from "./native.ts"

// Thumbs: helpful or not on something the AI made; pressing the one given takes it back.

parity<Accepts<ThumbsOptions<never>, WebThumbsOptions<never>>>(true)

const Message = UiSchema.TaggedEnum({ Rated: { rating: Schema.NullOr(Thumb) } })

const Rated = Native.component({
	name: "Rated",
	model: Schema.Struct({ rating: Schema.NullOr(Thumb) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ rating: null }),
	update: { Rated: ($, { rating }) => $.evolve({ rating }) },
	view: (h, model) => h.view.children(h.text.children(`Rated ${model.rating ?? "none"}`), Thumbs(h, { rating: model.rating, label: "Rate this proposal", onRate: (rating) => Message.Rated({ rating }) })),
})

describe("thumbs", () => {
	it("gives a thumb, changes it, and takes it back", () => {
		expect(pressThumb(null, "up")).toBe("up")
		expect(pressThumb("up", "down")).toBe("down")
		expect(pressThumb("down", "down")).toBeNull()
	})

	it("on a phone: each thumb is a button named by what it says", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Rated, {})
			yield* play.fire(role("button", { name: "Helpful" }), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("Rated up")).toExist()
			yield* play.fire(role("button", { name: "Not helpful" }), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("Rated down")).toExist()
			yield* play.fire(role("button", { name: "Not helpful" }), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("Rated none")).toExist()
		})))
})
