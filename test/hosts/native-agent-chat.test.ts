import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { AgentStudioNative } from "../../src/templates/agent-studio/native/App.ts"
import { StudioRoute } from "../../src/templates/agent-studio/routes.ts"
import { WorkspacesFixture } from "../../src/templates/agent-studio/services/Workspaces.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"

// A workspace's chat on a phone in the size case (40 turns, 2,000 tool calls): the chat is a
// virtual list, so it builds the rows near the view; a group opened stays open when its row
// scrolls away and back; scrolled back, Jump to latest returns to the end.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: StudioRoute }), Layer.succeed(SampleLatency, 0), Layer.succeed(WorkspacesFixture, "huge"))
const chat = Locator.make("chat", (root) => Locator.elements(root).filter((n) => n.tag === "scroll" && n.props?.accessibilityLabel === "Chat with the agent"))
/** A view's expanded state, as it last told screen readers. */
const expandedOf = (n: Locator.Node) => (n.props?.["accessibilityState"] as { readonly expanded?: boolean } | undefined)?.expanded
const groups = Locator.make("tool groups", (root) => Locator.elements(root).filter((n) => n.props?.role === "button" && expandedOf(n) !== undefined))
const press = { x: 0, y: 0 }

describe("agent chat on native, 2,000 tool calls", () => {
	it("builds the rows near the view, keeps a group open across scrolling, and jumps back to the latest", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/w/w-huge")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(chat).toExist()
			const at = (y: number) => play.fire(chat, "scroll", { x: 0, y, width: 390, height: 600, contentWidth: 390, contentHeight: 60_000 })
			yield* play.fire(chat, "layout", { layout: { x: 0, y: 0, width: 390, height: 600 } })
			yield* play.fire(chat, "contentSizeChange", { width: 390, height: 60_000 })
			yield* at(59_400)
			const list = play.root.get(chat)
			// drawn whole, the chat held 40 turns of rows: thousands of nodes
			expect(Locator.elements(list).length).toBeLessThan(600)
			const group = groups.all(list).at(-1)!
			const label = String(group.props?.accessibilityLabel)
			expect(expandedOf(group)).toBe(false)
			const header = Locator.make(label, (root) => groups.all(root).filter((n) => n.props?.accessibilityLabel === label))
			yield* play.fire(header, "press", press)
			expect(expandedOf(play.root.get(header))).toBe(true)
			// away: its row unmounts
			yield* play.fire(chat, "scrollBeginDrag", {})
			yield* at(0)
			yield* play.expect(header).toBeAbsent()
			yield* play.expect(Locator.testId("jump-to-latest")).toExist()
			yield* play.fire(Locator.testId("jump-to-latest"), "press", press)
			yield* at(59_400)
			yield* play.expect(header).toExist()
			expect(expandedOf(play.root.get(header))).toBe(true)
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))
})
