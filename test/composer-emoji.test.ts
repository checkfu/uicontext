import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { Composer } from "../src/Composer.ts"
import { closedEmoji } from "../src/Emoji.core.ts"
import { only } from "../src/Emit.ts"

// ":tada:" typed whole, its closing colon included, was sent as those words: only a pick from the
// list made it 🎉.

const stage = (emoji: boolean) => Html.component({ name: "Stage", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => Composer(h, { props: { label: "Message", emoji }, onEmit: only({}) }),
})
const typed = (emoji: boolean, text: string, value: string) =>
	Effect.gen(function* () {
		// the box is a combobox only where it offers a list
		const box = HtmlLocator.role(emoji ? "combobox" : "textbox", { name: "Message" })
		const page = yield* HtmlPlay.make(stage(emoji), {})
		yield* page.type(box, text)
		yield* page.expect(box).toHaveValue(value)
	}).pipe(Effect.scoped, Effect.provide(TestHost.layer()), Effect.runPromise)

describe("an emoji's name closed by its colon", () => {
	it("becomes the emoji as it's typed, where the composer offers emoji", async () => {
		await typed(true, "shipped :tada:", "shipped 🎉")
		await typed(true, "shipped :not_a_name:", "shipped :not_a_name:")
		await typed(false, "shipped :tada:", "shipped :tada:")
	})

	it("is only a known name on its own, just before the caret", () => {
		expect(closedEmoji("go :tada: now", 9)).toEqual({ text: "go 🎉 now", caret: 5 })
		expect(closedEmoji("`:tada:", null)).toBeNull()
		expect(closedEmoji("10:30:", null)).toBeNull()
		expect(closedEmoji(":tada: and", null)).toBeNull()
	})
})
