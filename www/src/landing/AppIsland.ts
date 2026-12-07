import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import { Effect, Layer, Schema } from "effect"
import { starters } from "../../../scripts/starters.ts"
import { SampleLatency } from "../../../src/templates/shared/sample.ts"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../src/Sx.ts"
import { color } from "../../../src/tokens.stylex.ts"
import { templateRoot } from "../templateRoots.ts"
import { previewProps, themeStyles } from "./apps.ts"
import { appKeys } from "./keys.ts"

// One live app on the landing page. The server renders it in full, so it reads complete at first
// paint. In the browser it stays as the server drew it, inert, until its Layer is ready: at once for
// the hero's app, and for a card in the grid when the card nears the viewport and one of two
// hydration slots is free. The Layer loads the app's code first, so it adopts the server's nodes.

/**
 * When the browser brings it to life: `now`; when it nears the viewport, hydrating what the server
 * drew (`near`); or, for a card far down the page, building the app fresh in place of a still of its
 * first screen (`still`).
 */
export const Wake = Schema.Literals(["now", "near", "still"])
export type Wake = typeof Wake.Type

const ISLAND = "data-app-island"
/** Rendering to HTML: the build's prerender, or a test that renders without a document. */
const onServer = import.meta.env.SSR || typeof document === "undefined"
/** Stills are the built site's: in development every card renders its app in full. */
const asStill = (wake: Wake) => wake === "still" && import.meta.env.PROD

// ---- the grid's hydration queue (browser only) ----------------------------------------------------

/** At most this many cards hydrate at once, so the page keeps answering while it scrolls. */
const SLOTS = 2
const waiting = new Map<string, { readonly slug: string; readonly resolve: () => void }>()
const ready: Array<string> = []
let busy = 0
let started = false
let observer: IntersectionObserver | undefined

/** Lets the next task paint and handle input before the next card starts. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

const pump = () => {
	if (!started) return
	while (busy < SLOTS && ready.length > 0) {
		const id = ready.shift()!
		const entry = waiting.get(id)
		if (entry === undefined) continue
		waiting.delete(id)
		busy++
		templateRoot(entry.slug).preload()
			.catch(() => undefined)
			.then(() => {
				entry.resolve()
				// the instance adopts its nodes in the tasks after this; give it two before the next starts
				return breathe().then(breathe)
			})
			.finally(() => {
				busy--
				pump()
			})
	}
}

const observe = (id: string) => {
	observer ??= new IntersectionObserver((entries) => {
		for (const entry of entries) {
			if (!entry.isIntersecting) continue
			observer?.unobserve(entry.target)
			const near = entry.target.getAttribute(ISLAND)
			if (near !== null && !ready.includes(near)) ready.push(near)
		}
		pump()
	}, { rootMargin: "50% 0px" })
	const node = document.querySelector(`[${ISLAND}="${CSS.escape(id)}"]`)
	if (node === null) ready.push(id)
	else observer.observe(node)
}

/** Starts the grid's queue once the page has loaded and the main thread is idle. */
const start = () => {
	const go = () => {
		started = true
		pump()
	}
	const idle = () => ("requestIdleCallback" in window ? requestIdleCallback(go, { timeout: 1500 }) : setTimeout(go, 200))
	if (document.readyState === "complete") idle()
	else addEventListener("load", idle, { once: true })
}

const whenNear = (id: string, slug: string) =>
	new Promise<void>((resolve) => {
		if (observer === undefined && !started) start()
		waiting.set(id, { slug, resolve })
		observe(id)
	})

/** Starts loading the code of the apps in `slugs`, one after another, when the browser is idle. */
export const preloadWhenIdle = (slugs: ReadonlyArray<string>) => {
	const next = (index: number) => {
		const slug = slugs[index]
		if (slug === undefined) return
		const run = () => templateRoot(slug).preload().catch(() => undefined).then(() => next(index + 1))
		if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: 4000 })
		else setTimeout(run, 300)
	}
	next(0)
}

// ---- an app stays in its island: links and focus ---------------------------------------------------

// An app's links go through its own Router, in memory. A link the app doesn't handle (a click in the
// moment it hydrates, before its handlers are in place) would take the whole page to the app's path,
// so a same-page link click that reaches the island unhandled stops there.
const guardLinks = () =>
	document.addEventListener("click", (event) => {
		const island = islandOf(event.target)
		const link = event.target instanceof Element ? event.target.closest("a[href]") : null
		if (island === null || !(link instanceof HTMLAnchorElement) || link.origin !== location.origin || link.target !== "") return
		island.addEventListener("click", (bubbled) => {
			if (!bubbled.defaultPrevented) bubbled.preventDefault()
		}, { once: true })
	}, true)

// An app may focus its composer or search as it mounts, which on its own page is right. Here it would
// pull focus, and the page's scroll, away from whatever the person is using. For a few seconds after
// an island wakes, focus that moves into it from outside goes back, unless the person moved it there:
// a pointer in the island, Tab, or Enter on its tab, which focuses the island itself.

const WAKING_MS = 4000
const wokeAt = new Map<string, number>()
let guarded = false

const islandOf = (target: EventTarget | null) =>
	target instanceof Element ? target.closest(`[${ISLAND}]`) : null

const guardFocus = () => {
	if (guarded) return
	guarded = true
	guardLinks()
	let pointer: { island: Element | null; at: number } = { island: null, at: -Infinity }
	let tabAt = -Infinity
	// focus this guard sends back is not itself sent back: two waking apps would bounce it forever
	let restoring = false
	let scroll = { x: scrollX, y: scrollY }
	addEventListener("scroll", () => (scroll = { x: scrollX, y: scrollY }), { passive: true })
	document.addEventListener("pointerdown", (event) => (pointer = { island: islandOf(event.target), at: performance.now() }), true)
	document.addEventListener("keydown", (event) => event.key === "Tab" && (tabAt = performance.now()), true)
	document.addEventListener("focusin", (event) => {
		const into = islandOf(event.target)
		if (restoring || into === null || into === event.target || into === islandOf(event.relatedTarget)) return
		const now = performance.now()
		const woke = wokeAt.get(into.getAttribute(ISLAND) ?? "")
		if (woke === undefined || now - woke > WAKING_MS) return
		if ((pointer.island === into && now - pointer.at < 1000) || now - tabAt < 500) return
		const back = event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null
		if (back !== null) {
			restoring = true
			try {
				back.focus({ preventScroll: true })
			} finally {
				restoring = false
			}
		} else (event.target as HTMLElement).blur()
		scrollTo(scroll.x, scroll.y)
	}, true)
}

// ---- the island -----------------------------------------------------------------------------------

const Props = Schema.Struct({ slug: Schema.String, id: Schema.String, wake: Wake })

// The server renders with the sample's answers at once, so the HTML carries the data. In the browser
// the app's key presses are its own only while focus is in it, and the Layer is ready when the app may
// hydrate.
// A card shown as a still waits on the server for its still to render, so the page can put it in. In
// the browser it builds its app with the sample's answers at once, so the app takes the still's place
// without a loading state.
const islandLayer = ({ id, slug, wake }: typeof Props.Type) =>
	onServer
		? asStill(wake)
			? Layer.mergeAll(
				Layer.succeed(SampleLatency, 0),
				Layer.effectDiscard(Effect.promise(() => import("./still.server.ts").then((still) => still.awaitStill(slug)))),
			)
			: Layer.succeed(SampleLatency, 0)
		: Layer.mergeAll(
			asStill(wake) ? Layer.succeed(SampleLatency, 0) : Layer.empty,
			Layer.effect(
				HtmlSubscription.GlobalEvents,
				Effect.gen(function* () {
					const parent = yield* Effect.service(HtmlSubscription.GlobalEvents)
					yield* Effect.promise(() => (wake === "now" ? templateRoot(slug).preload().catch(() => undefined) : whenNear(id, slug)))
					// a task of its own, apart from the page's hydration and the code that just loaded
					yield* Effect.promise(breathe)
					yield* Effect.sync(() => {
						guardFocus()
						wokeAt.set(id, performance.now())
					})
					return appKeys(parent, id)
				}),
			),
		)

const styles = stylex.create({
	// the app fills the island: one track each way
	island: { width: "100%", height: "100%", outline: "none", display: "grid", gridTemplateRows: "minmax(0, 1fr)", gridTemplateColumns: "minmax(0, 1fr)" },
	// a still of the app's first screen, painted only near the viewport
	still: { contentVisibility: "auto", containIntrinsicWidth: "1200px", containIntrinsicHeight: "750px", overflow: "hidden" },
	wait: { display: "grid", placeItems: "center", height: "100%", color: color.muted, fontSize: "0.875rem" },
})

const AppIslandMessage = UiSchema.TaggedEnum({ StartedLive: {} })

/** Runs once the card is near: its live app takes the still's place. */
const StartLive = Mount.make("AppIsland.StartLive", {}, () => Effect.succeed(AppIslandMessage.StartedLive()))

const AppIslandNoDeps = Html.component({
	name: "AppIsland",
	props: Props,
	model: Schema.Struct({ live: Schema.Boolean }),
	message: AppIslandMessage,
	restore: false,
}).make({
	init: ($) => ({ live: !asStill($.props.wake) }),
	update: { StartedLive: ($) => $.evolve({ live: true }) },
	view: (h, { live }) => {
		const { slug, id } = h.props
		const template = starters[slug]
		if (template === undefined) return h.p.children(`No template is named ${slug}.`)
		const Root = templateRoot(slug)
		const island = sx(styles.island, ...themeStyles(template))
		return h.div
			.attrs({
				[ISLAND]: id,
				class: island.class,
				style: island.style,
				tabindex: "-1",
				"aria-label": template.title,
				role: "region",
				// until it hydrates, nothing inside answers: a click on a link would leave the page
				inert: onServer ? "" : undefined,
			})
			.children(!live
				? h.div.attrs({ "data-app-still": slug, "aria-hidden": "true", inert: "", ...sx(styles.still) }).onMount(StartLive({}))
				: Root(h, {
				key: slug,
				props: previewProps(template),
				fallback: (result) => h.p.attrs({ role: "status", "data-app-wait": "", ...sx(styles.wait) }).children(result._tag === "Failure" ? "Couldn’t load this app. Reload to retry." : ""),
			}))
	},
})

export const AppIsland = Component.provide(AppIslandNoDeps, islandLayer)
