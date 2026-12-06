import { describe, expect, it } from "vitest"
import { CodeBlock, tokenize } from "../src/CodeBlock.ts"
import { meterLevel } from "../src/Meter.ts"
import { starWords } from "../src/Rating.ts"
import { AppBanners } from "../www/src/examples/banner/demo.ts"
import { SupportRating } from "../www/src/examples/rating/demo.ts"
import { ssr, textOf } from "./kit-harness.ts"

const kinds = (source: string, language: string) => tokenize(source, language).map((line) => line.filter((t) => t.text.trim() !== "").map((t) => `${t.kind}:${t.text}`))

describe("code block", () => {
	it("colors TypeScript: keywords, strings, calls, types, properties and comments", () => {
		expect(kinds(`const a = Effect.map(1, "x") // done`, "ts")).toEqual([
			["keyword:const", "plain:a", "plain:=", "type:Effect", "plain:.", "property:map", "plain:(", "number:1", "plain:,", 'string:"x"', "plain:)", "comment:// done"],
		])
	})

	it("tells a JSON key from a JSON value", () => {
		expect(kinds(`{ "seats": 48, "region": "eu" }`, "json")[0]).toEqual(['plain:{', 'property:"seats"', "plain::", "number:48", "plain:,", 'property:"region"', "plain::", 'string:"eu"', "plain:}"])
	})

	it("colors a command, its flags and a comment, per line", () => {
		expect(kinds("npx acme login --region eu # sign in\ncd app", "sh")).toEqual([
			["function:npx", "plain:acme", "plain:login", "property: --region", "plain:eu", "comment:# sign in"],
			["function:cd", "plain:app"],
		])
	})

	it("splits a comment that spans lines, and keeps blank lines", () => {
		const lines = tokenize("/* one\ntwo */\n\nx", "ts")
		expect(lines).toHaveLength(4)
		expect(lines[1]).toEqual([{ kind: "comment", text: "two */" }])
		expect(lines[2]).toEqual([])
	})

	it("numbers lines, marks the ones asked for, and folds a long file behind Show all", async () => {
		const code = Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join("\n")
		const html = await ssr(CodeBlock, { code, language: "text", filename: "notes.txt", lineNumbers: true, highlight: [2], fold: 10 })
		expect(html.match(/data-line=/g)).toHaveLength(10)
		expect(textOf(html)).toContain("Show all 40 lines")
		expect(html).toContain('dir="ltr"')
		// a short file doesn't fold
		expect(await ssr(CodeBlock, { code: "a\nb\nc", fold: 2 })).not.toContain("Show all")
	})
})

describe("meter", () => {
	it("turns amber at 80% and red at 95% by default, or where told", () => {
		expect(meterLevel(79, 100)).toBe("ok")
		expect(meterLevel(80, 100)).toBe("warn")
		expect(meterLevel(95, 100)).toBe("critical")
		expect(meterLevel(6, 10, 0.5, 0.9)).toBe("warn")
		expect(meterLevel(5, 0)).toBe("ok")
		expect(meterLevel(72, 100, 0.7, 0.5, true)).toBe("ok")
		expect(meterLevel(69, 100, 0.7, 0.5, true)).toBe("warn")
		expect(meterLevel(49, 100, 0.7, 0.5, true)).toBe("critical")
		expect(meterLevel(15, 100, undefined, undefined, true)).toBe("warn")
	})
})

describe("rating", () => {
	it("names each star in words", () => {
		expect(starWords(1)).toBe("1 star")
		expect(starWords(4)).toBe("4 stars")
	})

	it("renders a radio group named by its question", async () => {
		const html = await ssr(SupportRating, {})
		expect(html.match(/type="radio"/g)).toHaveLength(5)
		expect(html).toContain('aria-label="5 stars, Excellent"')
		expect(textOf(html)).toContain("How did Priya do?")
	})
})

describe("banner", () => {
	it("is a named region with its action and a dismiss only for news", async () => {
		const html = await ssr(AppBanners, {})
		expect(html.match(/aria-label="Announcement"/g)).toHaveLength(3)
		expect(html.match(/aria-label="Dismiss"/g)).toHaveLength(1)
		expect(textOf(html)).toContain("Choose a plan")
	})
})
