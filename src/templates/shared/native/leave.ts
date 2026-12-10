import { Component, Mount } from "effect/ui"
import { Effect, type Schema, Stream } from "effect"
import { leaveState } from "../leave.ts"

// The phone's save on leave: an autosave waits for a pause in the typing, so going Back inside that
// wait would drop what was typed last. Put the mount on a view around the fields and pass the screen's
// state each render; as the view goes, `read` says what's unsaved and `save` writes it. As on the web
// (../leave.ts), `save` mustn't wait for an answer the screen won't live to hear.

/** The mount itself: it follows the state it's given, and saves what's unsaved as it ends. */
export const leaveMount = <S extends Schema.Struct<Schema.Struct.Fields>, P, R>(
	name: string,
	state: S,
	read: (state: S["Type"]) => P | null,
	save: (pending: P) => Effect.Effect<void, never, R>,
) =>
	Mount.makeStream(name, { args: leaveState(state) }, (_node: unknown, first, changes) =>
		Stream.callback<never, never, R>(() =>
			Effect.gen(function* () {
				const context = yield* Effect.context<R>()
				let latest: S["Type"] = first
				yield* Effect.forkScoped(Stream.runForEach(changes, (next) => Effect.sync(() => {
					latest = next
				})))
				yield* Effect.addFinalizer(() => Effect.sync(() => {
					const pending = read(latest)
					if (pending !== null) Effect.runForkWith(context)(save(pending))
				}))
			}),
		),
	)

/** A mount that saves what's unsaved when the person leaves: pass the screen's state each render. */
export const SaveOnLeave = <S extends Schema.Struct<Schema.Struct.Fields>, P, R>(
	name: string,
	state: S,
	read: (state: S["Type"]) => P | null,
	save: (pending: P) => Effect.Effect<void, never, R>,
) => {
	const mount = leaveMount(name, state, read, save)
	return (value: S["Type"]) => mount(value).pipe(Mount.map(() => Component.noop))
}
