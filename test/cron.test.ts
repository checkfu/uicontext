import { describe, expect, it } from "vitest"
import { cronGap, cronProblem, cronWords, nextCron, nextCrons, parseCron } from "../src/domain/Cron.ts"

const at = (iso: string) => Date.parse(iso)
const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString())

describe("Cron", () => {
	it("reads stars, steps, ranges and lists, with Sunday as 0 or 7", () => {
		expect(parseCron("*/15 9-17 * * 1-5")).not.toBeNull()
		expect(parseCron("0 0 1,15 * 7")!.weekdays.values.has(0)).toBe(true)
		for (const bad of ["", "0 9 * *", "60 * * * *", "* 24 * * *", "0 9 * * 8", "5-1 * * * *", "*/0 * * * *", "a * * * *", "1/2/3 * * * *"]) expect(parseCron(bad)).toBeNull()
	})

	it("finds the next minute strictly after a time, in UTC", () => {
		// Monday, Nov 30 2026, 13:45 UTC
		const now = at("2026-11-30T13:45:00.000Z")
		expect(iso(nextCron("0 9 * * 1-5", now))).toBe("2026-12-01T09:00:00.000Z")
		expect(iso(nextCron("45 13 * * *", now))).toBe("2026-12-01T13:45:00.000Z")
		expect(iso(nextCron("*/15 * * * *", now))).toBe("2026-11-30T14:00:00.000Z")
		expect(iso(nextCron("0 0 29 2 *", now))).toBe("2028-02-29T00:00:00.000Z")
		expect(nextCron("0 0 31 2 *", now)).toBeNull()
		expect(nextCrons("0 9 * * 1", now, 2).map(iso)).toEqual(["2026-12-07T09:00:00.000Z", "2026-12-14T09:00:00.000Z"])
	})

	it("runs a day that matches either the date or the weekday when both are narrowed", () => {
		// the 1st of December 2026 is a Tuesday; the next Friday is the 4th
		const now = at("2026-11-30T13:45:00.000Z")
		expect(nextCrons("0 9 1 * 5", now, 2).map(iso)).toEqual(["2026-12-01T09:00:00.000Z", "2026-12-04T09:00:00.000Z"])
	})

	it("says why a line can't be a schedule: unreadable, never, or too often", () => {
		expect(cronProblem("0 9 * *")).toMatch(/five cron fields/u)
		expect(cronProblem("0 0 31 2 *")).toBe("That schedule never comes up.")
		expect(cronProblem("* * * * *")).toBe("It can run at most once every 2 minutes.")
		expect(cronProblem("*/2 * * * *")).toBeNull()
		expect(cronProblem("*/10 * * * *", 0, 15 * 60_000)).toBe("It can run at most once every 15 minutes.")
		expect(cronGap("0 9 * * 1-5", at("2026-11-30T13:45:00.000Z"))).toBe(24 * 60 * 60_000)
	})

	it("puts common lines in words and leaves the rest as written", () => {
		expect(cronWords("*/15 * * * *")).toBe("Every 15 minutes")
		expect(cronWords("0 * * * *")).toBe("Every hour")
		expect(cronWords("50 * * * *")).toBe("Every hour at :50")
		expect(cronWords("30 */6 * * *")).toBe("Every 6 hours")
		expect(cronWords("0 9 * * *")).toBe("Every day at 09:00 UTC")
		expect(cronWords("5 9 * * 1-5")).toBe("Weekdays at 09:05 UTC")
		expect(cronWords("0 9 * * 1")).toBe("Mondays at 09:00 UTC")
		expect(cronWords("0 9 * * 7")).toBe("Sundays at 09:00 UTC")
		expect(cronWords("0 6 1 * *")).toBe("Day 1 of each month at 06:00 UTC")
		expect(cronWords("0 9 1-7 * 1")).toBe("0 9 1-7 * 1")
		expect(cronWords("nonsense")).toBe("nonsense")
	})
})
