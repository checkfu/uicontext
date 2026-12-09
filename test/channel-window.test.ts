import { Html, HtmlServer } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Channel, type ChannelMessage } from "../src/Channel.ts"

// A history of thousands draws only its newest page, reaching back to the "New" line.

const messages = (n: number): ReadonlyArray<ChannelMessage> =>
	Array.from({ length: n }, (_, i) => ({
		id: `m${i}`,
		actor: { id: i % 2 === 0 ? "ada" : "alan", name: i % 2 === 0 ? "Ada" : "Alan", kind: "person" as const },
		at: new Date(Date.UTC(2026, 10, 1) + i * 60_000).toISOString(),
		body: `message ${i}.`,
	}))

const render = (lastRead?: string, focus?: string, count = 3000, thread = false) => {
	const Page = Html.component({ name: "ChannelWindowPage", model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => Channel(h, { props: { label: "#general", messages: messages(count), me: "ada", ...(lastRead === undefined ? {} : { lastRead }), ...(focus === undefined ? {} : { focus }), ...(thread ? { thread } : {}) }, onEmit: {} as never }),
	})
	return Effect.runPromise(HtmlServer.renderToHtml(Page, {})).then(({ html }) => html)
}

describe("channel window", () => {
	it("draws the newest page of a long history", async () => {
		const html = await render()
		expect(html).toContain("message 2999.")
		expect(html).toContain("message 2900.")
		expect(html).not.toContain("message 2899.")
		expect(html.match(/data-anchor/g)?.length).toBe(100)
	})

	it("reaches back to the first unread message", async () => {
		const html = await render("m2500")
		expect(html).toContain("message 2501.")
		expect(html).toContain("message 2491.")
		expect(html).not.toContain("message 2490.")
	})

	// 50,000 messages, a link to the 101st: it draws a page from just before it and the newest page, not 49,900 rows
	it("opens far back at a linked message with a page of it and the newest page, nothing between", async () => {
		const html = await render(undefined, "m100", 50_000)
		expect(html).toContain("message 90.")
		expect(html).toContain("message 189.")
		expect(html).not.toContain("message 190.")
		expect(html).not.toContain("message 49899.")
		expect(html).toContain("message 49999.")
		expect(html.match(/data-anchor/g)?.length).toBe(200)
	})

	it("opens far back at a New line the same way", async () => {
		const html = await render("m1000")
		expect(html).toContain("message 1001.")
		expect(html).not.toContain("message 990.")
		expect(html).not.toContain("message 1091.")
		expect(html).toContain("message 2999.")
		expect(html.match(/data-anchor/g)?.length).toBeLessThanOrEqual(200)
	})

	it("draws a 2,000-reply thread's parent and newest page of replies", async () => {
		const html = await render(undefined, undefined, 2001, true)
		expect(html).toContain("message 0.")
		expect(html).toContain("2,000 replies")
		expect(html).toContain("message 2000.")
		expect(html).toContain("message 1901.")
		expect(html).not.toContain("message 1900.")
		expect(html.match(/data-anchor/g)?.length).toBe(101)
	})
})
