import { Story } from "effect/ui/testing"
import { Effect, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { PublicLink, PublicLinkEvents, type PublicLinkProps } from "../src/PublicLink.ts"

// Public Link: make a link, or turn it off after asking; nothing changes while a request is on its way.

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

const off: PublicLinkProps = { id: "weekly", url: null, can: ["share"] }
const on: PublicLinkProps = { ...off, url: "https://example.com/p/7f3k" }

describe("PublicLink", () => {
	it("asks for a link while it's off", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(PublicLink, off)
				s.send({ _tag: "PressedMake" })
				expect(s.current.emitted).toEqual([PublicLinkEvents.RequestedLink({ id: "weekly" })])
				s.emitted(s.current.emitted[0]!)
			}),
		))

	it("turns a link off only after it's confirmed", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(PublicLink, on)
				s.send({ _tag: "PressedStop" })
				expect(s.model.confirming).toBe(true)
				expect(s.current.emitted).toEqual([])
				s.send({ _tag: "CancelledStop" })
				expect(s.model.confirming).toBe(false)
				s.send({ _tag: "PressedStop" }).send({ _tag: "ConfirmedStop" })
				expect(s.current.emitted).toEqual([PublicLinkEvents.RequestedStop({ id: "weekly" })])
				s.emitted(s.current.emitted[0]!)
			}),
		))

	it("changes nothing while a request is on its way, or without leave to share", () =>
		scoped(
			Effect.gen(function* () {
				const busy = yield* Story.make(PublicLink, { ...off, pending: "make" })
				busy.send({ _tag: "PressedMake" })
				expect(busy.current.emitted).toEqual([])
				const reader = yield* Story.make(PublicLink, { ...on, can: [] })
				reader.send({ _tag: "PressedStop" })
				expect(reader.model.confirming).toBe(false)
			}),
		))

	it("asks search engines in or out only for a link on the web that offers it", () =>
		scoped(
			Effect.gen(function* () {
				const web = yield* Story.make(PublicLink, { ...on, indexing: false })
				web.send({ _tag: "ToggledIndexing", indexing: false })
				expect(web.current.emitted).toEqual([])
				web.send({ _tag: "ToggledIndexing", indexing: true })
				expect(web.current.emitted).toEqual([PublicLinkEvents.RequestedIndexing({ id: "weekly", indexing: true })])
				web.emitted(web.current.emitted[0]!)
				const plain = yield* Story.make(PublicLink, on)
				plain.send({ _tag: "ToggledIndexing", indexing: true })
				expect(plain.current.emitted).toEqual([])
			}),
		))
})
