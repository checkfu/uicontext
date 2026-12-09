import { describe, expect, it } from "vitest"
import { languageOfPath, paintLine, tokenLines, tokenize } from "../src/domain/Syntax.ts"

describe("Syntax", () => {
	it("names a path's grammar, or none", () => {
		expect(languageOfPath("src/app.tsx")).toBe("ts")
		expect(languageOfPath("package.json")).toBe("json")
		expect(languageOfPath("scripts/dev.sh")).toBe("sh")
		expect(languageOfPath("README.md")).toBeNull()
		expect(languageOfPath("Makefile")).toBeNull()
	})

	it("colors a block comment across its lines", () => {
		const lines = tokenLines("/* one\ntwo */\nconst a = 1", "ts")
		expect(lines[1]).toEqual([{ kind: "comment", text: "two */" }])
		expect(lines[2]![0]).toEqual({ kind: "keyword", text: "const" })
		expect(tokenLines("/* one\ntwo */\nconst a = 1", "ts")).toBe(lines)
	})

	it("splits changed words at the tokens' edges, keeping each word's mark", () => {
		const tokens = tokenize("return total + tax", "ts")[0]!
		const runs = paintLine(tokens, [{ text: "return tot", mark: "equal" }, { text: "al + tax", mark: "insert" }])
		expect(runs[0]).toEqual([{ kind: "keyword", text: "return", mark: "equal" }, { kind: "plain", text: " ", mark: "equal" }, { kind: "plain", text: "tot", mark: "equal" }])
		expect(runs[1]!.map((r) => r.text).join("")).toBe("al + tax")
		expect(runs[1]!.every((r) => r.mark === "insert")).toBe(true)
		// pieces that don't spell the tokens come back plain
		expect(paintLine(tokens, [{ text: "other", mark: "equal" }])).toEqual([[{ kind: "plain", text: "other", mark: "equal" }]])
	})
})
