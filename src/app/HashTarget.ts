import { Context, Duration, Effect, Stream } from "effect"
import { Router, Subscription } from "effect/ui"

// A link to a `#hash` lands on its element once that element renders. The browser Router scrolls to
// the element of a push when the navigation settles, and to an initial `#hash` element that renders
// after load. A push to a page whose content loads later (a message in a thread, a heading in a doc)
// found nothing there and went to the top. `hashTargets` waits for the element after each push with
// a `#hash`: it scrolls there smoothly once the element is there, gives up after five seconds, and
// stops when the reader scrolls, clicks or types first, or goes somewhere else. The first load, back
// and forward are the Router's host's own: they restore the saved position.
//
//   subscriptions: () => [hashTargets()]
//
// A test on a host without a document, such as `TestHost`, gives the page the wait looks in:
//
//   Layer.mergeAll(Router.memory({ routes }), Layer.succeed(HashPage, page))

/** How long a push waits for its `#hash` element before leaving the page where it is. */
const WAIT = Duration.seconds(5)

/** What a wait needs of the page: the browser's document and window, or a stand-in in a test. */
export interface Page {
	/** the element with this id, or null while the page has none */
	readonly find: (id: string) => { readonly scrollIntoView: (options?: ScrollIntoViewOptions) => void } | null
	/** calls `f` when the page's elements change; returns how to stop */
	readonly onChange: (f: () => void) => () => void
	/** calls `f` when the reader scrolls, clicks or types; returns how to stop */
	readonly onInput: (f: () => void) => () => void
	/** whether the reader asked for less motion */
	readonly reducedMotion: () => boolean
}

/** How a wait ended: the element was scrolled to, the reader moved first, or it never came. */
export type Landing = "scrolled" | "moved" | "gave-up"

/** The browser's page: a MutationObserver for new elements, and the reader's first input. */
const browserPage = (): Page => ({
	find: (id) => document.getElementById(id) ?? document.getElementsByName(id)[0] ?? null,
	onChange: (f) => {
		const observer = new MutationObserver(f)
		observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["id", "name"] })
		return () => observer.disconnect()
	},
	onInput: (f) => {
		const listening = new AbortController()
		for (const type of ["pointerdown", "keydown", "wheel", "touchstart"]) {
			window.addEventListener(type, f, { capture: true, passive: true, signal: listening.signal })
		}
		return () => listening.abort()
	},
	reducedMotion: () => matchMedia("(prefers-reduced-motion: reduce)").matches,
})

/** The page a `#hash` wait looks in: the browser's, or a stand-in a test provides over a host without a document. */
export const HashPage: Context.Reference<Page> = Context.Reference<Page>("uicontext/app/HashPage", { defaultValue: browserPage })

/** The element a `#hash` names. A malformed escape, as in `#%`, is matched as written. */
const idOf = (hash: string): string => {
	const raw = hash.slice(1)
	try {
		return decodeURIComponent(raw)
	} catch {
		return raw
	}
}

/** Waits for the element a `#hash` names and scrolls it into view, smoothly unless the reader asks for less motion. */
export const scrollToHash = (hash: string, page: Page): Effect.Effect<Landing> =>
	Effect.callback<Landing>((resume) => {
		const id = idOf(hash)
		const stops: Array<() => void> = []
		let done = false
		const finish = (landing: Landing) => {
			done = true
			for (const stop of stops.splice(0)) stop()
			resume(Effect.succeed(landing))
		}
		const land = () => {
			const element = page.find(id)
			if (element === null) return
			element.scrollIntoView({ block: "start", behavior: page.reducedMotion() ? "auto" : "smooth" })
			finish("scrolled")
		}
		const watch = (stop: () => void) => {
			// a change reported as it was watched for ended the wait before this
			if (done) stop()
			else stops.push(stop)
		}
		land()
		if (done) return
		watch(page.onChange(land))
		watch(page.onInput(() => finish("moved")))
		// a timeout or the next navigation interrupts the wait
		return Effect.sync(() => {
			done = true
			for (const stop of stops.splice(0)) stop()
		})
	}).pipe(Effect.timeoutOrElse({ duration: WAIT, orElse: () => Effect.succeed<Landing>("gave-up") }))

/** Whether a location is a followed link with a `#hash`: a push, or a change to the `#hash` alone, which starts no navigation. Back and forward, a replace and a search patch are not. */
const followed = (previous: Router.Location, location: Router.Location): boolean =>
	location.hash.length > 1 && location.action !== "pop" && (location.action === "push" || location.seq === previous.seq)

/** Waits for each followed link's `#hash` element and scrolls it into view once it renders, the last wait ended by the next change. Emits nothing. */
export const hashTargets = (): Subscription.Subscription<never, Router.Router> =>
	Subscription.make(
		"hash-targets",
		Stream.unwrap(
			Effect.gen(function* () {
				const router = yield* Router.Router
				const page = yield* HashPage
				return router.changes.pipe(
					// the location at the start is the first load, which the Router's host handles itself
					Stream.mapAccum<Router.Location | undefined, Router.Location, Router.Location | null>(
						() => undefined,
						(previous, location) => [location, previous !== undefined && followed(previous, location) ? [location] : [null]],
					),
					// a wait ends with the next change, whatever it is
					Stream.switchMap((link) => (link === null ? Stream.empty : Stream.fromEffect(scrollToHash(link.hash, page)).pipe(Stream.drain))),
				)
			}),
		),
	)
