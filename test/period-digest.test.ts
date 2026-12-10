import { describe, expect, it } from "vitest"
import { type DigestRecord, digestOf, isLatest, shiftPeriod, weekOf } from "../src/domain/PeriodDigest.ts"

const now = "2026-12-10T15:00:00Z"
const week = { start: "2026-12-07", end: "2026-12-13" }
const records: ReadonlyArray<DigestRecord> = [
	{ id: "seals", title: "Swap the proofer seals", state: "done", createdAt: "2026-12-01T08:00:00Z", startedAt: "2026-12-07T07:00:00Z", doneAt: "2026-12-08T11:00:00Z" },
	{ id: "stollen", title: "Holiday stollen order", state: "done", createdAt: "2026-12-07T10:00:00Z", doneAt: "2026-12-09T16:00:00Z" },
	{ id: "rye", title: "Rye flour switch", state: "done", doneAt: "2026-12-03T14:00:00Z" },
	{ id: "train", title: "Train weekend bakers", state: "started", startedAt: "2026-12-08T09:00:00Z" },
	{ id: "route", title: "North cafe route", state: "started", startedAt: "2026-11-24T09:00:00Z" },
	{ id: "fridge", title: "Walk-in fridge runs warm", state: "open", urgent: true, createdAt: "2026-12-09T22:40:00Z" },
	{ id: "oven", title: "Rewire the oven room", state: "started", urgent: true, startedAt: "2026-10-01T09:00:00Z" },
	{ id: "menu", title: "Winter menu cards", state: "dropped", createdAt: "2026-12-10T08:00:00Z" },
]

describe("period digest", () => {
	it("finds the week holding a moment, from Monday or Sunday", () => {
		expect(weekOf(now)).toEqual(week)
		expect(weekOf("2026-12-07T00:00:00Z")).toEqual(week)
		expect(weekOf("2026-12-13T23:59:00Z")).toEqual(week)
		expect(weekOf(now, 0)).toEqual({ start: "2026-12-06", end: "2026-12-12" })
	})

	it("steps by the period's own length, and knows the latest", () => {
		expect(shiftPeriod(week, -1)).toEqual({ start: "2026-11-30", end: "2026-12-06" })
		expect(shiftPeriod({ start: "2026-12-01", end: "2026-12-31" }, 1)).toEqual({ start: "2027-01-01", end: "2027-01-31" })
		expect(isLatest(week, now)).toBe(true)
		expect(isLatest(shiftPeriod(week, -1), now)).toBe(false)
	})

	it("sorts the week's records into shipped, in flight and filed, newest first", () => {
		const digest = digestOf(records, week, now)
		expect(digest.shipped.map((r) => r.id)).toEqual(["stollen", "seals"])
		expect(digest.inFlight.map((r) => r.id)).toEqual(["train"])
		expect(digest.filed.map((r) => r.id)).toEqual(["menu", "fridge", "stollen"])
		expect(digest.open).toBe(4)
		expect(digest.going).toBe(true)
	})

	it("calls out urgent work first, then work started long ago and not done, each once", () => {
		expect(digestOf(records, week, now).attention).toEqual([
			{ record: records[5], reason: "urgent" },
			{ record: records[6], reason: "urgent" },
			{ record: records[4], reason: "stuck", days: 16 },
		])
		expect(digestOf(records, week, now, { staleDays: 30 }).attention.map((a) => a.reason)).toEqual(["urgent", "urgent"])
	})

	it("counts a past week's stuck days to its end", () => {
		const digest = digestOf(records, shiftPeriod(week, -1), now)
		expect(digest.going).toBe(false)
		expect(digest.shipped.map((r) => r.id)).toEqual(["rye"])
		expect(digest.attention.find((a) => a.reason === "stuck")?.days).toBe(12)
	})
})
