import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { averageRetention, CohortTable, retention } from "../src/CohortTable.ts"
import { chainTo, OrgChart, reportsOf } from "../src/OrgChart.ts"
import { formatHours, parseHours, Timesheet, weekTotals } from "../src/Timesheet.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

describe("timesheet", () => {
	it("reads hours the ways people type them", () => {
		expect(parseHours("7.5")).toBe(7.5)
		expect(parseHours("7,5")).toBe(7.5)
		expect(parseHours("7:30")).toBe(7.5)
		expect(parseHours("90m")).toBe(1.5)
		expect(parseHours("1h 30m")).toBe(1.5)
		expect(parseHours("2h")).toBe(2)
		expect(parseHours("")).toBe(0)
		expect(parseHours("lunch")).toBeNull()
		expect(parseHours("7:75")).toBeNull()
	})

	it("writes hours as a clock or a number, and totals the week", () => {
		expect(formatHours(7.5)).toBe("7:30")
		expect(formatHours(3.25, "decimal", "en-US")).toBe("3.25")
		expect(formatHours(0)).toBe("")
		const t = weekTotals([{ id: "a", project: "web", hours: [4, 2] }, { id: "b", project: "admin", hours: [1, 0.5] }], [{ id: "web", name: "Web", billable: true }, { id: "admin", name: "Admin" }], 2)
		expect(t).toEqual({ byDay: [5, 2.5], week: 7.5, billable: 6 })
	})

	it("draws a field per project and day, with totals", async () => {
		const html = await ssr(page((h) => Timesheet(h, {
			props: { label: "Week", days: ["2026-03-02", "2026-03-03"], projects: [{ id: "web", name: "Website", billable: true }], value: [{ id: "w", project: "web", hours: [7.5, 1] }], target: 40, locale: "en-GB" },
		})), {})
		expect(html).toContain("aria-label=\"Website, Monday 2 March\"")
		expect(html).toContain("value=\"7:30\"")
		expect(textOf(html)).toContain("8:30 of 40:00")
		expect(textOf(html)).toContain("Submit week")
	})
})

describe("org chart", () => {
	const people = [
		{ id: "a", name: "Ada", title: "CEO", manager: null },
		{ id: "b", name: "Ben", title: "CTO", manager: "a" },
		{ id: "c", name: "Cy", title: "Engineer", manager: "b" },
		{ id: "d", name: "Di", title: "Engineer", manager: "b" },
		{ id: "e", name: "Ed", title: "Advisor", manager: "gone" },
	]

	it("finds reports and the chain of managers", () => {
		expect(reportsOf(people).get("b")?.map((p) => p.id)).toEqual(["c", "d"])
		expect(reportsOf(people).get(null)?.map((p) => p.id)).toEqual(["a", "e"])
		expect(chainTo(people, "c")).toEqual(["a", "b"])
		expect(chainTo(people, "a")).toEqual([])
	})

	it("opens to the depth given, as a tree", async () => {
		const html = await ssr(page((h) => OrgChart(h, { props: { label: "Co", people, depth: 2 } })), {})
		expect(html).toContain("role=\"tree\"")
		expect(html.match(/role="treeitem"/g)?.length).toBe(3)
		expect(html).toContain("aria-expanded=\"true\"")
		expect(textOf(html)).toContain("2 reports")
	})

	it("opens the way to the person it starts on", async () => {
		const html = await ssr(page((h) => OrgChart(h, { props: { label: "Co", people, depth: 0, value: "d" } })), {})
		expect(html.match(/role="treeitem"/g)?.length).toBe(5)
		expect(html).toMatch(/id="org-d"[^>]*aria-selected="true"/)
	})
})

describe("cohort table", () => {
	const cohorts = [
		{ id: "x", label: "Jan", size: 100, values: [100, 50, 40] },
		{ id: "y", label: "Feb", size: 300, values: [300, 120] },
	]

	it("works out shares and a weighted average", () => {
		expect(retention(cohorts[0]!)).toEqual([1, 0.5, 0.4])
		expect(averageRetention(cohorts)).toEqual([1, 170 / 400, 0.4])
	})

	it("draws a grid with a cell per period and an average row", async () => {
		const html = await ssr(page((h) => CohortTable(h, { props: { label: "Kept", cohorts, locale: "en-US" } })), {})
		expect(html).toContain("role=\"grid\"")
		expect(html.match(/role="gridcell"/g)?.length).toBe(9)
		expect(textOf(html)).toContain("43%")
		expect(html).toContain("Feb, Month 2, not yet")
	})
})
