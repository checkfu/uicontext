import { Command, Component } from "effect/ui"
import { Context, Effect, Layer, Option, Schema } from "effect"

// Kept Draft: words a person typed and not yet sent or saved, kept under a key the app names (the
// place and the person: "ada@acme.com:channel:c1"), so a reload brings them back, and they never
// show in another place or to another person. The composer keeps its draft with `draftKey`
// (./Composer.core.ts); another piece can with the two Commands here.
//
// Where drafts are kept is a `KeptDrafts` store. A host brings its own, or none: the browser's
// composer brings the tab's session storage (./Composer.ts), and a terminal or a phone none, so
// there nothing is kept and nothing fails. A test, or an app that keeps drafts elsewhere, provides
// a store above the piece, and the host's gives way to it:
//
//   MyPiece.pipe(Component.provide(memoryKeptDrafts()))
//   Composer.pipe(Component.provide(keptDraftsLayer(myStore)))
//
// Both are Commands, so a Story answers them by hand.

/** Where drafts are kept, by key, as the person typed them. */
export interface KeptDraftStore {
	/** The draft kept under `key`: null for none. */
	readonly read: (key: string) => Effect.Effect<string | null>
	/** Keeps `draft` under `key`, in place of what was there. */
	readonly keep: (key: string, draft: string) => Effect.Effect<void>
	/** Lets go of the draft under `key`. */
	readonly forget: (key: string) => Effect.Effect<void>
}

/** Where a piece keeps drafts. Where none is provided, nothing keeps them. */
export class KeptDrafts extends Context.Service<KeptDrafts, KeptDraftStore>()("uicontext/KeptDrafts") {}

/** A store of the app's own. */
export const keptDraftsLayer = (store: KeptDraftStore): Layer.Layer<KeptDrafts> => Layer.succeed(KeptDrafts, store)

/** Keeps drafts in memory: for tests, and a host with no storage of its own. Nothing outlives the process; `kept` is there to start with. */
export const memoryKeptDrafts = (kept: Readonly<Record<string, string>> = {}): Layer.Layer<KeptDrafts> =>
	Layer.sync(KeptDrafts, () => {
		const drafts = new Map(Object.entries(kept))
		return {
			read: (key) => Effect.sync(() => drafts.get(key) ?? null),
			keep: (key, draft) =>
				Effect.sync(() => {
					drafts.set(key, draft)
				}),
			forget: (key) =>
				Effect.sync(() => {
					drafts.delete(key)
				}),
		}
	})

/** The storage key a draft is kept under. */
const at = (key: string) => `uicontext:kept-draft:${key}`

/** What a kept draft is stored as: its words, read back through this schema or not at all. */
const KeptWords = /* @__PURE__ */ Schema.Struct({ text: Schema.String })
const decodeKept = /* @__PURE__ */ Schema.decodeUnknownOption(Schema.fromJsonString(KeptWords))
const encodeKept = /* @__PURE__ */ Schema.encodeSync(Schema.fromJsonString(KeptWords))

/**
 * Keeps drafts in a web `Storage`: a tab's session storage, so a reload brings a draft back and a
 * closed tab lets it go; or the browser's local storage, to keep it longer. A browser that refuses
 * its storage (private mode, a full quota) keeps nothing, and nothing fails.
 */
export const storageKeptDrafts = (storage: () => Storage | null | undefined): KeptDraftStore => {
	const safely = <A>(run: (storage: Storage) => A): A | undefined => {
		try {
			const found = storage()
			return found === null || found === undefined ? undefined : run(found)
		} catch {
			// nothing to keep it in
			return undefined
		}
	}
	return {
		read: (key) =>
			Effect.sync(() => {
				const stored = safely((s) => s.getItem(at(key)))
				return stored === undefined || stored === null ? null : Option.match(decodeKept(stored), { onNone: () => null, onSome: (kept) => kept.text })
			}),
		keep: (key, draft) =>
			Effect.sync(() => {
				safely((s) => s.setItem(at(key), encodeKept({ text: draft })))
			}),
		forget: (key) =>
			Effect.sync(() => {
				safely((s) => s.removeItem(at(key)))
			}),
	}
}

/** The host's own store, unless a component above provides another (a test's, an app's). */
export const hostKeptDrafts = (host: () => KeptDraftStore): Layer.Layer<KeptDrafts> =>
	Layer.effect(
		KeptDrafts,
		Effect.map(Effect.serviceOption(KeptDrafts), (above): KeptDraftStore => Option.getOrElse(above, host)),
	)

/** How long words rest before they are kept: one write when the typing pauses, not one a letter. */
const RESTS = "300 millis"

/** The drafts kept where this runs, or null where no store is provided. */
const store = (): Effect.Effect<KeptDraftStore | null> =>
	Effect.map(Effect.serviceOption(KeptDrafts), (above): KeptDraftStore | null => Option.getOrElse(above, () => null))

/** The draft kept under `key`: null for none, and where nothing keeps drafts. Map it to a message with `Command.map`. */
export const ReadKeptDraft = /* @__PURE__ */ Command.make("uicontext/KeptDraft/Read", { args: { key: Schema.String }, mode: "switch", group: ["key"] }, ({ key }) =>
	Effect.flatMap(store(), (drafts) => (drafts === null ? Effect.succeed(null) : drafts.read(key))))

/**
 * Keeps `text` under `key` once the words rest; no words lets the draft go at once (sent, saved or
 * discarded). The latest words for a key replace the ones still waiting; other keys' are left alone.
 */
export const KeepKeptDraft = /* @__PURE__ */ Command.make(
	"uicontext/KeptDraft/Keep",
	{ args: { key: Schema.String, text: Schema.String }, mode: "switch", group: ["key"] },
	({ key, text }) =>
		Effect.flatMap(store(), (drafts) => {
			if (drafts === null) return Effect.void
			const blank = text.trim() === ""
			return Effect.andThen(blank ? Effect.void : Effect.sleep(RESTS), blank ? drafts.forget(key) : drafts.keep(key, text))
		}).pipe(Effect.as(Component.noop)),
)
