import { describe, expect, it } from "vitest"
import { findMatches, newestMatch, occurrences, plainText, stepMatch } from "../src/ChatFind.core.ts"

// Find in Chat's pure part: what a chat shows, where a search finds it, and the step between matches.

describe("find in chat", () => {
	it("searches the words a reader sees, not the Markdown marks", () => {
		expect(plainText("**build** passed, see [the log](https://ci.example/1)")).toBe("build passed, see the log")
		expect(occurrences("Sort, sorted, SORTING", "sort")).toBe(3)
		expect(findMatches([{ id: "a", text: "`**`" }], "**")).toEqual([])
	})

	it("lists every match in reading order, ignoring case, and none for blank words", () => {
		const parts = [{ id: "a", text: "Sort the rows" }, { id: "b", text: "No match" }, { id: "c", text: "sorted, then **sort** again" }]
		expect(findMatches(parts, " sort ")).toEqual([{ part: "a", nth: 0 }, { part: "c", nth: 0 }, { part: "c", nth: 1 }])
		expect(findMatches(parts, "   ")).toEqual([])
	})

	it("starts at the newest match and wraps both ways", () => {
		expect(newestMatch(3)).toBe(2)
		expect(newestMatch(0)).toBe(0)
		expect(stepMatch(2, 1, 3)).toBe(0)
		expect(stepMatch(0, -1, 3)).toBe(2)
		expect(stepMatch(0, 1, 0)).toBe(0)
	})
})
