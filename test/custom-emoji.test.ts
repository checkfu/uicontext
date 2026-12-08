import { describe, expect, it } from "vitest"
import { customEmojiOf, customEmojiShown, splitCustomEmoji } from "../src/Emoji.core.ts"

const shipit = { name: "shipit", image: "/emoji/shipit" }
const party = { name: "party-parrot", image: "/emoji/party-parrot" }
const custom = [shipit, party]

describe("custom emoji", () => {
	it("finds a reaction's custom emoji by its :name:", () => {
		expect(customEmojiOf(":shipit:", custom)).toEqual(shipit)
		expect(customEmojiOf("shipit", custom)).toBeUndefined()
		expect(customEmojiOf(":nope:", custom)).toBeUndefined()
		expect(customEmojiOf("👍", custom)).toBeUndefined()
	})

	it("cuts text around the custom emoji it names, and leaves other :words: as text", () => {
		expect(splitCustomEmoji("ready :shipit: now", custom)).toEqual(["ready ", shipit, " now"])
		expect(splitCustomEmoji(":shipit::party-parrot:", custom)).toEqual([shipit, party])
		expect(splitCustomEmoji("at 10:30: :nope: :shipit:", custom)).toEqual(["at 10:30: :nope: ", shipit])
		expect(splitCustomEmoji("at 10:30:shipit:", custom)).toEqual(["at 10:30", shipit])
		expect(splitCustomEmoji("plain", custom)).toEqual(["plain"])
		expect(splitCustomEmoji("a :shipit:", [])).toEqual(["a :shipit:"])
	})

	it("offers every custom emoji with no query, and those whose names hold it", () => {
		expect(customEmojiShown("", custom)).toEqual(custom)
		expect(customEmojiShown(":par", custom)).toEqual([party])
		expect(customEmojiShown("SHIP", custom)).toEqual([shipit])
	})
})
