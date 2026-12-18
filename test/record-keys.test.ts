import { describe, expect, it } from "vitest"
import { collectionIntent, someoneElses } from "../src/RecordKeys.ts"

// A record view answers the keys it names and leaves the rest for the page and the browser. A
// letter held with Ctrl or Meta is the view's only when the view names it: k is "previous record",
// but Mod+K opens the page's command menu.

describe("someoneElses", () => {
	it("leaves a letter held with Ctrl or Meta to the page, unless the view names it", () => {
		const own = ["a"]
		expect(someoneElses({ key: "k", ctrl: false, meta: true }, own)).toBe(true)
		expect(someoneElses({ key: "K", ctrl: true, meta: false }, own)).toBe(true)
		expect(someoneElses({ key: "a", ctrl: true, meta: false }, own)).toBe(false)
	})

	it("never judges a plain letter or a named key, whatever the modifiers", () => {
		const own: ReadonlyArray<string> = []
		expect(someoneElses({ key: "k", ctrl: false, meta: false }, own)).toBe(false)
		expect(someoneElses({ key: "ArrowDown", ctrl: true, meta: false }, own)).toBe(false)
		expect(someoneElses({ key: "Enter", ctrl: false, meta: true }, own)).toBe(false)
	})

	it("agrees with collectionIntent: a modified letter is no collection key", () => {
		expect(collectionIntent({ key: "k", shift: false, alt: false, mod: true })).toBeNull()
		expect(collectionIntent({ key: "k", shift: false, alt: false, mod: false })).toEqual({ _tag: "Move", by: -1, extend: false })
	})
})
