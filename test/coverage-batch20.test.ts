import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Histogram, histogramBins, quantile } from "../src/charts/Histogram.ts"
import { ImageCompare } from "../src/ImageCompare.ts"
import { chapterAt, cueAt, VideoPlayer } from "../src/VideoPlayer.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

describe("histogram", () => {
	it("bins on a round step and counts every value once", () => {
		const values = [1, 3, 7, 12, 18, 19, 24, 33, 47]
		const bins = histogramBins(values, { bins: 5 })
		expect(bins.map((b) => [b.x0, b.x1])).toEqual([[0, 10], [10, 20], [20, 30], [30, 40], [40, 50]])
		expect(bins.map((b) => b.count)).toEqual([3, 3, 1, 1, 1])
		expect(bins.reduce((n, b) => n + b.count, 0)).toBe(values.length)
	})

	it("keeps a set domain and puts the top value in the last bin", () => {
		const bins = histogramBins([0, 50, 100, 140], { bins: 4, domain: [0, 100] })
		expect(bins[0]!.x0).toBe(0)
		expect(bins.at(-1)!.x1).toBe(100)
		expect(bins.reduce((n, b) => n + b.count, 0)).toBe(3)
		expect(bins.at(-1)!.count).toBe(1)
	})

	it("finds quantiles between neighbours", () => {
		expect(quantile([4, 1, 3, 2], 0.5)).toBe(2.5)
		expect(quantile([10, 20], 0.95)).toBeCloseTo(19.5)
		expect(quantile([], 0.5)).toBeNull()
	})

	it("counts what's in range and draws the slider only with one", async () => {
		const props = { label: "Price", values: [5, 15, 25, 35], domain: [0, 40] as const, bins: 4, locale: "en-US" }
		const plain = await ssr(page((h) => Histogram(h, { props })), {})
		expect(textOf(plain)).toContain("4 values")
		expect(plain).not.toContain("role=\"slider\"")
		const ranged = await ssr(page((h) => Histogram(h, { props: { ...props, range: [10, 30] as const } })), {})
		expect(textOf(ranged)).toContain("2 of 4 values in range")
		expect(textOf(ranged)).toContain("Reset range")
	})
})

describe("image compare", () => {
	it("draws both pictures and a slider at the start", async () => {
		const html = await ssr(page((h) => ImageCompare(h, { props: { label: "Kitchen", before: { src: "a.png", alt: "Old" }, after: { src: "b.png", alt: "New" }, width: 4, height: 3, start: 30 } })), {})
		expect(html).toContain("role=\"slider\"")
		expect(html).toContain("aria-valuenow=\"30\"")
		expect(html).toContain("alt=\"Old\"")
		expect(html).toContain("alt=\"New\"")
	})
})

describe("video player", () => {
	const chapters = [{ start: 0, label: "Intro" }, { start: 10, label: "Setup" }, { start: 30, label: "Wrap up" }]

	it("finds the chapter and caption at a time", () => {
		expect(chapterAt(chapters, 0)).toBe(0)
		expect(chapterAt(chapters, 29.9)).toBe(1)
		expect(chapterAt(chapters, 31)).toBe(2)
		expect(chapterAt([{ start: 5, label: "Late" }], 2)).toBe(-1)
		expect(cueAt([{ start: 1, end: 2, text: "Hi" }], 1.5)?.text).toBe("Hi")
		expect(cueAt([{ start: 1, end: 2, text: "Hi" }], 2)).toBeUndefined()
	})

	it("draws the controls and a chapter list", async () => {
		const html = await ssr(page((h) => VideoPlayer(h, { props: { label: "Tour", src: "t.mp4", width: 16, height: 9, chapters } })), {})
		expect(html).toContain("aria-label=\"Play\"")
		expect(html).toContain("aria-label=\"Position\"")
		expect(html).toContain("aria-label=\"Chapters\"")
		expect(textOf(html)).toContain("0:10 Setup")
		expect(html).not.toContain("aria-label=\"Captions\"")
	})
})
