import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, it } from "vitest"
import { AgentStudioNative } from "../../src/templates/agent-studio/native/App.ts"
import { StudioRoute } from "../../src/templates/agent-studio/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { role } from "./native.ts"

// A workspace's chats on a phone: open a side chat, name it, and go back to the first.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: StudioRoute }), Layer.succeed(SampleLatency, 0))
const press = { x: 0, y: 0 }

describe("a workspace's chats on native", () => {
	it("opens a side chat, renames it, and switches back to the first", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/w/invoices-paging")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			// the pane row has a Chat too, once Pages makes it a row of tabs: the chats menu draws first
			yield* play.fire(Locator.make("the chats menu", (root) => role("button", { name: "Chat" }).all(root).slice(0, 1)), "press", press)
			yield* play.fire(role("menuitem", { name: /^New chat/u }), "press", press)
			yield* play.expect(role("button", { name: "Chat 2" })).toExist()
			yield* play.fire(role("button", { name: "Chat 2" }), "press", press)
			yield* play.fire(role("menuitem", { name: "Rename chat" }), "press", press)
			yield* play.fire(Locator.testId("chat-name"), "input", { value: "  Why   paging  " })
			yield* play.fire(Locator.testId("chat-name-save"), "press", press)
			yield* play.expect(Locator.testId("chat-name")).toBeAbsent()
			yield* play.expect(role("button", { name: "Why paging" })).toExist()
			yield* play.fire(role("button", { name: "Why paging" }), "press", press)
			// the panes' control has a Chat too: the menu draws its own first
			yield* play.fire(Locator.make("the first chat in the menu", (root) => role("radio", { name: "Chat" }).all(root).slice(0, 1)), "press", press)
			yield* play.expect(role("button", { name: "Why paging" })).toBeAbsent()
			yield* play.expect(role("button", { name: "Chat" })).toExist()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))

	it("branches a new chat from a turn, and quotes an answer into the next message", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/w/invoices-paging")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			const first = (name: string) => Locator.make(`the first ${name}`, (root) => role("button", { name }).all(root).slice(0, 1))
			yield* play.fire(first("Quote in a reply"), "press", press)
			yield* play.expect(Locator.make("a quote in the composer", (root) => Locator.elements(root).filter((n) => n.props?.["accessibilityLabel"] === "Remove quote 1"))).toExist()
			yield* play.fire(first("Branch from here"), "press", press)
			yield* play.expect(role("button", { name: "Chat branch" })).toExist()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))

	it("finds words in the chat: counts them, goes to the newest and steps back", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/w/invoices-paging")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.fire(role("button", { name: "Workspace actions" }), "press", press)
			yield* play.fire(role("menuitem", { name: "Find in chat" }), "press", press)
			yield* play.fire(Locator.testId("chat-find"), "input", { value: "pages" })
			yield* play.expect(Locator.text("2 of 2")).toExist()
			yield* play.expect(Locator.testId("find-shown")).toExist()
			yield* play.fire(role("button", { name: "Previous match" }), "press", press)
			yield* play.expect(Locator.text("1 of 2")).toExist()
			yield* play.fire(role("button", { name: "Close find" }), "press", press)
			yield* play.expect(Locator.testId("chat-find")).toBeAbsent()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))

	it("quotes what was said into the next message from a long press, and takes the quote off", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/w/webhook-retries")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.fire(Locator.testId("said-t2:prompt"), "longPress", press)
			yield* play.fire(role("menuitem", { name: /^Quote/u }), "press", press)
			yield* play.expect(role("button", { name: "Remove quote 1" })).toExist()
			yield* play.fire(role("button", { name: "Remove quote 1" }), "press", press)
			yield* play.expect(role("button", { name: "Remove quote 1" })).toBeAbsent()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))

	it("catches the person up on a chat in a sheet", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/w/webhook-retries")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.fire(role("button", { name: "Workspace actions" }), "press", press)
			yield* play.fire(role("menuitem", { name: /^Catch me up/u }), "press", press)
			yield* play.expect(Locator.testId("catch-up-summary")).toExist()
			yield* play.expect(Locator.text("Covers 2 turns. Written by an agent; it can be wrong.")).toExist()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))
})
