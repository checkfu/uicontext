import { Component, Mount } from "effect/ui"
import { Effect, Schema, Stream } from "effect"

// An autosave waits for a pause in the typing, so leaving inside that wait (Back, a link, closing
// the tab) would drop what was typed last, and on a busy machine the last keys may not have reached
// the page at all. `SaveOnLeave` asks `read` what's unsaved, from the page's state as last drawn and
// the fields themselves, as the element goes, as the tab hides and on `pagehide`, and hands it to
// `save`. `save` mustn't wait for an answer the page won't live to hear: a real service sends it with
// `fetch(url, { keepalive: true })` or `navigator.sendBeacon`; the samples write at once, without
// their round trip.

const sameFields = (a: unknown, b: unknown) => {
	const x = a as Record<string, unknown>
	const y = b as Record<string, unknown>
	const keys = Object.keys(x)
	return keys.length === Object.keys(y).length && keys.every((key) => x[key] === y[key])
}

/**
 * The state a leave mount holds, compared field by field by reference on each render: it is only read
 * on leaving, and comparing a long page's body through the schema costs more than a frame a keystroke.
 */
export const leaveState = <S extends Schema.Struct<Schema.Struct.Fields>>(state: S): S =>
	state.annotate({ toEquivalence: () => sameFields }) as unknown as S

/**
 * A mount that saves what's unsaved when the person leaves. Put it on an element around the fields,
 * and pass the page's state each render; `read` returns what to save, or null for nothing.
 */
export const SaveOnLeave = <S extends Schema.Struct<Schema.Struct.Fields>, P, R>(
	name: string,
	state: S,
	read: (node: HTMLElement, state: S["Type"]) => P | null,
	save: (pending: P) => Effect.Effect<void, never, R>,
) => {
	const mount = Mount.makeStream(name, { args: leaveState(state) }, (node: HTMLElement, first, changes) =>
		Stream.callback<never, never, R>(() =>
			Effect.gen(function* () {
				const context = yield* Effect.context<R>()
				let latest: S["Type"] = first
				yield* Effect.forkScoped(Stream.runForEach(changes, (next) => Effect.sync(() => {
					latest = next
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
	return (value: S["Type"]) => mount(value).pipe(Mount.map(() => Component.noop))
}
