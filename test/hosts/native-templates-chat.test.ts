import type { Router } from "effect/ui"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { TestDevice } from "@effect/ui-native/testing"
import * as RouterStack from "effect/ui/RouterStack"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { readFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { describe, expect, it } from "vitest"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { TeamChatNative } from "../../src/templates/team-chat/native/App.ts"
import { TeamChatRoute } from "../../src/templates/team-chat/routes.ts"
import { role } from "./native.ts"

// The chat templates on a phone, end to end on TestHost: the real screens, queries, Commands and
// sample service, under the phone's router on a fake device. Each journey is what a person does first.

const tap = { x: 0, y: 0 }
const field = Locator.testId("composer-field")

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | TestHost.TestHost | Router.Services | TestDevice.TestDevice>) =>
	effect.pipe(
		Effect.scoped,
		Effect.provide(Layer.mergeAll(NativeRouter.layer({ routes: TeamChatRoute }), Layer.succeed(SampleLatency, 0)).pipe(Layer.provideMerge(Layer.merge(TestHost.layer(), TestDevice.layer("ios"))))),
		Effect.runPromise,
	)

describe("team chat on a phone", () => {
	it("opens a channel from Home, sends a message, and opens a thread", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.expect(role("heading", { name: "Northwind Labs" })).toExist()
				yield* play.expect(role("tab", { name: "DMs, 3 items" })).toExist()
				yield* play.fire(role("link", { name: "channel design-crit, unread, 1 mention" }), "press", tap)
				yield* play.expect(role("heading", { name: "#design-crit" })).toExist()

				const channel = Locator.testId("conversation-design-crit")
				yield* play.fire(field.pipe(Locator.inside(channel)), "input", { value: "Shipping the new pricing page today" })
				yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(channel)), "press", tap)
				yield* play.expect(Locator.text("Shipping the new pricing page today")).toExist()
				expect(play.root.get(field.pipe(Locator.inside(channel))).props?.value ?? "").toBe("")

				// the list lays out on a screen tall enough for the whole channel
				yield* play.fire(Locator.tag("scroll").pipe(Locator.inside(channel)), "layout", { layout: { x: 0, y: 0, width: 390, height: 2000 } })
				yield* play.fire(role("button", { name: /^3 replies to / }), "press", tap)
				yield* play.expect(role("heading", { name: "Thread" })).toExist()
				yield* play.expect(Locator.text("3 replies")).toExist()
				const thread = Locator.testId("thread-design-crit-2")
				yield* play.fire(field.pipe(Locator.inside(thread)), "input", { value: "Agreed" })
				yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(thread)), "press", tap)
				yield* play.expect(Locator.text("4 replies")).toExist()

				yield* play.fire(role("button", { name: "Back to #design-crit" }), "press", tap)
				yield* play.expect(role("heading", { name: "#design-crit" })).toExist()
				expect(play.root.model()?.stack.length).toBe(2)
			}),
		))

	it("switches tabs: DMs lists only people, Activity and You load", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("tab", { name: "DMs, 3 items" }), "press", tap)
				yield* play.expect(role("heading", { name: "DMs" })).toExist()
				yield* play.expect(role("link", { name: /^channel / })).toHaveCount(0)
				yield* play.fire(role("tab", { name: /^Activity/ }), "press", tap)
				yield* play.expect(role("heading", { name: "Activity" })).toExist()
				yield* play.fire(role("tab", { name: "You" }), "press", tap)
				yield* play.expect(role("heading", { name: "Maya Chen" })).toExist()
				expect(play.root.model()?.stack.length).toBe(1)
			}),
		))
})

// What a phone install brings: nothing from the browser host, through any import.
const HOSTS = [/^effect\/ui\/html/u, /^effect\/ui\/kit/u, /^@stylexjs\//u, /^react-native$/u]
const reach = (entry: string) => {
	const seen = new Set<string>()
	const problems: Array<string> = []
	const visit = (file: string) => {
		if (seen.has(file)) return
		seen.add(file)
		if (file.endsWith(".stylex.ts")) problems.push(relative(root, file))
		const source = readFileSync(file, "utf8").replace(/^import type .*$/gmu, "")
		for (const [, specifier] of source.matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/gu)) {
			if (specifier!.startsWith(".")) visit(join(dirname(file), specifier!))
			else if (HOSTS.some((host) => host.test(specifier!))) problems.push(`${relative(root, file)} imports ${specifier}`)
		}
	}
	visit(join(root, entry))
	return problems
}
const root = join(import.meta.dirname, "../..")

describe("chat templates' phone entries", () => {
	it.each(["src/templates/team-chat/native/main.ts"])("%s reaches no browser host", (entry) => {
		expect(reach(entry)).toEqual([])
	})
})
