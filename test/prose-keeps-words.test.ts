import { CitedProse } from "../src/Cite.ts"
import { Prose } from "../src/Prose.ts"
import { afterAll, afterEach, describe, expect, it, vi } from "vitest"
import { serverHtml, textOf } from "./kit-harness.ts"

// What a person or an agent wrote keeps every word, whatever Markdown makes of it. Words shaped like
// the parser's own directives (a time before a bracket, `:::note`) once drew as nothing, and one
// tag or link in a message once turned all of it plain, its Markdown marks included.

/** What a reader sees, with the angle brackets of words such as `Promise<void>` back. */
const words = (html: string) => textOf(html).replaceAll("&lt;", "<").replaceAll("&gt;", ">")

const written = (text: string) => serverHtml((h) => Prose(h, text))
/** A link Markdown refuses the target of: it keeps its words, and is never a link. */
const refusedLink = "[here](javascript:alert(1))"

// An island with no view draws nothing, and says so once per name: nothing a person writes should
// become one, so every render here is read with that warning collected and none expected.
const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
afterEach(() => {
	const messages = warn.mock.calls.map((call) => String(call[0]))
	warn.mockClear()
	expect(messages.filter((message) => message.includes("No island view registered"))).toEqual([])
})
afterAll(() => {
	vi.restoreAllMocks()
})

describe("what was written", () => {
	it.each([
		["a time before a bracket", "Standup is at 10:30[am] today"],
		["a key named like a directive", "Press :Kbd[Ctrl+C] now"],
	])("keeps the words of %s", async (_case, text) => {
		expect(words(await written(text))).toBe(text)
	})

	it("keeps the words of a block of colons", async () => {
		expect(words(await written(":::note\ninside\n:::"))).toBe(":::note inside :::")
	})

	it("keeps the words of a line of two colons", async () => {
		const read = words(await written("::Chart\n\nafter"))
		expect(read).toContain("::Chart")
		expect(read).toContain("after")
	})

	it.each([
		["a type in angle brackets", "Use Promise<void> in **TS**", "Use Promise<void> in TS", "<strong>TS</strong>"],
		[
			"a reference link",
			"See [docs][1] and **this**\n\n[1]: https://example.com",
			"See [docs][1] and this [1]: https://example.com",
			"<strong>this</strong>",
		],
	])("draws the Markdown around %s", async (_case, text, read, marked) => {
		const html = await written(text)
		expect(words(html)).toBe(read)
		expect(html).toContain(marked)
	})

	it("keeps an HTML line break in a table cell as words, and still draws the table", async () => {
		const html = await written("| a | b |\n| - | - |\n| x<br>y | z |")
		expect(html).toMatch(/<table/u)
		expect(words(html)).toContain("x<br>y")
		expect(html).not.toContain("<br")
	})

	it("keeps the words of a link to a refused scheme, with no link, and draws the Markdown around it", async () => {
		const html = await written(`Click ${refusedLink} and **stay**`)
		expect(words(html)).toBe("Click here and stay")
		expect(html).not.toContain("<a ")
		expect(html).not.toContain("javascript")
		expect(html).toContain("<strong>stay</strong>")
	})

	it("keeps the description of an image to a refused scheme, with no image", async () => {
		const html = await written("Before ![a chart](data:image/png;base64,AAAA) after")
		expect(words(html)).toBe("Before a chart after")
		expect(html).not.toContain("<img")
	})

	it("leaves such a link alone inside code, where it is what was written", async () => {
		const html = await written(`Not \`${refusedLink}\`:\n\n\`\`\`md\n${refusedLink}\n\`\`\`\n\n![gone](data:x) <b>`)
		// the span in the paragraph, and the block's own code
		expect([...html.matchAll(/<code[^>]*>([^<]*)<\/code>/gu)].map((match) => match[1])).toEqual([refusedLink, refusedLink])
		expect(words(html)).toContain("gone <b>")
		expect(html).not.toContain("<a ")
		expect(html).not.toContain("<img")
		expect(html).not.toMatch(/<b[\s>]/u)
	})

	it("leaves it alone in a fence still open, as while an answer streams", async () => {
		const html = await written(`\`\`\`md\n${refusedLink}`)
		expect(html.match(/<pre[^>]*><code[^>]*>([^<]*)<\/code><\/pre>/u)?.[1]).toBe(refusedLink)
		expect(html).not.toContain("<a ")
	})
})

describe("CitedProse", () => {
	const citations = [{ id: "s1", label: "1", title: "Q3 forecast" }]

	it("keeps the words of a time before a bracket beside its chip", async () => {
		const html = await serverHtml((h) => CitedProse(h, "Standup at 10:30[am] [1]", citations))
		expect(words(html)).toContain("Standup at 10:30[am] ")
		expect(html).toContain('aria-label="Source 1: Q3 forecast"')
	})

	it("draws the Markdown around its chips in a message with raw HTML, which stays words", async () => {
		const html = await serverHtml((h) => CitedProse(h, "From **the bot** <i>today</i> [1]", citations))
		expect(words(html)).toContain("From the bot <i>today</i> ")
		expect(html).toContain("<strong>the bot</strong>")
		expect(html).toContain('aria-label="Source 1: Q3 forecast"')
		expect(html).not.toMatch(/<i[\s>]/u)
	})
})
