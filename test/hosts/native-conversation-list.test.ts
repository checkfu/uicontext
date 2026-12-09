import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { ConversationList, ConversationListEvents } from "../../src/native/ConversationList.ts"
import { role, run } from "./native.ts"

// Past chats on a phone: pinned first, then date headings, with rename, pin and delete from a row's actions.

const press = { x: 0, y: 0 }

const props = {
	now: "2026-12-09T12:00:00Z",
	timeZone: "UTC",
	current: "c2",
	share: false,
	conversations: [
		{ id: "c1", title: "How do I file an expense?", updatedAt: "2026-12-02T09:00:00Z", pinned: true },
		{ id: "c2", title: "Who is on call this week?", updatedAt: "2026-12-09T10:00:00Z" },
		{ id: "c3", title: "What changed in the handbook?", updatedAt: "2026-11-20T16:00:00Z" },
	],
}

describe("conversation list on native", () => {
	it("shows pinned chats first, then date headings, and opens a chat on a tap", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ConversationList, props)
				yield* play.expect(Locator.text("Pinned")).toExist()
				yield* play.expect(Locator.text("Today")).toExist()
				yield* play.expect(Locator.text("Previous 30 days")).toExist()
				yield* play.fire(role("button", { name: "Who is on call this week?" }), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(ConversationListEvents.RequestedOpen({ id: "c2" }))
			}),
		))

	it("renames, unpins and deletes from a row's actions", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ConversationList, props)
				yield* play.fire(role("button", { name: "Options for Who is on call this week?" }), "press", press)
				yield* play.expect(role("menuitem", { name: "Share" })).toBeAbsent()
				yield* play.fire(role("menuitem", { name: "Rename" }), "press", press)
				yield* play.fire(Locator.testId("conversation-title"), "input", { value: "On call" })
				yield* play.fire(role("button", { name: "Save" }), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(ConversationListEvents.RequestedRename({ id: "c2", title: "On call" }))
				yield* play.fire(role("button", { name: "Options for How do I file an expense?" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Unpin" }), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(ConversationListEvents.RequestedPin({ id: "c1", pinned: false }))
				yield* play.fire(role("button", { name: "Options for What changed in the handbook?" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Delete" }), "press", press)
				yield* play.fire(role("button", { name: "Delete chat" }), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(ConversationListEvents.RequestedDelete({ id: "c3" }))
			}),
		))

	it("searches past six chats, and says when none match", () =>
		run(
			Effect.gen(function* () {
				const many = Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, title: `Question ${i}`, updatedAt: "2026-12-09T10:00:00Z" }))
				const play = yield* Play.make(ConversationList, { ...props, conversations: many })
				yield* play.fire(Locator.testId("conversation-search"), "input", { value: "zebra" })
				yield* play.expect(Locator.text("No chats match “zebra”.")).toExist()
			}),
		))
})
