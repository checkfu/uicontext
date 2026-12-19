import { Route, Router, Subscription, UiSchema } from "effect/ui"
import { BrowserRouter, Html } from "effect/ui/html"
import { FetchHttpClient } from "effect/http"
import { Effect, Layer, Schema, Stream } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { createApp } from "../../src/app/createApp.ts"
import { find, mount, until } from "./harness.ts"

// A link to a #hash lands on its element once that element renders: by a real click on the link,
// the browser's Router, and the page's own scrolling.

const AppRoute = Route.union({
	Home: Route.make("/"),
	Thread: Route.make("/thread/:id", { params: { id: Schema.String } }),
	NotFound: Route.make("/*"),
})

// The page the test opens on, whatever address the runner gave it: a plain link to a thread's message.
const LinksPage = Html.component({ name: "LinksPage", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => h.main.children(h.a.attr("href", "/thread/7#late").children("The message")),
})

const ThreadMessage = UiSchema.TaggedEnum({ Loaded: {} })

// A thread long enough to scroll, whose linked message renders a moment after the page opens.
const ThreadPage = Html.component({
	name: "ThreadPage",
	model: Schema.Struct({ loaded: Schema.Boolean }),
	message: ThreadMessage,
}).make({
	init: () => ({ loaded: false }),
	update: { Loaded: ($) => $.evolve({ loaded: true }) },
	subscriptions: () => [
		Subscription.make("load", Stream.fromEffect(Effect.sleep("400 millis")).pipe(Stream.map(() => ThreadMessage.Loaded()))),
	],
	view: (h, { loaded }) =>
		h.main.children(
			...Array.from({ length: 40 }, (_, at) => h.p.children(`Message ${at + 1}`)),
			loaded ? h.p.id("late").children("The linked message") : h.p.children("Loading"),
			h.p.children("The end"),
		),
})

const app = createApp({
	routes: AppRoute,
	page: (h, { route }) =>
		AppRoute.match(route, {
			Home: () => LinksPage(h, { key: "links" }),
			Thread: () => ThreadPage(h, { key: "thread" }),
			NotFound: () => LinksPage(h, { key: "links" }),
		}),
})

// what the entry module provides: the browser's Router and fetch
const platform = Layer.mergeAll(BrowserRouter.layer({ routes: AppRoute }), FetchHttpClient.layer) as Layer.Layer<never>

const started = location.href
afterEach(() => {
	// the Router wrote the thread's address into the runner's page
	history.replaceState(null, "", started)
})

it("goes to a #late element that renders after the link's navigation settled", async () => {
	const m = mount(app.App, Router.props(AppRoute), { width: 600, height: 2400, layer: platform })
	try {
		const link = await find<HTMLAnchorElement>(m.root, "a[href='/thread/7#late']")
		await userEvent.click(link)
		await find(m.root, "p")
		await until(() => location.pathname === "/thread/7" && location.hash === "#late", "the link was followed")
		// the thread opened with its message still loading: the Router found nothing to go to, and left the page at its top
		expect(m.root.querySelector("#late")).toBeNull()
		expect(window.scrollY).toBe(0)
		// the message renders a moment later, and the page goes to it
		const late = await find<HTMLElement>(m.root, "#late")
		await until(() => {
			const top = late.getBoundingClientRect().top
			return top >= 0 && top < window.innerHeight
		}, "the page scrolled to #late")
		expect(window.scrollY).toBeGreaterThan(0)
	} finally {
		await m.dispose()
	}
})
