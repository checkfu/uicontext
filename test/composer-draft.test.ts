import { describe, expect, it, layer } from "@effect/vitest"
import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Fiber, Layer, Schema, type Scope } from "effect"
import { TestClock } from "effect/testing"
import { refused } from "../src/domain/Outcome.ts"
import { only } from "../src/Emit.ts"
import { ComposerEvents, ComposerLogic, ComposerMessage, type ComposerModel } from "../src/Composer.core.ts"
import { Composer } from "../src/Composer.ts"
import { hostKeptDrafts, KeepKeptDraft, keptDraftsLayer, KeptDrafts, type KeptDraftStore, memoryKeptDrafts, ReadKeptDraft, storageKeptDrafts } from "../src/KeptDraft.ts"

// With `draftKey`, the composer keeps its own draft under that key, in a `KeptDrafts` store: about
// 300 ms after the typing rests, in place of what was kept, and a send lets it go at once. A composer
// drawn again under the same key starts with the draft, into an empty field only; one with words of
// its own keeps them. Reading and keeping are Commands, so a host that provides no store keeps
// nothing and fails nothing, and a Story answers them by hand.

const key = "ada@acme.com:channel:c1"
const place = { label: "Message the channel", draftKey: key }
const words = "quokka"
const wrote = (text: string) => ComposerMessage.UpdatedDraft({ text, caret: text.length })
const drafted = (text: string) => ComposerEvents.RequestedDraft({ text })
const send = () => ComposerMessage.SubmittedDraft()
const read = () => ReadKeptDraft.make({ key })
const keep = (text: string, under = key) => KeepKeptDraft.make({ key: under, text })
/** Ends the keeps still waiting, as the store would once the words rested. */
const rested = (s: Story.Steps<typeof ComposerLogic>) => {
	while (s.pending.length > 0) s.resolve(KeepKeptDraft, Component.noop)
}
const requestOf = (model: ComposerModel): string => {
	const outgoing = model.submission?.send
	if (outgoing?._tag !== "Sending") throw new Error(`nothing is on its way: ${JSON.stringify(outgoing)}`)
	return outgoing.request
}

describe("a draft kept under its key", () => {
	it("is read as the composer is drawn, and fills the field when there is one; none leaves it empty", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, place)
			s.expectExact(read())
			s.resolve(ReadKeptDraft, words)
			expect(s.model.draft).toBe(words)
			const none = yield* Story.make(ComposerLogic, place)
			none.resolve(ReadKeptDraft, null)
			expect(none.model.draft).toBe("")
		}))))

	it("gives way to words the app gives, and is read when they are empty or absent", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const own = yield* Story.make(ComposerLogic, { ...place, initialDraft: "the app's words" })
			own.expectNone()
			expect(own.model.draft).toBe("the app's words")
			const empty = yield* Story.make(ComposerLogic, { ...place, initialDraft: "" })
			empty.resolve(ReadKeptDraft, words)
			expect(empty.model.draft).toBe(words)
		}))))

	it("fills only a field nothing was typed in by the time it is read", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, place)
			s.send(wrote("typed first")).emitted(drafted("typed first"))
			s.resolve(ReadKeptDraft, words)
			expect(s.model.draft).toBe("typed first")
			// what was typed is what's kept
			s.expectExact(keep("typed first"))
			rested(s)
		}))))

	it("is kept once the words rest, the latest in place of the ones still waiting, and a send lets it go at once", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, place)
			s.resolve(ReadKeptDraft, null)
			s.send(wrote("quo")).emitted(drafted("quo")).expectExact(keep("quo"))
			// typing again replaces the keep still waiting: one write when the words rest, not one a letter
			s.send(wrote(words)).emitted(drafted(words)).expectExact(keep(words))
			expect(s.interrupted).toHaveLength(1)
			// sent: the draft is let go of before the keep still waiting is written
			s.send(send()).emitted(ComposerEvents.RequestedSend({ text: words, mode: null, queued: false }), drafted(""))
			s.expectExact(keep(""))
			rested(s)
		}))))

	it("keeps the words a refused send puts back, as it keeps those typed", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, { ...place, outcome: null })
			s.resolve(ReadKeptDraft, null)
			s.send(wrote(words)).emitted(drafted(words))
			s.send(send()).emitted(ComposerEvents.RequestedSend({ text: words, mode: null, queued: false, request: requestOf(s.model) }), drafted(""))
			s.send(ComposerMessage.SettledSubmission({ outcome: refused(requestOf(s.model), "The channel is archived.") })).emitted(drafted(words))
			s.expectExact(keep(words))
			rested(s)
		}))))

	it("is read and kept nowhere without a `draftKey`: the app keeps its own draft from `RequestedDraft`", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, { label: "Message the channel" })
			s.expectNone()
			s.send(wrote(words)).emitted(drafted(words)).expectNone()
			s.send(send()).emitted(ComposerEvents.RequestedSend({ text: words, mode: null, queued: false }), drafted(""))
			s.expectNone()
		}))))

	it("is read under a key that changes, into the empty field", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, place)
			s.resolve(ReadKeptDraft, null)
			s.props({ ...place, draftKey: "ada@acme.com:channel:c2" })
			s.expectExact(ReadKeptDraft.make({ key: "ada@acme.com:channel:c2" }))
			s.resolve(ReadKeptDraft, "for c2")
			expect(s.model.draft).toBe("for c2")
		}))))

	it("read under the old key, never fills the field of the new one, and isn't read at all into a field with words", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, place)
			// the first read is still on its way as the key changes
			s.props({ ...place, draftKey: "ada@acme.com:channel:c2" })
			s.expectExact(read(), ReadKeptDraft.make({ key: "ada@acme.com:channel:c2" }))
			s.resolve(ReadKeptDraft, "for c1")
			expect(s.model.draft).toBe("")
			s.resolve(ReadKeptDraft, "for c2")
			expect(s.model.draft).toBe("for c2")
			// words in the field: they stay, and a new key reads nothing
			s.send(wrote("typed")).emitted(drafted("typed"))
			s.props({ ...place, draftKey: "ada@acme.com:channel:c3" })
			s.expectExact(keep("typed", "ada@acme.com:channel:c2"))
			rested(s)
		}))))
})

/** A web `Storage`, as a browser has one: entries behind `getItem`, `setItem` and `removeItem`. */
class MemoryStorage implements Storage {
	readonly entries = new Map<string, string>()
	get length() {
		return this.entries.size
	}
	clear() {
		this.entries.clear()
	}
	key(index: number) {
		return [...this.entries.keys()][index] ?? null
	}
	getItem(name: string) {
		return this.entries.get(name) ?? null
	}
	setItem(name: string, value: string) {
		this.entries.set(name, value)
	}
	removeItem(name: string) {
		this.entries.delete(name)
	}
}

/** A store the test holds, as an app's might: its own, beside the Layers'. */
const storeOf = (): { readonly drafts: Map<string, string>; readonly store: KeptDraftStore } => {
	const drafts = new Map<string, string>()
	return {
		drafts,
		store: {
			read: (at) => Effect.sync(() => drafts.get(at) ?? null),
			keep: (at, draft) =>
				Effect.sync(() => {
					drafts.set(at, draft)
				}),
			forget: (at) =>
				Effect.sync(() => {
					drafts.delete(at)
				}),
		},
	}
}

describe("where drafts are kept", () => {
	it.effect("keep nothing where no store is provided, and fail nothing", () =>
		Effect.gen(function* () {
			expect(yield* ReadKeptDraft.make({ key }).effect).toBeNull()
			yield* KeepKeptDraft.make({ key, text: "" }).effect
			yield* KeepKeptDraft.make({ key, text: words }).effect
		}))

	layer(memoryKeptDrafts({ [key]: "kept before" }), { buildPerTest: true })("a store in memory", (it) => {
		it.effect("reads what's kept under a key, and null under another", () =>
			Effect.gen(function* () {
				expect(yield* ReadKeptDraft.make({ key }).effect).toBe("kept before")
				expect(yield* ReadKeptDraft.make({ key: "ada@acme.com:channel:c2" }).effect).toBeNull()
			}))

		it.effect("lets a blank draft go at once, and keeps words once they rest", () =>
			Effect.gen(function* () {
				const drafts = yield* KeptDrafts
				yield* KeepKeptDraft.make({ key, text: "  " }).effect
				expect(yield* drafts.read(key)).toBeNull()
				const keeping = yield* Effect.forkChild(KeepKeptDraft.make({ key, text: words }).effect)
				yield* Effect.yieldNow
				yield* TestClock.adjust("299 millis")
				expect(yield* drafts.read(key)).toBeNull()
				yield* TestClock.adjust("1 millis")
				yield* Fiber.join(keeping)
				expect(yield* drafts.read(key)).toBe(words)
			}))
	})

	it.effect("keeps a draft in a web Storage under its key, as words read back through a schema: anything else isn't one", () =>
		Effect.gen(function* () {
			const storage = new MemoryStorage()
			const store = storageKeptDrafts(() => storage)
			yield* store.keep(key, words)
			expect(storage.getItem(`uicontext:kept-draft:${key}`)).toBe(JSON.stringify({ text: words }))
			expect(yield* store.read(key)).toBe(words)
			expect(yield* store.read("ada@acme.com:channel:c2")).toBeNull()
			storage.setItem(`uicontext:kept-draft:${key}`, "{\"caret\":3}")
			expect(yield* store.read(key)).toBeNull()
			yield* store.keep(key, words)
			yield* store.forget(key)
			expect(yield* store.read(key)).toBeNull()
		}))

	it.effect("keeps nothing where the browser refuses its storage (none, one that can't be opened, one that's full), and fails nothing", () =>
		Effect.gen(function* () {
			const full = new MemoryStorage()
			full.setItem = () => {
				throw new Error("QuotaExceededError")
			}
			const none = storageKeptDrafts(() => null)
			const denied = storageKeptDrafts(() => {
				throw new Error("SecurityError")
			})
			for (const store of [none, denied, storageKeptDrafts(() => full)]) {
				yield* store.keep(key, words)
				expect(yield* store.read(key)).toBeNull()
				yield* store.forget(key)
			}
		}))

	it.effect("gives way to a store provided above, and is the host's own where none is", () =>
		Effect.gen(function* () {
			const mine = storeOf().store
			const theirs = storeOf().store
			const above = yield* KeptDrafts.pipe(Effect.provide(hostKeptDrafts(() => theirs).pipe(Layer.provide(keptDraftsLayer(mine)))))
			expect(above).toBe(mine)
			const own = yield* KeptDrafts.pipe(Effect.provide(hostKeptDrafts(() => theirs)))
			expect(own).toBe(theirs)
		}))
})

describe("a draft kept under its key, in the browser", () => {
	const Message = UiSchema.TaggedEnum({ Sent: { text: Schema.String }, Opened: { place: Schema.Literals(["general", "design"]) }, DrawnAgain: {} })

	/**
	 * A place that draws the composer under `draftKey`: another place opens under the same composer
	 * (the key changes), or the composer is drawn again (what a reload does). Beside it, one with
	 * words of its own, under the same key.
	 */
	const Stage = Html.component({
		name: "Stage",
		model: Schema.Struct({ place: Schema.Literals(["general", "design"]), drawn: Schema.Int, sent: Schema.Array(Schema.String) }),
		message: Message,
	}).make({
		init: () => ({ place: "general", drawn: 0, sent: [] }),
		update: {
			Sent: ($, { text }) => $.evolve({ sent: (all) => [...all, text] }),
			Opened: ($, { place }) => $.evolve({ place }),
			DrawnAgain: ($) => $.evolve({ drawn: (n) => n + 1 }),
		},
		view: (h, model) =>
			h.div.children(
				Composer(h, {
					key: `composer:${model.drawn}`,
					props: { label: "Message the channel", draftKey: `ada@acme.com:channel:${model.place}` },
					onEmit: only({ RequestedSend: ({ text }) => Message.Sent({ text }) }),
				}),
				Composer(h, {
					key: "own",
					props: { label: "Message the thread", draftKey: `ada@acme.com:channel:${model.place}`, initialDraft: "words of its own" },
					onEmit: only({ RequestedSend: () => undefined }),
				}),
				h.button.attrs({ type: "button" }).on("click", Message.Opened({ place: "design" })).children("Open #design"),
				h.button.attrs({ type: "button" }).on("click", Message.Opened({ place: "general" })).children("Open #general"),
				h.button.attrs({ type: "button" }).on("click", Message.DrawnAgain()).children("Draw again"),
				h.ol.attrs({ "aria-label": "Sent" }).children(...model.sent.map((text, i) => h.li.key(String(i)).children(text))),
			),
	})

	/** The core on a host of its own, which brings no store (as a terminal's or a phone's). */
	const Bare = Html.component(ComposerLogic).make({
		view: (h, model) =>
			h.input.attrs({ "aria-label": "Message" }).value(model.draft).on("input", ({ value }) => ComposerMessage.UpdatedDraft({ text: value, caret: value.length })),
	})

	/** The keys the stage's composers are under, by the place that's open. */
	const general = "ada@acme.com:channel:general"
	const design = "ada@acme.com:channel:design"
	const box = HtmlLocator.role("textbox", { name: "Message the channel" })
	const own = HtmlLocator.role("textbox", { name: "Message the thread" })
	const again = HtmlLocator.role("button", { name: "Draw again" })
	const open = (place: "general" | "design") => HtmlLocator.role("button", { name: `Open #${place}` })

	/** A Play on the test host for the life of the test. */
	const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | TestHost.TestHost>) =>
		Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

	it("is kept under the key once the typing rests; a composer drawn again under the key starts with it, one with words of its own keeps them, and a send lets it go", () =>
		run(Effect.gen(function* () {
			const { drafts, store } = storeOf()
			const page = yield* HtmlPlay.make(Stage, {}).pipe(Effect.provide(keptDraftsLayer(store)))
			// the browser's composer gives way to the store provided above it
			yield* page.type(box, "quokka!")
			yield* TestClock.adjust("299 millis")
			yield* page.expect(box).toHaveValue("quokka!")
			expect(drafts.get(general)).toBeUndefined()
			yield* TestClock.adjust("1 millis")
			yield* page.expect(box).toHaveValue("quokka!")
			expect(drafts.get(general)).toBe("quokka!")
			// drawn again, as a reload draws it: the field starts with the words; one with words of its own keeps them
			yield* page.click(again)
			yield* page.expect(box).toHaveValue("quokka!")
			yield* page.expect(own).toHaveValue("words of its own")
			// sent: let go
			yield* page.keydown(box, "Enter")
			yield* page.expect(HtmlLocator.role("listitem")).toHaveText("quokka!")
			yield* page.expect(box).toHaveValue("")
			expect(drafts.has(general)).toBe(false)
			yield* page.click(again)
			yield* page.expect(box).toHaveValue("")
		}).pipe(Effect.provide(TestClock.layer()))))

	it("is read under a key that changes, into the empty field; words in the field stay", () =>
		run(Effect.gen(function* () {
			const { drafts, store } = storeOf()
			// as an earlier visit left it
			drafts.set(design, "for design")
			const page = yield* HtmlPlay.make(Stage, {}).pipe(Effect.provide(keptDraftsLayer(store)))
			// the same composer, under another key: that key's draft comes back
			yield* page.click(open("design"))
			yield* page.expect(box).toHaveValue("for design")
			// words in the field stay when the key changes again
			yield* page.type(box, "for design, and more")
			yield* page.click(open("general"))
			yield* page.expect(box).toHaveValue("for design, and more")
			// typed again under general: kept there once it rests; what was typed under design is design's
			yield* page.type(box, "for design, and more!")
			yield* TestClock.adjust("300 millis")
			yield* page.expect(box).toHaveValue("for design, and more!")
			expect(drafts.get(general)).toBe("for design, and more!")
			expect(drafts.get(design)).toBe("for design, and more")
		}).pipe(Effect.provide(TestClock.layer()))))

	it("is kept nowhere where no store is provided, as on a terminal or a phone, and nothing fails", () =>
		run(Effect.gen(function* () {
			const field = HtmlLocator.role("textbox", { name: "Message" })
			const page = yield* HtmlPlay.make(Bare, place)
			yield* page.type(field, words)
			yield* TestClock.adjust("1 second")
			yield* page.expect(field).toHaveValue(words)
			// drawn again: nothing was kept
			const next = yield* HtmlPlay.make(Bare, place)
			yield* next.expect(field).toHaveValue("")
		}).pipe(Effect.provide(TestClock.layer()))))
})
