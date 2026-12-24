import { Component, Query, Route } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Fiber, Layer, Option, Schema } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import { AsyncResult } from "effect/reactivity"
import { expect, it } from "vitest"
import { createApp } from "../../src/app/createApp.ts"
import { savedData } from "../../src/app/SavedData.ts"
import { until } from "./harness.ts"

// Saved data through the real browser entry and localStorage. Clearing and reloading are in test/saved-data.test.ts.

let answers = true
class GetNote extends Query.Service<GetNote>()("test/GetNote", { success: Schema.String, staleTime: "1 minute", persist: true }) {
	static readonly layer = this.toLayer(() => (answers ? Effect.succeed("Water the plants") : Effect.never))
}
const NotePage = Html.component({ name: "NotePage", model: Schema.Struct({}), message: Schema.Never, queries: { note: { query: GetNote, args: () => ({}) } } }).make({
	init: () => ({}),
	update: {},
	view: (h) => h.p.children(Option.getOrElse(AsyncResult.value(h.queries.note), () => "Loading")),
}).pipe(Component.provide(GetNote.layer))

it("opens with what the last visit loaded", async () => {
	const me = { claimed: true, member: { id: "ana", name: "Ana", email: "ana@example.com", role: "member" } }
	const http = Layer.succeed(HttpClient.HttpClient, HttpClient.make((request) => Effect.succeed(HttpClientResponse.fromWeb(request, Response.json(me)))))
	const app = createApp({
		routes: Route.union({ Page: Route.make("/*") }),
		auth: true,
		page: (h) => NotePage(h, { key: "page" }),
		layer: Layer.merge(http, savedData({ prefix: "browser-test", maxAge: "1 day" })),
	})
	const visit = async (what: string) => {
		const root = document.createElement("div")
		document.body.append(root)
		const fiber = app.run(root)
		try {
			await until(() => root.textContent?.includes("Water the plants") === true, what)
		} finally {
			await Effect.runPromise(Fiber.interrupt(fiber))
			root.remove()
		}
	}
	try {
		await visit("the first visit loads the note")
		expect(Object.keys(localStorage).filter((key) => key.startsWith("saved/browser-test/ana/"))).toHaveLength(1)
		answers = false
		await visit("the next one shows it with no answer from the server")
	} finally {
		for (const key of Object.keys(localStorage)) if (key.startsWith("saved/browser-test/")) localStorage.removeItem(key)
	}
})
