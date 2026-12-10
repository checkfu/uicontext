import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { PublicLinkEvents } from "../../src/PublicLink.core.ts"
import { PublicLink } from "../../src/native/PublicLink.ts"
import { role, run } from "./native.ts"

// A public link on a phone: the browser's core (../../src/PublicLink.core.ts), by touch.

const press = { x: 0, y: 0 }

describe("public link on native", () => {
	it("makes a link, then turns it off after asking", () =>
		run(
			Effect.gen(function* () {
				const off = yield* Play.make(PublicLink, { id: "weekly", url: null, can: ["share"] })
				yield* off.expect(Locator.text("Only you can see this.")).toExist()
				yield* off.fire(role("button", { name: "Make a link" }), "press", press)
				expect(off.root.emitted).toEqual([PublicLinkEvents.RequestedLink({ id: "weekly" })])

				const on = yield* Play.make(PublicLink, { id: "weekly", url: "https://example.com/p/7f3k", can: ["share"] })
				yield* on.expect(Locator.text("https://example.com/p/7f3k")).toExist()
				// all of it, however large the text: Android cut a capped, selectable line with no ellipsis
				expect(on.root.get(Locator.testId("link-weekly")).props?.["numberOfLines"]).toBeUndefined()
				yield* on.fire(role("button", { name: "Turn off link" }), "press", press)
				yield* on.expect(Locator.text("Turn off this link? Anyone who has it can't open it again. A new link is a new address.")).toExist()
				yield* on.fire(role("button", { name: "Keep it" }), "press", press)
				expect(on.root.emitted).toEqual([])
				yield* on.fire(role("button", { name: "Turn off link" }), "press", press)
				yield* on.fire(role("button", { name: "Turn off link" }), "press", press)
				expect(on.root.emitted).toEqual([PublicLinkEvents.RequestedStop({ id: "weekly" })])
			}),
		))

	it("shows the link without the buttons to a reader", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(PublicLink, { id: "weekly", url: "https://example.com/p/7f3k", can: [] })
				yield* play.expect(role("button", { name: "Turn off link" })).toBeAbsent()
				yield* play.expect(role("button", { name: "Copy link" })).toExist()
			}),
		))
})
