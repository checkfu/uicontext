import { Component, Mount } from "effect/ui"
import { Effect, Schema, Stream } from "effect"

// The Router brings back where the window was scrolled to. These pages scroll inside the app's frame
// instead, so the catalog keeps its own place: open a product, come Back, and the list is where you
// left it, with the pages you had loaded still there.

const places = new Map<string, number>()

const Keep = Mount.make("Shop.KeepPlace", { args: { page: Schema.String } }, (node: HTMLElement, first, changes) =>
	Effect.gen(function* () {
		let page = first.page
		yield* Effect.acquireRelease(
			Effect.sync(() => {
				const scrolled = () => void places.set(page, node.scrollTop)
				node.scrollTop = places.get(page) ?? 0
				node.addEventListener("scroll", scrolled, { passive: true })
				return scrolled
			}),
			(scrolled) => Effect.sync(() => node.removeEventListener("scroll", scrolled)),
		)
		// another search is another page, with a place of its own from here on
		yield* Stream.runForEach(changes, (next) => Effect.sync(() => {
			page = next.page
			places.set(page, node.scrollTop)
		}))
	}))

/** Puts a scroller back where it was last left on `page`, a printed route. */
export const keepPlace = (page: string) => Keep({ page }).pipe(Mount.map(() => Component.noop))
