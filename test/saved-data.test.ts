import { Component, Query, Route, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Layer, Option, Schema, type Scope } from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"
import { AsyncResult } from "effect/reactivity"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createApp } from "../src/app/createApp.ts"
import { savedData } from "../src/app/SavedData.ts"
import { SignOut } from "../src/Session.ts"
import { run } from "./kit-harness.ts"

// Saved data through createApp: a visit is one mount over a shared localStorage, as a reload or a second
// tab is. `location.reload` only counts, so a test can look at the page as it was when it left.

const AppRoute = Route.union({ Page: Route.make("/") })

class Notes extends Query.Service<Notes>()("test/Notes", { success: Schema.Array(Schema.String), staleTime: "1 minute", persist: true }) {
	static readonly layer = this.toLayer(
		Effect.map(HttpClient.HttpClient, (http) => () => http.get("/notes").pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(Schema.Array(Schema.String))), Effect.orDie)),
	)
}

const Message = UiSchema.TaggedEnum({ ClickedSignOut: {}, SignedOut: {} })
const NotesPage = Html.component({ name: "NotesPage", model: Schema.Struct({}), message: Message, queries: { notes: { query: Notes, args: () => ({}) } } }).make({
	init: () => ({}),
	update: { ClickedSignOut: ($) => $.run(SignOut.make()), SignedOut: () => ({}) },
	view: (h) => h.div.children(
		h.p.children(Option.match(AsyncResult.value(h.queries.notes), { onNone: () => "Loading", onSome: (notes) => `Notes: ${notes.join(", ")}` })),
		h.button.on("click", Message.ClickedSignOut()).children("Sign out"),
	),
}).pipe(Component.provide(Notes.layer))

const App = createApp({ routes: AppRoute, auth: true, page: (h) => NotesPage(h, { key: "notes" }) }).App

/** The server: who the session cookie says is signed in, each person's notes, and routes that never answer. */
const server = { member: "ana" as string | null, down: false, silent: new Set<string>(), notes: {} as Record<string, unknown> }
const http = HttpClient.make((request, url) =>
	Effect.suspend(() => {
		if (server.silent.has(url.pathname)) return Effect.never
		if (url.pathname === "/api/auth/sign-out") server.member = null
		const member = server.member === null ? null : { id: server.member, name: server.member, email: `${server.member}@example.com`, role: "member" }
		const body = server.down ? { error: "Down" } : url.pathname === "/api/auth/me" ? { claimed: true, member } : url.pathname === "/notes" ? server.notes[server.member ?? ""] : {}
		return Effect.succeed(HttpClientResponse.fromWeb(request, new Response(JSON.stringify(body), { status: server.down ? 503 : 200 })))
	}),
).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("http://app.test")))

const settle = Effect.gen(function* () {
	for (let i = 0; i < 10; i++) {
		yield* Effect.sleep("2 millis")
		yield* TestHost.settle
	}
})

/** Opens the app in a tab; closing the scope closes the tab, which writes what is waiting to be saved. */
const open = Effect.gen(function* () {
	const mount = TestHost.mount as (c: unknown, p: unknown) => Effect.Effect<TestHost.TestRoot<any, any, any, any>, never, TestHost.TestHost | Scope.Scope>
	const context = yield* Layer.build(Layer.mergeAll(savedData({ prefix: "test", maxAge: "1 day" }), Layer.succeed(HttpClient.HttpClient, http), Router.memory({ routes: AppRoute, url: "/" })))
	const root = yield* mount(App, { route: AppRoute.Page() }).pipe(Effect.provide(context))
	yield* settle
	return root
})
const visit = <A, E, R>(look: (root: TestHost.TestRoot<any, any, any, any>) => Effect.Effect<A, E, R>) => Effect.scoped(Effect.flatMap(open, look))
const text = (root: TestHost.TestRoot<any, any, any, any>) => Effect.sync(() => root.text())

const signOut = (root: TestHost.TestRoot<any, any, any, any>) => Effect.suspend(() => {
	Locator.fire(root.get(Locator.tag("button")), "click", {})
	return settle
})

const reload = vi.fn()
let tab = new EventTarget()
let storage: Storage
const data = () => Object.keys(storage).filter((key) => key.includes("Notes"))

beforeEach(() => {
	Object.assign(server, { member: "ana", down: false, notes: { ana: ["Ana's"], bob: ["Bob's"] } })
	server.silent.clear()
	reload.mockClear()
	tab = new EventTarget()
	// a Storage's items are its own keys, and its methods aren't
	const items: Record<string, string> = Object.create({
		getItem: (key: string) => items[key] ?? null,
		setItem: (key: string, value: string) => void (items[key] = value),
		removeItem: (key: string) => void delete items[key],
		key: (index: number) => Object.keys(items)[index] ?? null,
		get length() { return Object.keys(items).length },
	})
	storage = items as unknown as Storage
	vi.stubGlobal("localStorage", storage)
	vi.stubGlobal("location", { reload })
	vi.stubGlobal("addEventListener", tab.addEventListener.bind(tab))
})
afterEach(() => vi.unstubAllGlobals())

const inOtherTab = (key: string, newValue: string | null) => tab.dispatchEvent(Object.assign(new Event("storage"), { key, newValue }))

it("opens with the saved data before the fetch answers, then refreshes", () =>
	run(Effect.gen(function* () {
		expect(yield* visit(text)).toContain("Notes: Ana's")
		server.silent.add("/notes")
		expect(yield* visit(text)).toContain("Notes: Ana's")
		server.silent.clear()
		server.notes["ana"] = ["Newer"]
		expect(yield* visit(text)).toContain("Notes: Newer")
		expect(reload).not.toHaveBeenCalled()
	})))

it("shows nothing until the server says who is signed in", () =>
	run(Effect.gen(function* () {
		yield* visit(text)
		server.silent.add("/api/auth/me")
		expect(yield* visit(text)).not.toContain("Ana's")
	})))

it("clears on sign-out, and a save that was waiting doesn't bring it back", () =>
	run(Effect.gen(function* () {
		yield* visit(text)
		expect(data()).toHaveLength(1)
		// the refetch has a save waiting when the person signs out, and closing the tab writes it
		yield* visit(signOut)
		expect(Object.keys(storage)).toEqual([])
		expect(reload).toHaveBeenCalledTimes(1)
		expect(yield* visit(text)).not.toContain("Ana's")
	})))

it("clears at once on sign-out, before the server answers", () =>
	run(Effect.gen(function* () {
		yield* visit(text)
		server.silent.add("/api/auth/sign-out")
		yield* visit(signOut)
		expect(Object.keys(storage)).toEqual([])
	})))

it("shows a different person nothing, and clears what was saved", () =>
	run(Effect.gen(function* () {
		yield* visit(text)
		server.member = "bob"
		// the page that finds out shows neither person's data: it reloads
		expect(yield* visit(text)).not.toContain("Notes")
		expect(reload).toHaveBeenCalledTimes(1)
		expect(Object.keys(storage)).toEqual([])
		server.silent.add("/notes")
		expect(yield* visit(text)).toContain("Loading")
		server.silent.clear()
		expect(yield* visit(text)).toContain("Notes: Bob's")
	})))

it("reloads a tab when another one signs out or changes person, and drops what it still had to save", () =>
	run(Effect.gen(function* () {
		yield* visit(() => Effect.gen(function* () {
			inOtherTab("saved/test/person", "ana")
			inOtherTab("unrelated", null)
			expect(reload).not.toHaveBeenCalled()
			for (const key of Object.keys(storage)) storage.removeItem(key)
			inOtherTab("saved/test/person", null)
			expect(reload).toHaveBeenCalledTimes(1)
			storage.setItem("saved/test/person", "bob")
		}))
		expect(data()).toEqual([])
	})))

it("keeps the data when the server can't say who is signed in", () =>
	run(Effect.gen(function* () {
		yield* visit(text)
		server.down = true
		expect(yield* visit(text)).not.toContain("Ana's")
		expect(data()).toHaveLength(1)
		expect(reload).not.toHaveBeenCalled()
	})))

it("drops a saved value that no longer decodes", () =>
	run(Effect.gen(function* () {
		yield* visit(text)
		const key = data()[0] ?? ""
		storage.setItem(key, JSON.stringify({ ...JSON.parse(storage.getItem(key) ?? ""), value: { was: "an object" } }))
		server.silent.add("/notes")
		expect(yield* visit(text)).toContain("Loading")
		expect(data()).toEqual([])
		storage.setItem(key, "{ not json")
		expect(yield* visit(text)).toContain("Loading")
		expect(data()).toEqual([])
	})))

it("runs without saving when storage is off", () =>
	run(Effect.gen(function* () {
		vi.stubGlobal("localStorage", undefined)
		expect(yield* visit(text)).toContain("Notes: Ana's")
	})))
