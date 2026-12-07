import { Mount, Router } from "effect/ui"
import { Context, Effect, Layer, Option, Queue, Stream } from "effect"

// Templates link with plain anchors and printed routes. Under the browser's Router that is all it
// takes: it follows them, with its scroll, focus and announcements. Inside a page that already has a
// Router of its own (a docs preview, a dashboard tile), the template runs on `inMemory`, and only
// there does this mount follow its links: a plain left click on an anchor whose href the template's
// routes parse is cancelled and reported, and the root pushes the route. Anything else (a modifier
// key, `target`, `download`, another site's URL) is left to the browser.

/** Whether the template runs on its own in-memory Router, so no browser Router follows its links. */
const FollowsLinks: Context.Reference<boolean> = Context.Reference<boolean>("uicontext/templates/FollowsLinks", { defaultValue: () => false })

/** A template's own in-memory Router, with its links followed by `followLinks`. */
export const inMemory = (options: Parameters<typeof Router.memory>[0]) =>
	Layer.mergeAll(Router.memory(options), Layer.succeed(FollowsLinks, true) as Layer.Layer<never>)

interface Routes {
	readonly parse: (url: string) => Option.Option<unknown>
}

/** A mount that reports each followed link the routes parse, as its href; only under `inMemory`. */
export const followLinks = <M>(name: string, routes: Routes, followed: (href: string) => M) =>
	Mount.makeStream(name, {}, (node: HTMLElement) =>
		Stream.unwrap(Effect.gen(function* () {
			return (yield* FollowsLinks) ? clicks(node, routes, followed) : Stream.empty
		})))

const clicks = <M>(node: HTMLElement, routes: Routes, followed: (href: string) => M) =>
	Stream.callback<M>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const click = (event: MouseEvent) => {
					if (event.defaultPrevented || event.button !== 0) return
					if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
					const anchor = event.composedPath().find((target): target is HTMLAnchorElement =>
						target instanceof HTMLAnchorElement && target.hasAttribute("href"))
					if (anchor === undefined || anchor.hasAttribute("download")) return
					const target = anchor.getAttribute("target")
					if (target !== null && target !== "" && target !== "_self") return
					const url = new URL(anchor.getAttribute("href")!, document.baseURI)
					if (url.origin !== location.origin) return
					const href = url.pathname + url.search + url.hash
					if (Option.isNone(routes.parse(href))) return
					event.preventDefault()
					Queue.offerUnsafe(queue, followed(href))
				}
				node.addEventListener("click", click)
				return () => node.removeEventListener("click", click)
			}),
			(cleanup) => Effect.sync(cleanup),
		))
