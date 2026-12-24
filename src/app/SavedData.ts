import { QueryPersistence } from "effect/ui"
import { type Duration, Effect, Layer } from "effect"
import { KeyValueStore } from "effect/persistence"
import { SessionWatch } from "../Session.ts"

// Keeps loaded data in this browser between visits: a page opens with its last data, then refreshes.
// For an app with sign-in. Give it to `createApp`, and mark each query to keep with `persist: true`:
//
//   createApp({ auth: true, layer: savedData({ prefix: "invoices", maxAge: "7 days" }), … })
//
// The data belongs to one person. Nothing shows until the server says who is signed in; if that isn't
// the person it was saved for, it's cleared and the page reloads, which also drops what is in memory.
// Signing out clears it at once, and every other open tab reloads. The data sits unencrypted in
// localStorage, so don't mark a query whose answer shouldn't be on the device.
//
// Read those queries inside `page` or `shell`, which wait for sign-in.

export interface SavedDataOptions {
	/** names the app's keys in localStorage, which every app on the origin shares */
	readonly prefix: string
	/** how long data is kept after it was last saved */
	readonly maxAge: Duration.Input
	/** data saved under another version is dropped; change it when a query's answer means something new */
	readonly version?: string
}

export const savedData = (options: SavedDataOptions): Layer.Layer<never> =>
	Layer.unwrap(
		Effect.gen(function* () {
			const root = `saved/${encodeURIComponent(options.prefix)}/`
			const owner = `${root}person`
			let storage: Storage
			// whose data this page may hold. It never goes from one person to another: the page reloads instead
			let person: string | null
			try {
				storage = localStorage
				person = storage.getItem(owner)
			} catch {
				// storage is off: the app loads as it would without this
				return Layer.empty
			}
			const mine = () => `${root}${encodeURIComponent(person ?? "")}/`
			const clear = () => {
				for (const key of Object.keys(storage)) if (key.startsWith(root)) storage.removeItem(key)
			}

			const answered = (id: string | null) =>
				Effect.suspend(() => {
					if (person !== null && person !== id) {
						clear()
						location.reload()
						// the app never hears the answer, so nobody sees the last person's data
						return Effect.never
					}
					if (id === null || storage.getItem(owner) !== id) clear()
					if (id !== null) {
						person = id
						try {
							storage.setItem(owner, id)
						} catch {
							// storage is full: nothing is saved
						}
					}
					return Effect.void
				})

			// another tab signed out or changed person, now or while this page was in the back/forward cache
			const follow = (now: string | null) => {
				if (person !== null && now !== person) location.reload()
			}
			const listening = new AbortController()
			addEventListener("storage", ({ key, newValue }) => (key === owner || key === null) && follow(newValue), listening)
			addEventListener("pageshow", ({ persisted }) => persisted && follow(storage.getItem(owner)), listening)
			yield* Effect.addFinalizer(() => Effect.sync(() => listening.abort()))

			const store = Layer.effect(
				KeyValueStore.KeyValueStore,
				Effect.map(KeyValueStore.KeyValueStore, (all) =>
					KeyValueStore.make({
						...all,
						keys: Effect.map(all.keys, (keys) => keys.filter((key) => key.startsWith(mine())).map((key) => key.slice(mine().length))),
						get: (key) => all.get(mine() + key),
						remove: (key) => all.remove(mine() + key),
						// a late save, after a sign-out here or in another tab, is dropped
						set: (key, value) => Effect.suspend(() => (person !== null && storage.getItem(owner) === person ? all.set(mine() + key, value) : Effect.void)),
					}),
				),
			).pipe(Layer.provide(KeyValueStore.layerStorage(() => storage)))

			return Layer.merge(
				Layer.succeed(SessionWatch, { answered, signingOut: Effect.sync(clear) }),
				QueryPersistence.layerKvs({ prefix: "query", maxAge: options.maxAge, version: options.version }).pipe(Layer.provide(store)),
			)
		}),
	)
