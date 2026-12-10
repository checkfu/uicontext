import { describe, expect, it } from "vitest"
import { daysToDone, medianOf, type PaceRecord, paceOf, spanOf } from "../src/domain/TeamPace.ts"

const now = "2026-12-10T15:00:00Z"
const ines = { id: "ines", name: "Ines Varga" }
const jun = { id: "jun", name: "Jun Abe" }
const records: ReadonlyArray<PaceRecord> = [
	{ id: "a", state: "done", size: 3, owner: ines, startedAt: "2026-12-08T09:00:00Z", doneAt: "2026-12-09T15:00:00Z" },
	{ id: "b", state: "done", size: 2, owner: jun, startedAt: "2026-12-01T09:00:00Z", doneAt: "2026-12-02T03:00:00Z" },
	{ id: "c", state: "done", owner: jun, doneAt: "2026-12-04T10:00:00Z" },
	{ id: "d", state: "done", size: 5, startedAt: "2026-09-01T09:00:00Z", doneAt: "2026-09-11T09:00:00Z" },
	{ id: "e", state: "started", size: 2, owner: ines, startedAt: "2026-12-09T09:00:00Z" },
	{ id: "f", state: "open", size: 8, owner: jun },
	{ id: "g", state: "open" },
	{ id: "h", state: "dropped", size: 13, owner: ines },
]

describe("team pace", () => {
	it("takes the median and the days from started to done", () => {
		expect(medianOf([])).toBeNull()
		expect(medianOf([3, 1, 2])).toBe(2)
		expect(medianOf([4, 1, 2, 3])).toBe(2.5)
		expect(daysToDone({ startedAt: "2026-11-02T10:00:00Z", doneAt: "2026-11-04T16:00:00Z" })).toBe(2.3)
		expect(daysToDone({ doneAt: "2026-11-04T16:00:00Z" })).toBeNull()
		expect([0.5, 1, 2.9, 3, 7, 30].map(spanOf)).toEqual(["day", "days", "days", "week", "longer", "longer"])
	})

	it("adds up weeks that end today, oldest first, sizing a record 1 when it has no size", () => {
		const pace = paceOf(records, now)
		expect(pace.weeks).toHaveLength(6)
		expect(pace.weeks.at(-1)).toEqual({ start: "2026-12-04", end: "2026-12-10", size: 4, count: 2 })
		expect(pace.weeks.at(-2)).toEqual({ start: "2026-11-27", end: "2026-12-03", size: 2, count: 1 })
		expect(pace.weeks[0]!.start).toBe("2026-10-30")
		expect(paceOf(records, now, { weeks: 2 }).weeks).toHaveLength(2)
	})

	it("reads cycle time from what closed in the weeks shown, and the weeks before", () => {
		const pace = paceOf(records, now, { weeks: 2 })
		expect(pace.cycleTime).toBe(1.05)
		expect(pace.spans).toEqual([{ span: "day", count: 1 }, { span: "days", count: 1 }, { span: "week", count: 0 }, { span: "longer", count: 0 }])
		expect(pace.cycleTimeBefore).toBeNull()
		expect(paceOf(records, now, { weeks: 8 }).cycleTimeBefore).toBe(10)
	})

	it("puts open work on its owner, largest first, with no one's work among them", () => {
		const pace = paceOf(records, now)
		expect(pace.open).toBe(3)
		expect(pace.workload).toEqual([
			{ id: "jun", name: "Jun Abe", size: 8, count: 1, started: 0 },
			{ id: "ines", name: "Ines Varga", size: 2, count: 1, started: 1 },
			{ id: null, name: null, size: 1, count: 1, started: 0 },
		])
	})
})
