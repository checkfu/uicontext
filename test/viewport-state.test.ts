import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { ConversationViewport, ConversationViewportEvents } from "../src/ConversationViewport.ts"

// What the viewport says about following, and what it offers before anything is loaded.

const jump = HtmlLocator.role("button", { name: "Jump to latest" })
const opened = { following: true, jump: 0, toUnread: 0, unreadAbove: false }
const behind = { ...opened, following: false }

describe("ConversationViewport's Following event", () => {
	it("says the reader stopped following, then followed again", () => {
		const s = Story.start(ConversationViewport, { label: "History" })
		s.send({ _tag: "FollowingChanged", following: false }).emitted(ConversationViewportEvents.Following({ following: false }))
		expect(s.model.following).toBe(false)
		s.send({ _tag: "FollowingChanged", following: true }).emitted(ConversationViewportEvents.Following({ following: true }))
		expect(s.model.following).toBe(true)
	})
})

describe("ConversationViewport's loading prop", () => {
	it("keeps Jump to latest hidden while nothing is loaded and the reader is behind", () => {
		HtmlScene.start(ConversationViewport, { label: "History", loading: true }).given(behind).expect(jump).toBeAbsent()
	})

	it("offers Jump to latest to a reader who is behind, once anything is loaded", () => {
		HtmlScene.start(ConversationViewport, { label: "History" }).given(behind).expect(jump).toExist()
	})

	it("keeps it hidden while nothing is loaded, though newer messages wait below", () => {
		HtmlScene.start(ConversationViewport, { label: "History", later: true, loading: true }).expect(jump).toBeAbsent()
	})
})
