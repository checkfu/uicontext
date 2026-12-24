import { Command, Component, Route, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Context, Effect, Fiber, Layer, Logger, Schema } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import { expect, it } from "vitest"
import { createApp } from "../../src/app/createApp.ts"
import { until } from "./harness.ts"

// createApp's `layer` through the real browser entry: its services reach a page's Commands, it can use
// the app's HttpClient, and one of its own replaces fetch.

class Api extends Context.Service<Api, { readonly name: Effect.Effect<string> }>()("test/Api") {}

const Message = UiSchema.TaggedEnum({ Loaded: { name: Schema.String } })
class Load extends Command.Service<Load>()("test/Load", { args: {}, success: Message }) {
	static readonly layer = this.toLayer(
		Effect.map(Api, (api) => () => api.name.pipe(Effect.tap((name) => Effect.log(`loaded ${name}`)), Effect.map((name) => Message.Loaded({ name })))),
	)
}

const NamePage = Html.component({ name: "NamePage", model: Schema.Struct({ name: Schema.String }), message: Message }).make({
	init: ($) => $.set({ name: "" }).run(Load.make()),
	update: { Loaded: ($, { name }) => $.evolve({ name }) },
	view: (h, { name }) => h.p.children(`Name: ${name}`),
}).pipe(Component.provide(Load.layer))

it("gives pages the app's services, logger and HttpClient", async () => {
	const logged: Array<string> = []
	const http = Layer.succeed(HttpClient.HttpClient, HttpClient.make((request) => Effect.succeed(HttpClientResponse.fromWeb(request, new Response("Ana")))))
	const api = Layer.effect(Api, Effect.map(HttpClient.HttpClient, (client) => ({
		name: client.get("/name").pipe(Effect.flatMap((response) => response.text), Effect.orDie),
	})))
	const app = createApp({
		routes: Route.union({ Page: Route.make("/*") }),
		page: (h) => NamePage(h, { key: "page" }),
		layer: Layer.mergeAll(api.pipe(Layer.provideMerge(http)), Logger.layer([Logger.make(({ message }) => void logged.push(String(message)))])),
	})
	const root = document.createElement("div")
	document.body.append(root)
	const fiber = app.run(root)
	try {
		await until(() => root.textContent?.includes("Name: Ana") === true, "the page shows what Api loaded")
		expect(logged).toContain("loaded Ana")
	} finally {
		await Effect.runPromise(Fiber.interrupt(fiber))
		root.remove()
	}
})
