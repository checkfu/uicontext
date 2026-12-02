import { Component, Mount } from "@effect/ui"
import { Effect, Schema, Stream } from "effect"

// An autosave waits for a pause in the typing, so leaving inside that wait (Back, a link, closing
// the tab) would drop what was typed last, and on a busy machine the last keys may not have reached
// the page at all. `SaveOnLeave` asks `read` what's unsaved, from the page's state as last drawn and
// the fields themselves, as the element goes, as the tab hides and on `pagehide`, and hands it to
// `save`. `save` mustn't wait for an answer the page won't live to hear: a real service sends it with
// `fetch(url, { keepalive: true })` or `navigator.sendBeacon`; the samples write at once, without
// their round trip.

/**
 * A mount that saves what's unsaved when the person leaves. Put it on an element around the fields,
 * and pass the page's state each render; `read` returns what to save, or null for nothing.
 */
export const SaveOnLeave = <S extends Schema.Top, P, R>(
	name: string,
	state: S,
	read: (node: HTMLElement, state: S["Type"]) => P | null,
	save: (pending: P) => Effect.Effect<void, never, R>,
) => {
	const mount = Mount.makeStream(name, { args: { state } }, (node: HTMLElement, first, changes) =>
		Stream.callback<never, never, R>(() =>
			Effect.gen(function* () {
				const context = yield* Effect.context<R>()
				let latest = first.state as S["Type"]
				yield* Effect.forkScoped(Stream.runForEach(changes, (next) => Effect.sync(() => {
					latest = next.state as S["Type"]
				})))
				const flush = () => {
					const pending = read(node, latest)
					if (pending === null) return
					Effect.runForkWith(context)(save(pending))
				}
				const hidden = () => {
					if (document.visibilityState === "hidden") flush()
				}
				yield* Effect.acquireRelease(
					Effect.sync(() => {
						window.addEventListener("pagehide", flush)
						document.addEventListener("visibilitychange", hidden)
					}),
					() => Effect.sync(() => {
						window.removeEventListener("pagehide", flush)
						document.removeEventListener("visibilitychange", hidden)
						flush()
					}),
				)
			}),
		),
	)
	return (value: S["Type"]) => mount({ state: value } as never).pipe(Mount.map(() => Component.noop))
}
