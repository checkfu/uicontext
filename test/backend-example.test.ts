import { expect, layer } from "@effect/vitest"
import { Command, Component, Router } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Context, Effect, Layer, Schema } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpRouter } from "effect/http"
import { AsyncResult } from "effect/reactivity"
import { DashboardClient } from "../examples/backend/client.ts"
import { DashboardHttp } from "../examples/backend/live.ts"
import { GetAccount, PostNote } from "../examples/backend/queries.ts"
import { DashboardServer } from "../examples/backend/server.ts"
import { CustomerCardNoDeps } from "../src/templates/saas-dashboard/components/CustomerCard.ts"
import { GetCustomer } from "../src/templates/saas-dashboard/queries/GetCustomer.ts"
import { DashboardRoute } from "../src/templates/saas-dashboard/routes.ts"
import { Dashboard } from "../src/templates/saas-dashboard/services/Dashboard.ts"
import { AddNote } from "../src/templates/saas-dashboard/writes.ts"
import { sampleNow } from "../src/templates/shared/clock.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"

// examples/backend, which the "Your own backend" guide shows: the dashboard's service over HTTP.
// The server runs in this process as a web handler, with no port, and the client's fetch goes to it:
// requests and answers are encoded, routed and decoded as they are over a network.

/** The server's side of the wire: what it was asked and answered, and a switch that takes it down. */
class Wire extends Context.Service<Wire, { readonly log: Array<string>; down: boolean; readonly fetch: typeof globalThis.fetch }>()("test/Wire") {
	static readonly layer = Layer.effect(Wire, Effect.gen(function* () {
		const { handler } = yield* Effect.acquireRelease(
			Effect.sync(() => HttpRouter.toWebHandler(DashboardServer, { disableLogger: true })),
			({ dispose }) => Effect.promise(dispose),
		)
		const wire = Wire.of({
			log: [],
			down: false,
			fetch: async (input, init) => {
				if (wire.down) throw new TypeError("fetch failed")
				const request = new Request(input, init)
				const response = await handler(request)
				wire.log.push(`${request.method} ${new URL(request.url).pathname} ${response.status}`)
				return response
			},
		})
		return wire
	}))
}

// a browser's fetch fills in the page's origin; here the requests are given one
const Http = Layer.effect(HttpClient.HttpClient, Effect.map(HttpClient.HttpClient, HttpClient.mapRequest(HttpClientRequest.prependUrl("http://dashboard.test")))).pipe(
	Layer.provide(FetchHttpClient.layer),
	Layer.provide(Layer.effect(FetchHttpClient.Fetch, Effect.map(Wire, (wire) => wire.fetch))),
)

const Backend = Layer.mergeAll(DashboardHttp, DashboardClient.layer).pipe(
	Layer.provideMerge(Http),
	Layer.provideMerge(Wire.layer),
	Layer.provideMerge(Layer.succeed(SampleLatency, 0)),
)

layer(Backend, { excludeTestServices: true })("the dashboard's service over HTTP", (it) => {
	it.effect("reads the accounts, and one account in full", () => Effect.gen(function* () {
		const dashboard = yield* Dashboard
		const { log } = yield* Wire
		log.length = 0
		const customers = yield* dashboard.customers
		expect(customers.length).toBeGreaterThan(10)
		const detail = yield* dashboard.customer("bluefin-analytics")
		expect(detail.customer).toEqual(customers.find((c) => c.id === "bluefin-analytics"))
		expect(log).toEqual(["GET /api/customers 200", "GET /api/customers/bluefin-analytics 200"])
	}))

	it.effect("fails with the template's own errors", () => Effect.gen(function* () {
		const dashboard = yield* Dashboard
		const { log } = yield* Wire
		log.length = 0
		expect(yield* Effect.flip(dashboard.customer("nobody"))).toMatchObject({ _tag: "DashboardNotFound", what: "nobody" })
		expect(yield* Effect.flip(dashboard.addNote("bluefin-analytics", "  "))).toMatchObject({ _tag: "DashboardRefused", reason: "Write something first." })
		expect(log).toEqual(["GET /api/customers/nobody 404", "POST /api/customers/bluefin-analytics/notes 422"])
	}))

	it.effect("saves a note on the server, and keeps the rest of the service in memory", () => Effect.gen(function* () {
		const dashboard = yield* Dashboard
		const { log } = yield* Wire
		const note = yield* dashboard.addNote("harbor-logistics", "  Usage review booked.  ")
		expect(note.body).toBe("Usage review booked.")
		expect((yield* dashboard.customer("harbor-logistics")).notes[0]).toEqual(note)
		log.length = 0
		expect((yield* dashboard.notices).length).toBeGreaterThan(0)
		expect(log).toEqual([])
	}))

	it.effect("says the server can't be reached when it's down", () => Effect.gen(function* () {
		const dashboard = yield* Dashboard
		const wire = yield* Wire
		wire.down = true
		yield* Effect.gen(function* () {
			expect((yield* Effect.flip(dashboard.customers))._tag).toBe("Unreachable")
			expect((yield* Effect.flip(dashboard.addNote("harbor-logistics", "Hello"))).reason).toContain("didn’t answer")
		}).pipe(Effect.ensuring(Effect.sync(() => { wire.down = false })))
	}))
})

/** A page of the app's own, on the queries made from the API. */
const Own = Html.component({
	name: "Own",
	props: Schema.Struct({ id: Schema.String }),
	model: Schema.Struct({ said: Schema.String }),
	message: Schema.Union([Schema.TaggedStruct("Clicked", {}), Schema.TaggedStruct("Saved", { said: Schema.String })]),
	queries: { account: { query: GetAccount, args: ({ props }) => ({ params: { id: props.id } }) } },
}).make({
	init: () => ({ said: "" }),
	update: {
		Clicked: ($) => $.run(PostNote.make({ params: { id: $.props.id }, payload: { body: "From a page of my own" } }).pipe(Command.match({
			onSuccess: (note) => ({ _tag: "Saved" as const, said: `Saved: ${note.body}` }),
			onFailure: (error) => ({ _tag: "Saved" as const, said: error._tag }),
		}))),
		Saved: ($, { said }) => $.evolve({ said }),
	},
	view: (h, { said }) => h.div.children(
		h.button.attrs({ type: "button" }).on("click", { _tag: "Clicked" as const }).children("Add"),
		h.output.children(said),
		AsyncResult.matchWithError(h.queries.account, {
			onInitial: () => h.p.children("Loading"),
			onError: (error) => h.p.children(error._tag),
			onDefect: () => h.p.children("Defect"),
			onSuccess: ({ value }) => h.ul.children(value.notes.map((note) => h.li.key(note.id).children(note.body))),
		}),
	),
})

const Card = CustomerCardNoDeps.pipe(Component.provide(Layer.mergeAll(GetCustomer.layer, AddNote.layer).pipe(Layer.provide(Backend))))
const OwnPage = Own.pipe(Component.provide(Layer.mergeAll(GetAccount.layer, PostNote.layer).pipe(Layer.provide(Backend))))

layer(Router.memory({ routes: DashboardRoute, url: "/" }).pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })("pages on that service", (it) => {
	const field = HtmlLocator.role("textbox", { name: "Note about Bluefin Analytics" })

	it.effect("save a note and show it once the server has it", () => Effect.gen(function* () {
		const play = yield* HtmlPlay.make(Card, { id: "bluefin-analytics", now: sampleNow, wide: false })
		yield* play.type(field, "Call back on Monday")
		yield* play.click(HtmlLocator.role("button", { name: "Add note" }))
		yield* play.expect(field).toHaveValue("")
		yield* play.expect(Locator.text("Call back on Monday")).toExist()
	}))

	it.effect("show the server's refusal and keep what was typed", () => Effect.gen(function* () {
		const long = "a".repeat(2001)
		const play = yield* HtmlPlay.make(Card, { id: "bluefin-analytics", now: sampleNow, wide: false })
		yield* play.type(field, long)
		yield* play.click(HtmlLocator.role("button", { name: "Add note" }))
		yield* play.expect(HtmlLocator.role("alert")).toHaveText("Notes can be up to 2,000 characters.")
		yield* play.expect(field).toHaveValue(long)
	}))

	it.effect("say an account the server doesn't have isn't there", () => Effect.gen(function* () {
		const play = yield* HtmlPlay.make(Card, { id: "nobody", now: sampleNow, wide: false })
		yield* play.expect(Locator.text("Account not found")).toExist()
	}))

	it.effect("read and write through queries made from the API", () => Effect.gen(function* () {
		const play = yield* HtmlPlay.make(OwnPage, { id: "bluefin-analytics" })
		yield* play.click(HtmlLocator.role("button", { name: "Add" }))
		yield* play.expect(Locator.text("Saved: From a page of my own")).toExist()
		yield* play.expect(Locator.text("From a page of my own")).toExist()
		const missing = yield* HtmlPlay.make(OwnPage, { id: "nobody" })
		yield* missing.expect(Locator.text("DashboardNotFound")).toExist()
	}))
})
