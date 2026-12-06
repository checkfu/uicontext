import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Cart } from "../src/Cart.ts"
import { RadarChart, radarPoint } from "../src/charts/Radar.ts"
import { dayTotals, entrySeconds, formatDuration, TimeTracker } from "../src/TimeTracker.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

describe("radar chart", () => {
	it("puts the first spoke at the top and goes clockwise", () => {
		const top = radarPoint(0, 4, 1, 1)
		expect(top.x).toBeCloseTo(200)
		expect(top.y).toBeCloseTo(60)
		const right = radarPoint(1, 4, 0.5, 1)
		expect(right.x).toBeCloseTo(270)
		expect(right.y).toBeCloseTo(200)
		expect(radarPoint(2, 4, 9, 3).y).toBeCloseTo(340)
	})

	it("draws a shape a series and a table toggle", async () => {
		const html = await ssr(page((h) => RadarChart(h, { props: { label: "Plans", axes: [{ id: "a", label: "Price" }, { id: "b", label: "Speed" }, { id: "c", label: "Storage" }], series: [{ id: "x", label: "Team", values: { a: 1, b: 2, c: 3 } }, { id: "y", label: "Scale", values: { a: 3, b: 3, c: 1 } }] } })), {})
		expect((html.match(/<polygon/g) ?? []).length).toBe(4 + 2)
		expect(textOf(html)).toContain("Show as table")
		expect(textOf(html)).toContain("Storage")
	})
})

describe("cart", () => {
	const lines = [
		{ id: "a", name: "Mug", quantity: 2, unitPrice: 1800 },
		{ id: "b", name: "Throw", quantity: 1, unitPrice: 8900, stock: 1 },
	]

	it("adds up, counts toward free shipping and caps at stock", async () => {
		const html = await ssr(page((h) => Cart(h, { props: { lines, currency: "USD", locale: "en-US", shipping: 695, freeShippingAt: 15000 } })), {})
		const text = textOf(html)
		expect(text).toContain("3 items")
		expect(text).toContain("Add $25.00 more for free shipping.")
		expect(text).toContain("$125.00")
		expect(text).toContain("$131.95")
		expect(text).toContain("Only 1 left")
		expect(text).toContain("Tax is worked out at checkout.")
	})

	it("ships free past the line, after the discount", async () => {
		const html = await ssr(page((h) => Cart(h, { props: { lines: [{ id: "a", name: "Lamp", quantity: 1, unitPrice: 16000 }], currency: "USD", locale: "en-US", shipping: 695, freeShippingAt: 15000, discount: { label: "SPRING15", amount: 2400 } } })), {})
		const text = textOf(html)
		expect(text).toContain("Add $14.00 more")
		expect(text).toContain("$6.95")
		expect(text).toContain("−$24.00")
	})

	it("says it's empty", async () => {
		const html = await ssr(page((h) => Cart(h, { props: { lines: [], currency: "USD", browseHref: "/shop" } })), {})
		expect(textOf(html)).toContain("Your cart is empty.")
		expect(html).toContain("href=\"/shop\"")
	})
})

describe("time tracker", () => {
	const now = Date.parse("2026-03-12T15:00:00Z")
	const entries = [
		{ id: "1", description: "Review", project: null, start: "2026-03-12T14:30:00Z", end: null },
		{ id: "2", description: "Standup", project: null, start: "2026-03-12T09:00:00Z", end: "2026-03-12T09:15:00Z" },
		{ id: "3", description: "Invoices", project: null, start: "2026-03-11T10:00:00Z", end: "2026-03-11T11:30:30Z" },
	]

	it("times entries and totals each day, newest first", () => {
		expect(entrySeconds(entries[0]!, now)).toBe(1800)
		expect(formatDuration(5430)).toBe("1:30:30")
		const days = dayTotals(entries, now, "UTC")
		expect(days.map((d) => [d.day, d.seconds])).toEqual([["2026-03-12", 1800 + 900], ["2026-03-11", 5430]])
	})

	it("shows Stop while one runs and lists the rest by day", async () => {
		const html = await ssr(page((h) => TimeTracker(h, { props: { entries, projects: [], timeZone: "UTC", locale: "en-US" } })), {})
		const text = textOf(html)
		expect(text).toContain("Stop")
		expect(text).toContain("Standup")
		expect(text).toContain("Invoices")
		expect(text).not.toContain("Nothing logged yet")
	})
})
