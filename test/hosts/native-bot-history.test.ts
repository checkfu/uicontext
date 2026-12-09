import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { BotConsoleNative } from "../../src/templates/bot-console/native/App.ts"
import { BotsRoute } from "../../src/templates/bot-console/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"

// A bot's 5,000-message history on a phone (the size case): the newest page is drawn, and older
// pages are drawn above as the reader scrolls near the top.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: BotsRoute }), Layer.succeed(SampleLatency, 0))
const list = Locator.make("conversation", (root) => Locator.elements(root).filter((n) => n.tag === "scroll" && n.props?.accessibilityLabel === "Conversation"))
/** The numbers of the people's messages drawn, in order. */
const drawn = (root: Locator.Node) => [...Locator.textOf(root).matchAll(/Message (\d+):/gu)].map((m) => Number(m[1]))

afterEach(() => vi.unstubAllGlobals())

describe("bot conversation on native, 5,000 messages", () => {
	it("draws the newest page, and a page more above as the reader nears the top", () =>
		Effect.gen(function* () {
			vi.stubGlobal("location", { search: "?fixture=huge" })
			yield* (yield* Router.Router).navigate("/bots/juno")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			yield* play.expect(list).toExist()
			const at = (y: number, content: number) => play.fire(list, "scroll", { x: 0, y, width: 390, height: 600, contentWidth: 390, contentHeight: content })
			yield* play.fire(list, "layout", { layout: { x: 0, y: 0, width: 390, height: 600 } })
			yield* play.fire(list, "contentSizeChange", { width: 390, height: 15_000 })
			// the list opens at the newest: passing the top on its way there loads nothing
			yield* at(14_400, 15_000)
			expect(Math.min(...drawn(play.root.container))).toBeGreaterThan(4850)
			yield* play.fire(list, "scrollBeginDrag", {})
			yield* at(0, 15_000)
			// one page more, and only one: the oldest of 5,000 is far away
			const first = Math.min(...drawn(play.root.container))
			expect(first).toBeGreaterThan(4700)
			expect(first).toBeLessThan(4850)
			yield* at(14_400, 29_400)
			yield* at(0, 29_400)
			expect(Math.min(...drawn(play.root.container))).toBeLessThan(4700)
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))
})

describe("bot group on native, 4,700 messages", () => {
	it("draws the newest page, and a page more above as the reader nears the top", () =>
		Effect.gen(function* () {
			vi.stubGlobal("location", { search: "?fixture=huge" })
			yield* (yield* Router.Router).navigate("/groups/holiday-blend")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			const list = Locator.make("group conversation", (root) => Locator.elements(root).filter((n) => n.tag === "scroll" && n.props?.accessibilityLabel === "Holiday blend launch"))
			yield* play.expect(list).toExist()
			// every key went to the list: 4,700 guessed heights, and dragging to the top landed on the first message
			expect(Math.min(...drawn(play.root.container))).toBeGreaterThan(4850)
			const at = (y: number, content: number) => play.fire(list, "scroll", { x: 0, y, width: 390, height: 600, contentWidth: 390, contentHeight: content })
			yield* play.fire(list, "layout", { layout: { x: 0, y: 0, width: 390, height: 600 } })
			yield* play.fire(list, "contentSizeChange", { width: 390, height: 15_000 })
			yield* at(14_400, 15_000)
			yield* play.fire(list, "scrollBeginDrag", {})
			yield* at(0, 15_000)
			const first = Math.min(...drawn(play.root.container))
			expect(first).toBeGreaterThan(4500)
			expect(first).toBeLessThan(4850)
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))
})
