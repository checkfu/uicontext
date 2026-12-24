import { Command, Component, Query, Route, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Context, Effect, Layer, Option, Redacted, Schema, type Scope } from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"
import { describe, expect, expectTypeOf, it, vi } from "vitest"
import { createAppTheme } from "../src/AppTheme.ts"
import { arrivalFromRoute, createApp } from "../src/app/createApp.ts"
import { IdSchema, Ids, IdsLive, idFrom, isId } from "../src/app/Ids.ts"
import { sameOrigin } from "../src/app/Connection.ts"
import { authPathsLayer, Me } from "../src/Session.ts"
import { showToast, ToastProvider } from "../src/Toast.ts"
import { run } from "./kit-harness.ts"

// The app bootstrap: the auth gate in front of the app, the session routes it reads, and the root's
// own pieces (arrival from the route, theme). The server is a fake HttpClient that records each call.

const AppRoute = Route.union({
	Home: Route.make("/"),
	Claim: Route.make("/claim", { search: { code: Schema.optional(Schema.String) } }),
	Join: Route.make("/join/:id", { params: { id: Schema.String }, search: { code: Schema.optional(Schema.String) } }),
	NotFound: Route.make("/*"),
})

const server = (answers: Record<string, { status: number; body: unknown }>) => {
	const asked: Array<string> = []
	const client = HttpClient.make((request, url) =>
		Effect.sync(() => {
			const route = `${request.method} ${url.pathname}`
			asked.push(route)
			const answer = answers[route] ?? { status: 404, body: { error: "Not found." } }
			return HttpClientResponse.fromWeb(
				request,
				new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": "application/json" } }),
			)
		}),
	)
	const based = client.pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("http://app.test")))
	return { asked, layer: Layer.succeed(HttpClient.HttpClient, based) }
}

const signedIn = { claimed: true, member: { id: "u1", name: "Ana", email: "ana@example.com", role: "owner" } }
const signedOut = { claimed: true, member: null }

const mount = (App: unknown, url: string, layer: Layer.Layer<HttpClient.HttpClient>) =>
	Effect.gen(function* () {
		const route = AppRoute.parse(url)
		if (route._tag === "None") throw new Error(`no route for ${url}`)
		return yield* (
			TestHost.mount as (
				c: unknown,
				p: unknown,
			) => Effect.Effect<TestHost.TestRoot<any, any, any, any>, never, TestHost.TestHost | Scope.Scope>
		)(App, { route: route.value })
	}).pipe(Effect.provide(Layer.mergeAll(layer, Router.memory({ routes: AppRoute, url }))))

const settle = Effect.gen(function* () {
	for (let i = 0; i < 10; i++) {
		yield* Effect.sleep("2 millis")
		yield* TestHost.settle
	}
})

const page = createApp({
	routes: AppRoute,
	auth: true,
	page: (h, { route, me }) => h.p.attrs({ "data-page": route._tag }).children(`Hello, ${me.name}`),
	shell: (h, { page }) => h.section.attrs({ "aria-label": "Workspace" }).children(page),
})

describe("createApp", () => {
	it("shows sign-in while nobody is signed in", () =>
		run(
			Effect.gen(function* () {
				const fake = server({ "GET /api/auth/me": { status: 200, body: signedOut } })
				const root = yield* mount(page.App, "/", fake.layer)
				yield* settle
				expect(root.get(Locator.tag("form")).attrs?.["aria-label"]).toBe("Log in")
				expect(root.text()).not.toContain("Hello")
				expect(fake.asked).toEqual(["GET /api/auth/me"])
			}),
		))

	it("shows the page inside the shell once someone is signed in", () =>
		run(
			Effect.gen(function* () {
				const fake = server({ "GET /api/auth/me": { status: 200, body: signedIn } })
				const root = yield* mount(page.App, "/", fake.layer)
				yield* settle
				expect(root.text()).toContain("Hello, Ana")
				expect(root.get(Locator.attr("aria-label", "Workspace"))).toBeDefined()
				expect(root.all(Locator.tag("form"))).toHaveLength(0)
			}),
		))

	it("reloads the page for a second person, who never sees the first one's data, but not when the same one is back", () =>
		run(
			Effect.gen(function* () {
				const reload = vi.fn()
				vi.stubGlobal("location", { reload })
				yield* Effect.addFinalizer(() => Effect.sync(() => vi.unstubAllGlobals()))
				const answers = { "GET /api/auth/me": { status: 200, body: signedIn as unknown } }
				const ask = Me.invalidate().pipe(Effect.andThen(Me.get({})), Effect.timeoutOption("50 millis"))
				yield* Effect.gen(function* () {
					yield* ask
					answers["GET /api/auth/me"].body = signedOut
					yield* ask
					answers["GET /api/auth/me"].body = signedIn
					expect(Option.isSome(yield* ask)).toBe(true)
					expect(reload).not.toHaveBeenCalled()
					answers["GET /api/auth/me"].body = signedOut
					yield* ask
					answers["GET /api/auth/me"].body = { claimed: true, member: { ...signedIn.member, id: "u2", name: "Bob" } }
					expect(Option.isNone(yield* ask)).toBe(true)
					expect(reload).toHaveBeenCalledOnce()
				}).pipe(Effect.provide(Me.layer.pipe(Layer.provideMerge(authPathsLayer({})), Layer.provide(server(answers).layer), Layer.provideMerge(Query.layer()))))
			}),
		))

	it("says so while the browser is offline", () =>
		run(
			Effect.gen(function* () {
				const app = createApp({ routes: AppRoute, page: (h) => h.p.children("Home") })
				const root = yield* mount(app.App, "/", server({}).layer)
				yield* settle
				expect(root.text()).not.toContain("offline")
				yield* TestHost.setOnline(false)
				yield* settle
				expect(root.text()).toContain("You're offline")
				yield* TestHost.setOnline(true)
				yield* settle
				expect(root.text()).not.toContain("offline")
			}),
		))

	it("reads the session from the routes the app names", () =>
		run(
			Effect.gen(function* () {
				const app = createApp({
					routes: AppRoute,
					auth: { paths: "/auth" },
					page: (h, { me }) => h.p.children(`Hello, ${me.name}`),
				})
				const fake = server({ "GET /auth/me": { status: 200, body: signedIn } })
				const root = yield* mount(app.App, "/", fake.layer)
				yield* settle
				expect(fake.asked).toEqual(["GET /auth/me"])
				expect(root.text()).toContain("Hello, Ana")
			}),
		))

	it("signs in at the app's routes and then shows the app", () =>
		run(
			Effect.gen(function* () {
				const app = createApp({
					routes: AppRoute,
					auth: { paths: { signIn: "/login" } },
					page: (h, { me }) => h.p.children(`Hello, ${me.name}`),
				})
				let session: unknown = signedOut
				const asked: Array<string> = []
				const client = HttpClient.make((request, url) =>
					Effect.sync(() => {
						const route = `${request.method} ${url.pathname}`
						asked.push(route)
						if (route === "POST /login") session = signedIn
						const body = route === "GET /api/auth/me" ? session : {}
						return HttpClientResponse.fromWeb(
							request,
							new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }),
						)
					}),
				).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("http://app.test")))
				const root = yield* mount(app.App, "/", Layer.succeed(HttpClient.HttpClient, client))
				yield* settle
				const [email, password] = root.all(Locator.tag("input")) as Array<any>
				Locator.fire(email, "input", { value: "ana@example.com" })
				Locator.fire(password, "input", { value: "correct horse" })
				yield* TestHost.settle
				Locator.fire(root.get(Locator.tag("form")), "submit", {})
				yield* settle
				expect(asked).toEqual(["GET /api/auth/me", "POST /login", "GET /api/auth/me"])
				expect(root.text()).toContain("Hello, Ana")
			}),
		))

	it("asks nothing of the server when sign-in is off", () =>
		run(
			Effect.gen(function* () {
				const app = createApp({
					routes: AppRoute,
					page: (h, { route }) => h.p.children(`Open at ${route._tag}`),
				})
				const fake = server({})
				const root = yield* mount(app.App, "/", fake.layer)
				yield* settle
				expect(root.text()).toContain("Open at Home")
				expect(fake.asked).toEqual([])
			}),
		))

	it("has a Toaster, so any page can post a toast", () =>
		run(
			Effect.gen(function* () {
				const Saved = UiSchema.TaggedEnum({ ClickedSave: {} })
				const SaveButton = Html.component({ name: "SaveButton", model: Schema.Struct({}), message: Saved }).make({
					init: () => ({}),
					update: { ClickedSave: ($) => $.send(ToastProvider, showToast({ id: "saved", title: "Changes saved" })) },
					view: (h) => h.button.on("click", Saved.ClickedSave()).children("Save"),
				})
				const app = createApp({ routes: AppRoute, page: (h) => SaveButton(h, { key: "save" }) })
				const root = yield* mount(app.App, "/", server({}).layer)
				yield* settle
				Locator.fire(root.get(Locator.tag("button")), "click", {})
				yield* settle
				expect(root.text()).toContain("Changes saved")
				const own = createApp({ routes: AppRoute, toaster: false, page: (h) => h.p.children("Own") })
				const bare = yield* mount(own.App, "/", server({}).layer)
				yield* settle
				expect(bare.all(Locator.attr("aria-label", "Notifications"))).toHaveLength(0)
			}),
		))

	it("runs once its layer supplies what the pages need, and says at compile time when it doesn't", () => {
		class Api extends Context.Service<Api, { readonly name: string }>()("test/Api") {}
		const Named = UiSchema.TaggedEnum({ Named: { name: Schema.String } })
		class Load extends Command.Service<Load>()("test/Load", { args: {}, success: Named }) {
			static readonly layer = this.toLayer(Effect.map(Api, ({ name }) => () => Effect.succeed(Named.Named({ name }))))
		}
		const ApiPage = Html.component({ name: "ApiPage", model: Schema.Struct({ name: Schema.String }), message: Named }).make({
			init: ($) => $.set({ name: "" }).run(Load.make()),
			update: { Named: ($, { name }) => $.evolve({ name }) },
			view: (h, { name }) => h.p.children(name),
		}).pipe(Component.provide(Load.layer))
		const bare = createApp({ routes: AppRoute, page: (h) => ApiPage(h, { key: "api" }) })
		expectTypeOf<Layer.Services<ReturnType<typeof bare.layer>>>().toEqualTypeOf<Api>()
		// @ts-expect-error nothing provides Api
		void (() => bare.run())
		// a layer can use the browser's fetch
		const fromServer = Layer.effect(Api, Effect.map(HttpClient.HttpClient, () => ({ name: "server" })))
		const app = createApp({ routes: AppRoute, page: (h) => ApiPage(h, { key: "api" }), layer: fromServer })
		expectTypeOf<Layer.Services<ReturnType<typeof app.layer>>>().toEqualTypeOf<never>()
		void (() => app.run())
	})

	it("opens a claim or an invitation from the conventional routes", () => {
		expect(arrivalFromRoute(AppRoute.Home())).toEqual({ _tag: "SignIn" })
		expect(arrivalFromRoute(AppRoute.Claim({ search: { code: "c1" } }))).toEqual({ _tag: "Claim", code: Redacted.make("c1") })
		expect(arrivalFromRoute(AppRoute.Join({ params: { id: "i1" }, search: { code: "k1" } }))).toEqual({
			_tag: "Join",
			id: "i1",
			code: Redacted.make("k1"),
		})
		expect(arrivalFromRoute(AppRoute.Join({ params: { id: "i1" }, search: {} }))).toEqual({ _tag: "SignIn" })
	})

	it("puts the app's theme on its root", () =>
		run(
			Effect.gen(function* () {
				const theme = createAppTheme({ accent: "#1868b7", scheme: "light" })
				const app = createApp({ routes: AppRoute, theme, page: (h) => h.p.children("Themed") })
				const root = yield* mount(app.App, "/", server({}).layer)
				yield* settle
				// the root is the first div; the connection notice waits empty inside it
				expect(String(root.all(Locator.tag("div"))[0]?.attrs?.["style"])).toContain("color-scheme: light")
			}),
		))
})

describe("ids", () => {
	it("mints prefixed, sortable ids that never repeat", async () => {
		const [a, b] = await Effect.runPromise(
			Effect.gen(function* () {
				const newId = yield* Ids
				return [yield* newId("iss"), yield* newId("iss")] as const
			}).pipe(Effect.provide(IdsLive)),
		)
		expect(a).toMatch(/^iss_[0-9a-z]{26}$/u)
		expect(a < b).toBe(true)
		expect(isId("iss", a)).toBe(true)
		expect(isId("c", a)).toBe(false)
		expect(idFrom("c", "01J9ABC")).toBe("c_01j9abc")
		expect(Schema.is(IdSchema("iss"))(a)).toBe(true)
		expect(Schema.is(IdSchema("iss"))("c_1")).toBe(false)
	})
})

describe("connection", () => {
	it("addresses the API on the page's origin", () => {
		expect(sameOrigin("/api", "http", "https://app.example")).toBe("https://app.example/api")
		expect(sameOrigin("/api", "ws", "https://app.example")).toBe("wss://app.example/api")
		expect(sameOrigin("/api", "ws", "http://localhost:5173")).toBe("ws://localhost:5173/api")
	})
})
