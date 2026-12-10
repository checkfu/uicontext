import { describe, expect, it } from "vitest"
import { Breakdown, CyclePanel, CycleTimeline } from "../src/Cycles.ts"
import { type CycleEntry, cycleState, daysBetween, percentOf, shareOf, timelineOrder } from "../src/domain/Cycle.ts"
import { serverHtml, textOf } from "./kit-harness.ts"

// Cycles: their order down the timeline, where each sits against today, and the two views.

const now = "2026-12-10T15:00:00Z"
const cycles: ReadonlyArray<CycleEntry> = [
	{ id: "c13", number: 13, start: "2026-11-23", end: "2026-12-04", capacity: 20, totals: { scope: 18, started: 0, completed: 18 } },
	{ id: "c15", number: 15, name: "Holiday freeze", start: "2026-12-21", end: "2027-01-01", totals: { scope: 4, started: 0, completed: 0 } },
	{ id: "c14", number: 14, start: "2026-12-07", end: "2026-12-18", capacity: 20, totals: { scope: 24, started: 6, completed: 9 } },
]

describe("cycles", () => {
	it("reads newest first and knows which one runs today", () => {
		expect(timelineOrder(cycles).map((c) => c.id)).toEqual(["c15", "c14", "c13"])
		expect(cycles.map((c) => cycleState(c, now))).toEqual(["completed", "upcoming", "current"])
		expect(cycleState(cycles[2]!, "2026-12-18")).toBe("current")
		expect(daysBetween(now, "2026-12-21")).toBe(11)
		expect([shareOf(3, 0), percentOf(9, 24), percentOf(0, 0)]).toEqual([0, "38%", "0%"])
	})

	it("lists each with its state, its fill against capacity and its scope, and opens the running one", async () => {
		const html = await serverHtml((h) =>
			CycleTimeline(h, { label: "Cycles", cycles: timelineOrder(cycles), now, href: (c) => `/cycles/${c.id}`, detail: (_, state) => (state === "current" ? h.p.children("Burn-up here") : null) }),
		)
		const text = textOf(html)
		expect(text).toContain("Holiday freeze Upcoming 4 in scope")
		// over capacity reads 120%
		expect(text).toContain("Cycle 14 Current 120% of capacity 24 in scope Burn-up here")
		expect(text).toContain("Cycle 13 Done 90% of capacity 18 in scope")
		expect(html).toMatch(/aria-current="true"[^>]*data-cycle-state="current"/u)
		expect(html).toContain('href="/cycles/c14"')
		expect(html.match(/Burn-up here/gu)).toHaveLength(1)
	})

	it("shows a running cycle's progress and its breakdown", async () => {
		const html = await serverHtml((h) =>
			CyclePanel(h, {
				cycle: cycles[2]!,
				now,
				days: [{ date: "2026-12-07", scope: 20, completed: 2 }, { date: "2026-12-10", scope: 24, completed: 9 }],
				breakdowns: [
					{ id: "people", label: "People", rows: [{ id: "ines", label: "Ines Varga", mark: "IV", done: 5, total: 11 }] },
					{ id: "labels", label: "Labels", rows: [] },
				],
				breakdown: "people",
				onBreakdown: () => undefined as never,
			}),
		)
		const text = textOf(html)
		expect(text).toContain("Current")
		expect(text).toMatch(/Cycle 14 Progress/u)
		expect(text).toContain("Ines Varga 45% of 11")
		expect(html).toContain('role="tab"')
	})

	it("splits any body of work on its own, under the caller's title, and draws nothing with no split", async () => {
		const html = await serverHtml((h) =>
			Breakdown(h, { title: "Progress", headingLevel: 2, breakdowns: [{ id: "people", label: "People", rows: [{ id: "ines", label: "Ines Varga", done: 2, total: 4 }] }] }),
		)
		expect(html).toMatch(/<h2[^>]*>Progress<\/h2>/u)
		expect(textOf(html)).toContain("Ines Varga 50% of 4")
		// one split needs no tabs
		expect(html).not.toContain('role="tab"')
		expect(textOf(await serverHtml((h) => h.div.children("before", Breakdown(h, { breakdowns: [] }), "after")))).toBe("beforeafter")
	})

	it("plans an upcoming cycle instead: capacity, days to start and scope", async () => {
		const text = textOf(await serverHtml((h) => CyclePanel(h, { cycle: cycles[1]!, now, days: [] })))
		expect(text).toContain("Planning Capacity Not set Days to start 11 Scope 4")
		expect(text).not.toContain("Breakdown")
	})
})
