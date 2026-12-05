import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { SankeyChart, sankeyLayout } from "../src/charts/Sankey.ts"
import { Lightbox } from "../src/Lightbox.ts"
import { Poll, PollComposer, pollResults, timeLeft } from "../src/Poll.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

describe("sankey", () => {
	const nodes = [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "x", label: "X" }, { id: "y", label: "Y" }, { id: "z", label: "Z" }]
	const links = [
		{ from: "a", to: "x", value: 30 },
		{ from: "b", to: "x", value: 10 },
		{ from: "b", to: "y", value: 20 },
		{ from: "x", to: "z", value: 25 },
		{ from: "z", to: "a", value: 5 },
	]

	it("puts each node in the column of its longest way in, and leaves loops out", () => {
		const l = sankeyLayout(nodes, links)
		const col = Object.fromEntries(l.nodes.map((p) => [p.node.id, p.column]))
		expect(col).toEqual({ a: 0, b: 0, x: 1, y: 1, z: 2 })
		expect(l.links.length).toBe(4)
		expect(l.columns).toBe(3)
	})

	it("draws bands as wide at both ends, stacked inside their bars", () => {
		const l = sankeyLayout(nodes, links)
		for (const b of l.links) expect(b.sy1 - b.sy0).toBeCloseTo(b.ty1 - b.ty0, 9)
		const x = l.nodes.find((p) => p.node.id === "x")!
		const into = l.links.filter((b) => b.link.to === "x")
		expect(Math.min(...into.map((b) => b.ty0))).toBeCloseTo(x.y0, 9)
		expect(Math.max(...into.map((b) => b.ty1))).toBeCloseTo(x.y1, 9)
		expect(x.value).toBe(40)
		for (const p of l.nodes) expect(p.y0).toBeGreaterThanOrEqual(0)
	})

	it("draws a button per bar with its value", async () => {
		const html = await ssr(page((h) => SankeyChart(h, { props: { label: "Flows", nodes, links, locale: "en-US" } })), {})
		expect((html.match(/<button[^>]*type="button"[^>]*data-small-target/g) ?? []).length).toBe(5)
		expect(textOf(html)).toContain("Show as table")
	})
})

describe("lightbox", () => {
	it("draws a thumbnail button per picture, and a closed viewer", async () => {
		const html = await ssr(page((h) => Lightbox(h, {
			props: { label: "Photos", items: [{ id: "a", src: "a.png", alt: "A kitchen", width: 10, height: 10 }, { id: "b", src: "b.png", alt: "A garden", width: 10, height: 10 }] },
		})), {})
		expect(html).toContain("aria-label=\"A kitchen, open full size\"")
		expect(html).toContain("aria-haspopup=\"dialog\"")
	})
})

describe("poll", () => {
	const choices = [{ id: "a", label: "Noodles" }, { id: "b", label: "Tacos" }]

	it("works out shares and who leads", () => {
		expect(pollResults(choices, { a: 3, b: 1 }).map((r) => [r.share, r.leading])).toEqual([[0.75, true], [0.25, false]])
		expect(pollResults(choices, {}).every((r) => r.share === 0 && !r.leading)).toBe(true)
	})

	it("says how long is left", () => {
		const now = Date.parse("2026-03-12T10:00:00Z")
		expect(timeLeft("2026-03-12T10:30:00Z", now, "en")).toBe("Closes in 30 minutes")
		expect(timeLeft("2026-03-13T09:00:00Z", now, "en")).toBe("Closes in 23 hours")
		expect(timeLeft("2026-03-15T10:00:00Z", now, "en")).toBe("Closes in 3 days")
		expect(timeLeft("2026-03-12T09:00:00Z", now, "en")).toBe("Closed")
		expect(timeLeft(null, now)).toBeNull()
	})

	it("asks before you vote, and shows results after", async () => {
		const poll = { id: "p", question: "Lunch?", choices, multiple: false, anonymous: true, closesAt: null }
		const before = await ssr(page((h) => Poll(h, { props: { poll, counts: { a: 3, b: 1 }, voters: 4, mine: [], locale: "en-US" } })), {})
		expect(before).toContain("type=\"radio\"")
		expect(textOf(before)).toContain("4 votes · Anonymous")
		const after = await ssr(page((h) => Poll(h, { props: { poll, counts: { a: 3, b: 1 }, voters: 4, mine: ["a"], locale: "en-US" } })), {})
		expect(textOf(after)).toContain("75% · 3")
		expect(textOf(after)).toContain("your vote")
		expect(textOf(after)).toContain("Change vote")
	})

	it("starts a new poll with two empty choices", async () => {
		const html = await ssr(page((h) => PollComposer(h, { props: {} })), {})
		expect(html).toContain("aria-label=\"Choice 2\"")
		expect(textOf(html)).toContain("2 of 10")
	})
})
