import { describe, expect, it } from "vitest"
import { cycleSay, scheduleItems, scheduleNote, withScheduleChoice } from "../src/Cycles.ts"
import { DatePicker } from "../src/DatePicker.ts"
import { cycleSpan, plannedCycles, scheduleAt } from "../src/domain/Cycle.ts"
import { serverHtml, textOf } from "./kit-harness.ts"

// A cycle schedule: its spans, what runs today, the setting rows and a two-month start picker.

const schedule = { weeks: 2, cooldown: 1, start: "2026-12-07", ahead: 2 }

describe("cycle schedule", () => {
	it("lays cycles end to end with the cooldown between", () => {
		expect(cycleSpan(schedule, 0)).toEqual({ start: "2026-12-07", end: "2026-12-20" })
		expect(cycleSpan(schedule, 1)).toEqual({ start: "2026-12-28", end: "2027-01-10" })
	})

	it("knows what runs today, or that it's a cooldown, and keeps the next ones planned", () => {
		expect(scheduleAt(schedule, "2026-12-10T09:00:00Z")).toEqual({ current: { start: "2026-12-07", end: "2026-12-20" }, next: { start: "2026-12-28", end: "2027-01-10" } })
		expect(scheduleAt(schedule, "2026-12-23").current).toBeNull()
		expect(scheduleAt(schedule, "2026-11-01")).toEqual({ current: null, next: { start: "2026-12-07", end: "2026-12-20" } })
		expect(plannedCycles(schedule, "2026-12-10").map((c) => c.start)).toEqual(["2026-12-07", "2026-12-28", "2027-01-18"])
		expect(plannedCycles(schedule, "2026-12-23").map((c) => c.start)).toEqual(["2026-12-28", "2027-01-18"])
	})

	it("offers its settings as rows and takes only the choices it offers", async () => {
		const html = await serverHtml((h) => {
			const items = scheduleItems(cycleSay(h), schedule)
			return h.ul.children(...items.map((i) => h.li.children(`${i.label}: ${i.options!.find((o) => o.value === i.value)!.label}`)), h.p.children(scheduleNote(cycleSay(h), schedule, "2026-12-10")))
		})
		expect(textOf(html)).toBe("Length: 2 weeks Cooldown: 1 week Plan ahead: 2 cycles This cycle runs Dec 7 to Dec 20; the next starts Dec 28")
		expect(withScheduleChoice(schedule, "weeks", "3").weeks).toBe(3)
		expect(withScheduleChoice(schedule, "weeks", "9")).toBe(schedule)
		expect(withScheduleChoice(schedule, "cooldown", "0").cooldown).toBe(0)
		expect(withScheduleChoice(schedule, "elsewhere", "1")).toBe(schedule)
	})

	it("opens two months side by side with the weekends shaded", async () => {
		const html = await serverHtml((h) =>
			DatePicker(h, { props: { label: "First cycle starts", value: "2026-12-07", today: "2026-12-10", months: 2, weekends: true }, onEmit: {} as never }),
		)
		expect(html.match(/<table[^>]*role="grid"/gu)?.length ?? html.match(/<table/gu)?.length).toBe(2)
		expect(html).toContain("December 2026")
		expect(html).toContain("January 2027")
	})
})
