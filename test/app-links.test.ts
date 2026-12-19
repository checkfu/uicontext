import { describe, expect, it, layer } from "@effect/vitest"
import { HttpClient, HttpClientResponse } from "effect/http"
import { Command, Component, Route, Router, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Fiber, Layer, Schema, Stream } from "effect"
import { TestClock } from "effect/testing"
import { createApp } from "../src/app/createApp.ts"
import { BackOr, FollowLink } from "../src/app/FollowLink.ts"
import { HashPage, hashTargets, scrollToHash, type Page } from "../src/app/HashTarget.ts"

// The moves an app's pages make: following a link, going back, and landing on the element a link's
// `#hash` names once it renders. The Router is `Router.memory` on an in-memory history, so a test
// reads where it went, and the page a `#hash` wait looks in is a stand-in for the browser's.

const AppRoute = Route.union({
	Home: Route.make("/"),
	Thread: Route.make("/thread/:id", { params: { id: Schema.String } }),
	NotFound: Route.make("/*"),
})

/** The link Commands over a Router on `history`. */
const links = (history: Router.History) =>
	Layer.mergeAll(FollowLink.layer, BackOr.layer).pipe(Layer.provideMerge(Router.memory({ routes: AppRoute, history })))

describe("FollowLink", () => {
	it.effect("pushes its route", () =>
		Effect.gen(function* () {
			const history = Router.memoryHistory("/")
			yield* FollowLink.make({ href: "/thread/7" }).effect.pipe(Effect.provide(links(history)))
			expect(history.entries()).toEqual(["/", "/thread/7"])
			expect(history.index()).toBe(1)
		}))
})

describe("BackOr", () => {
	it.effect("goes back one entry when the history has one before this page", () => {
		const history = Router.memoryHistory("/")
		return Effect.gen(function* () {
			yield* FollowLink.make({ href: "/thread/7" }).effect
			expect(history.index()).toBe(1)
			expect(yield* BackOr.make({ href: "/thread/8" }).effect).toBe("navigated")
			expect(history.entries()).toEqual(["/", "/thread/7"])
			expect(history.index()).toBe(0)
			expect((yield* Router.Router).location().url).toBe("/")
		}).pipe(Effect.provide(links(history)))
	})

	it.effect("follows its href when the page was opened from its address", () => {
		const history = Router.memoryHistory("/")
		return Effect.gen(function* () {
			expect(yield* BackOr.make({ href: "/thread/8" }).effect).toBe("navigated")
			expect(history.entries()).toEqual(["/", "/thread/8"])
			expect(history.index()).toBe(1)
		}).pipe(Effect.provide(links(history)))
	})
})

/** The page a wait looks in, standing in for the browser's: elements appear as a thread loads them. */
const stage = (options: { reducedMotion?: boolean } = {}) => {
	const elements = new Set<string>()
	const scrolled: Array<{ readonly id: string; readonly behavior: ScrollBehavior | undefined }> = []
	let changes: Array<() => void> = []
	let inputs: Array<() => void> = []
	const page: Page = {
		find: (id) => (elements.has(id) ? { scrollIntoView: (o) => void scrolled.push({ id, behavior: o?.behavior }) } : null),
		onChange: (f) => {
			changes.push(f)
			return () => void (changes = changes.filter((g) => g !== f))
		},
		onInput: (f) => {
			inputs.push(f)
			return () => void (inputs = inputs.filter((g) => g !== f))
		},
		reducedMotion: () => options.reducedMotion === true,
	}
	return {
		page,
		scrolled,
		/** renders an element, as a loaded thread does */
		render: (id: string) => {
			elements.add(id)
			// stopping replaces the list, so this one is safe to walk
			for (const f of changes) f()
		},
		/** the reader scrolls, clicks or types */
		input: () => {
			for (const f of inputs) f()
		},
		listening: () => changes.length + inputs.length,
	}
}

describe("waiting for a #hash element", () => {
	it.effect("scrolls at once to one that is there, smoothly", () =>
		Effect.gen(function* () {
			const s = stage()
			s.render("late")
			expect(yield* scrollToHash("#late", s.page)).toBe("scrolled")
			// an escaped id is decoded, and a malformed escape is matched as written
			s.render("café")
			s.render("%")
			expect(yield* scrollToHash("#caf%C3%A9", s.page)).toBe("scrolled")
			expect(yield* scrollToHash("#%", s.page)).toBe("scrolled")
			expect(s.scrolled).toEqual([
				{ id: "late", behavior: "smooth" },
				{ id: "café", behavior: "smooth" },
				{ id: "%", behavior: "smooth" },
			])
			expect(s.listening()).toBe(0)
		}))

	it.effect("scrolls to one that renders later, without motion when the reader asks for less, and stops listening", () =>
		Effect.gen(function* () {
			const s = stage({ reducedMotion: true })
			const waiting = yield* Effect.forkChild(scrollToHash("#late", s.page))
			yield* Effect.yieldNow
			expect(s.listening()).toBe(2)
			s.render("other")
			expect(s.scrolled).toEqual([])
			s.render("late")
			expect(yield* Fiber.join(waiting)).toBe("scrolled")
			expect(s.scrolled).toEqual([{ id: "late", behavior: "auto" }])
			expect(s.listening()).toBe(0)
		}))

	it.effect("gives up after five seconds and leaves the page where it is", () =>
		Effect.gen(function* () {
			const s = stage()
			const waiting = yield* Effect.forkChild(scrollToHash("#late", s.page))
			yield* Effect.yieldNow
			yield* TestClock.adjust("4 seconds")
			expect(s.listening()).toBe(2)
			yield* TestClock.adjust("1 second")
			expect(yield* Fiber.join(waiting)).toBe("gave-up")
			expect(s.scrolled).toEqual([])
			expect(s.listening()).toBe(0)
			s.render("late")
			expect(s.scrolled).toEqual([])
		}))

	it.effect("stops when the reader scrolls, clicks or types first", () =>
		Effect.gen(function* () {
			const s = stage()
			const waiting = yield* Effect.forkChild(scrollToHash("#late", s.page))
			yield* Effect.yieldNow
			s.input()
			expect(yield* Fiber.join(waiting)).toBe("moved")
			expect(s.listening()).toBe(0)
			s.render("late")
			expect(s.scrolled).toEqual([])
		}))
})

// An app whose page follows a link to a thread, whose message renders a moment after the page opens.
const HomeMessage = UiSchema.TaggedEnum({ ClickedOpen: {} })
const HomePage = Html.component({
	name: "HomePage",
	model: Schema.Struct({}),
	message: HomeMessage,
}).make({
	init: () => ({}),
	update: {
		ClickedOpen: ($) => $.run(FollowLink.make({ href: "/thread/7#late" }).pipe(Command.asNoop)),
	},
	view: (h) => h.div.children(h.button.on("click", HomeMessage.ClickedOpen()).children("Open the thread")),
})

const ThreadMessage = UiSchema.TaggedEnum({ Loaded: {} })
const ThreadPage = Html.component({
	name: "ThreadPage",
	model: Schema.Struct({ loaded: Schema.Boolean }),
	message: ThreadMessage,
}).make({
	init: () => ({ loaded: false }),
	update: { Loaded: ($) => $.evolve({ loaded: true }) },
	subscriptions: () => [
		Subscription.make("load", Stream.fromEffect(Effect.sleep("1 second")).pipe(Stream.map(() => ThreadMessage.Loaded()))),
	],
	view: (h, { loaded }) => h.div.children(h.h1.children("Thread"), loaded ? h.p.id("late").children("The linked message") : h.p.children("Loading")),
})

const app = createApp({
	routes: AppRoute,
	page: (h, { route }) =>
		AppRoute.match(route, {
			Home: () => HomePage(h, { key: "home" }),
			Thread: (route) => ThreadPage(h, { key: AppRoute.printPath(route) }),
			NotFound: () => h.p.children("Not found"),
		}),
})

// the app's session asks who is signed in even with sign-in off; this server answers nobody
const NoServer = Layer.succeed(
	HttpClient.HttpClient,
	HttpClient.make((request) => Effect.succeed(HttpClientResponse.fromWeb(request, new Response("{}", { status: 404 })))),
)

/** What an entry module provides, over the test host: a Router starting at `url`, the link Commands and fetch. */
const testApp = (url = "/") =>
	Layer.mergeAll(links(Router.memoryHistory(url)), NoServer).pipe(Layer.provideMerge(TestHost.layer()))

// A component with nothing but the subscription, so a test drives the Router by hand.
const Watcher = Component.define({
	name: "Watcher",
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	subscriptions: () => [hashTargets()],
	view: (h) => h.el("div"),
})

/** Mounts a Watcher looking in `page`, and the Router it listens to. */
const watching = (page: Page) =>
	Effect.gen(function* () {
		yield* TestHost.mount(Watcher, {}).pipe(Effect.provideService(HashPage, page))
		yield* TestHost.settle
		return yield* Router.Router
	})

layer(testApp(), { buildPerTest: true })("hashTargets", (it) => {
	it.effect("waits for a push's #hash element and scrolls to it once it renders", () =>
		Effect.gen(function* () {
			const s = stage()
			const router = yield* watching(s.page)
			yield* router.navigate("/thread/7#late")
			yield* TestHost.settle
			expect(s.listening()).toBe(2)
			s.render("late")
			expect(s.scrolled).toEqual([{ id: "late", behavior: "smooth" }])
			expect(s.listening()).toBe(0)
		}))

	it.effect("ends the last wait with the next navigation", () =>
		Effect.gen(function* () {
			const s = stage()
			const router = yield* watching(s.page)
			yield* router.navigate("/thread/7#late")
			yield* TestHost.settle
			yield* router.navigate("/thread/8")
			yield* TestHost.settle
			expect(s.listening()).toBe(0)
			s.render("late")
			expect(s.scrolled).toEqual([])
		}))
})

layer(testApp("/thread/7#late"), { buildPerTest: true })("hashTargets on a page opened at a #hash", (it) => {
	it.effect("leaves the first load to the Router's host", () =>
		Effect.gen(function* () {
			const s = stage()
			yield* watching(s.page)
			s.render("late")
			expect(s.scrolled).toEqual([])
			expect(s.listening()).toBe(0)
		}))

	it.effect("waits for a #hash link within the page, but not for back, forward or a replace", () =>
		Effect.gen(function* () {
			const s = stage()
			const router = yield* watching(s.page)
			// a link to the same page starts no navigation: the Router delivers the location again
			yield* router.navigate("/thread/7#early")
			yield* TestHost.settle
			expect(s.listening()).toBe(2)
			s.render("early")
			expect(s.scrolled).toEqual([{ id: "early", behavior: "smooth" }])
			// back and forward move between the page's entries, whose positions the host restores
			yield* router.navigate("/thread/7#last")
			yield* TestHost.settle
			expect(s.listening()).toBe(2)
			yield* router.back
			yield* TestHost.settle
			expect(s.listening()).toBe(0)
			yield* router.forward
			yield* TestHost.settle
			expect(s.listening()).toBe(0)
			// a replace is no link to follow
			yield* router.navigate("/thread/8#late", { replace: true })
			yield* TestHost.settle
			expect(s.listening()).toBe(0)
		}))
})

layer(testApp(), { buildPerTest: true })("an app from createApp", (it) => {
	it.effect("lands on the element a followed link's #hash names once it renders", () =>
		Effect.gen(function* () {
			const s = stage()
			const play = yield* HtmlPlay.make(app.App, Router.props(AppRoute)).pipe(Effect.provideService(HashPage, s.page))
			yield* play.click("Open the thread")
			// the thread opened with its message still loading, and the wait for it is on
			yield* play.expect(Locator.text("Loading")).toExist()
			expect(s.listening()).toBe(2)
			// the message renders a moment later, as one does while the thread loads
			yield* TestClock.adjust("1 second")
			yield* play.expect(Locator.attr("id", "late")).toExist()
			// the browser's MutationObserver would report the change; the stand-in is told
			s.render("late")
			expect(s.scrolled).toEqual([{ id: "late", behavior: "smooth" }])
			expect(s.listening()).toBe(0)
		}))
})
