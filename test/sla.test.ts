import { describe, expect, it } from "vitest"
import { slaClockFor, slaDue, slaLengthLabel, slaPresetOf, slaSpan, slaStage } from "../src/domain/Sla.ts"
import { SlaBadge } from "../src/SlaBadge.ts"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { ssr } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

// A service-level clock: when it runs out, where it stands, and how the badge says it.

const now = "2026-12-07T12:00:00.000Z"
const at = (hours: number) => new Date(Date.parse(now) + hours * 3_600_000).toISOString()

describe("SLA clocks", () => {
	it("runs out after hours, days or business days, skipping weekends", () => {
		expect(slaDue("2026-12-04T15:00:00.000Z", { amount: 24, unit: "hours" })).toBe("2026-12-05T15:00:00.000Z")
		// Friday plus 1 business day is Monday; Saturday starts counting on Monday
		expect(slaDue("2026-12-04T15:00:00.000Z", { amount: 1, unit: "businessDays" })).toBe("2026-12-07T15:00:00.000Z")
		expect(slaDue("2026-12-05T09:00:00.000Z", { amount: 3, unit: "businessDays" })).toBe("2026-12-10T09:00:00.000Z")
		expect(slaDue("2026-12-05T09:00:00.000Z", { amount: 2, unit: "days" })).toBe("2026-12-07T09:00:00.000Z")
	})

	it("moves from low to breached as time runs, and stops when met", () => {
		expect(slaStage({ start: at(-2), due: at(22) }, now)).toBe("low")
		expect(slaStage({ start: at(-14), due: at(10) }, now)).toBe("medium")
		expect(slaStage({ start: at(-10), due: at(2) }, now)).toBe("high")
		// under an hour is nearly out, however long the clock
		expect(slaStage({ start: at(-1), due: at(0.5) }, now)).toBe("high")
		expect(slaStage({ start: at(-30), due: at(-6) }, now)).toBe("breached")
		expect(slaStage({ start: at(-30), due: at(-6), metAt: at(-9) }, now)).toBe("met")
		expect(slaStage({ start: at(-30), due: at(-6), metAt: at(-2) }, now)).toBe("missed")
	})

	it("says how long in a few characters, and never rounds a breach to nothing", () => {
		expect([0, 20_000, -20_000, 45 * 60_000, 185 * 60_000, 11 * 3_600_000, 52 * 3_600_000].map(slaSpan)).toEqual(["<1m", "1m", "1m", "45m", "3h 05m", "11h", "2d 4h"])
	})

	it("starts a clock from the rule for its key, and none for a key without one", () => {
		const rules = { urgent: { amount: 24, unit: "hours" as const }, high: { amount: 3, unit: "businessDays" as const } }
		expect(slaClockFor(rules, "urgent", "2026-12-04T15:00:00.000Z")).toEqual({ start: "2026-12-04T15:00:00.000Z", due: "2026-12-05T15:00:00.000Z" })
		expect(slaClockFor(rules, "high", "2026-12-04T15:00:00.000Z")?.due).toBe("2026-12-09T15:00:00.000Z")
		expect([slaClockFor(rules, "low", now), slaClockFor(rules, null, now)]).toEqual([null, null])
	})

	it("names a length, preset or not", () => {
		expect([slaLengthLabel(undefined), slaLengthLabel({ amount: 3, unit: "businessDays" }), slaLengthLabel({ amount: 1, unit: "days" }), slaLengthLabel({ amount: 14, unit: "days" })])
			.toEqual(["No SLA", "3 business days", "1 day", "2 weeks"])
		expect([slaPresetOf({ amount: 24, unit: "hours" }), slaPresetOf({ amount: 7, unit: "hours" }), slaPresetOf(undefined)]).toEqual(["24h", undefined, undefined])
	})

	it("draws a pill named by its sentence", async () => {
		const html = await ssr(page((h) => SlaBadge(h, { clock: { start: at(-30), due: at(-6) }, now })), {})
		expect(html).toContain('aria-label="SLA: Overdue by 6h 00m"')
		expect(html).toContain("−6h 00m")
		expect(html).toContain('data-sla="breached"')
	})
})
