import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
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
