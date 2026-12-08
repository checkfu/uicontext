import { Component } from "effect/ui"
import { Story } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { ConversationViewport, type ConversationViewportProps, ScrollToLatest } from "../../src/native/ConversationViewport.ts"
import { type Accepts, parity } from "./native.ts"

// A conversation's scroll on a phone follows new words while the reader is at the end, stops when
// they scroll back, and follows again when they jump, reach the end or send.

// a phone sizes the scroll by its screen and has no unread line or sticky header yet
parity<Accepts<ConversationViewportProps, { readonly label?: string; readonly latest?: string }>>(true)

const instant = ScrollToLatest.make({ animated: false })

describe("native conversation viewport", () => {
	it("follows at the end, stops when the reader scrolls back, and follows again", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ConversationViewport, { label: "Chat", latest: "t1" })
			s.send({ _tag: "GrewContent", content: 900 }).expectExact(instant).resolve(ScrollToLatest, Component.noop)
			// the reader scrolls up, away from the end: new words no longer move the view
			s.send({ _tag: "Scrolled", y: 100, viewport: 500, content: 900 })
			expect(s.model.following).toBe(false)
			s.send({ _tag: "GrewContent", content: 1200 }).expectExact()
			// near the end counts as at it
			s.send({ _tag: "Scrolled", y: 690, viewport: 500, content: 1200 })
			expect(s.model.following).toBe(true)
			s.send({ _tag: "Scrolled", y: 0, viewport: 500, content: 1200 })
			s.send({ _tag: "PressedJump" }).expectExact(ScrollToLatest.make({ animated: true })).resolve(ScrollToLatest, Component.noop)
			expect(s.model.following).toBe(true)
		}))))

	it("keeps following when a scroll reports the stream grew or the view shrank before it reached the end", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ConversationViewport, { latest: "t1" })
			s.send({ _tag: "GrewContent", content: 900 }).resolve(ScrollToLatest, Component.noop)
			s.send({ _tag: "Scrolled", y: 400, viewport: 500, content: 900 })
			s.send({ _tag: "GrewContent", content: 1300 }).resolve(ScrollToLatest, Component.noop)
			// the scroll from before the jump lands after the content grew: the reader didn't move
			s.send({ _tag: "Scrolled", y: 400, viewport: 500, content: 1300 }).expectExact(instant).resolve(ScrollToLatest, Component.noop)
			expect(s.model.following).toBe(true)
			// the keyboard rises: the view is shorter, and the end stays in sight
			s.send({ _tag: "Scrolled", y: 800, viewport: 500, content: 1300 })
			s.send({ _tag: "Scrolled", y: 800, viewport: 240, content: 1300 }).expectExact(instant).resolve(ScrollToLatest, Component.noop)
			expect(s.model.following).toBe(true)
			// moving up stops it
			s.send({ _tag: "Scrolled", y: 600, viewport: 240, content: 1300 })
			expect(s.model.following).toBe(false)
		}))))

	it("follows again when the reader sends", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ConversationViewport, { latest: "t1" })
			s.send({ _tag: "GrewContent", content: 900 }).resolve(ScrollToLatest, Component.noop)
			s.send({ _tag: "Scrolled", y: 0, viewport: 500, content: 900 })
			expect(s.model.following).toBe(false)
			s.props({ latest: "t2" })
			s.send({ _tag: "GrewContent", content: 1000 }).expectExact(instant).resolve(ScrollToLatest, Component.noop)
			expect(s.model.following).toBe(true)
		}))))
})
