import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { BurnChart, burnForecast, burnSentence, workdaysThrough } from "../src/charts/Burn.ts"
import { QrCode, qrMatrix, qrPath } from "../src/QrCode.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

describe("burn chart", () => {
	const days = [
		{ date: "2026-11-23", scope: 40, completed: 4 },
		{ date: "2026-11-24", scope: 40, completed: 8 },
		{ date: "2026-11-25", scope: 46, completed: 12 },
	]

	it("counts working days", () => {
		expect(workdaysThrough("2026-11-23", "2026-12-04")).toBe(10)
		expect(workdaysThrough("2026-11-23", "2026-12-04", [])).toBe(12)
		expect(workdaysThrough("2026-11-28", "2026-11-29")).toBe(0)
	})

	it("forecasts from the pace so far", () => {
		const f = burnForecast({ start: "2026-11-23", end: "2026-12-04", days })
		expect(f.pace).toBe(4)
		expect(f.scopeChange).toBe(6)
		expect(f.remaining).toBe(34)
		// 34 at 4 a day is 9 working days after Wednesday the 25th: Tuesday, Dec 8
		expect(f.finish).toBe("2026-12-08")
		expect(f.verdict).toBe("late")
		expect(f.slack).toBe(-2)
		expect(f.leftAtEnd).toBe(6)
		expect(burnSentence(f).text).toContain("2 working days late")
	})

	it("says done, ended and stalled", () => {
		expect(burnForecast({ start: "2026-11-23", end: "2026-12-04", days: [{ date: "2026-11-23", scope: 5, completed: 5 }] }).verdict).toBe("done")
		expect(burnForecast({ start: "2026-11-23", end: "2026-11-24", days: [{ date: "2026-11-24", scope: 5, completed: 2 }] }).verdict).toBe("ended")
		expect(burnForecast({ start: "2026-11-23", end: "2026-12-04", days: [{ date: "2026-11-23", scope: 5, completed: 0 }] }).verdict).toBe("stalled")
		expect(burnForecast({ start: "2026-11-23", end: "2026-12-04", days: [] }).verdict).toBe("empty")
	})

	it("draws the numbers and the forecast", async () => {
		const html = await ssr(page((h) => BurnChart(h, { label: "Cycle 14", start: "2026-11-23", end: "2026-12-04", days, locale: "en-US" })), {})
		const text = textOf(html)
		expect(text).toContain("+6 since the start")
		expect(text).toContain("Behind")
		expect(text).toContain("Dec 8")
	})
})

describe("qr code", () => {
	it("picks the smallest version and boosts the level when it fits", () => {
		const m = qrMatrix("HELLO WORLD", "Q")!
		expect(m.version).toBe(1)
		expect(m.size).toBe(21)
		expect(qrMatrix("https://birchwood.example/join/7Hq2-Rk9w", "M")!.version).toBe(3)
		expect(qrMatrix("01234567", "L")!.level).toBe("H")
		expect(qrMatrix("x".repeat(3000), "M")).toBeNull()
		expect(qrMatrix("x".repeat(2953), "L")!.version).toBe(40)
		expect(qrMatrix("x".repeat(2954), "L")).toBeNull()
	})

	it("draws finders in three corners and the dark module", () => {
		const m = qrMatrix("Birchwood", "M")!
		const s = m.size
		for (const [x, y] of [[0, 0], [s - 7, 0], [0, s - 7]] as const) {
			expect(m.modules[y]![x]).toBe(true)
			expect(m.modules[y + 1]![x + 1]).toBe(false)
			expect(m.modules[y + 3]![x + 3]).toBe(true)
		}
		expect(m.modules[s - 8]![8]).toBe(true)
		expect(qrPath(m)).toMatch(/^M4 4h7v1h-7z/)
	})

	it("renders a labelled image, or says it's too long", async () => {
		const html = await ssr(page((h) => QrCode(h, { value: "HSS-1212", label: "Ticket", caption: true })), {})
		expect(html).toContain('aria-label="Ticket, as a QR code: HSS-1212"')
		expect(textOf(html)).toContain("HSS-1212")
		const long = await ssr(page((h) => QrCode(h, { value: "x".repeat(4000) })), {})
		expect(textOf(long)).toContain("too long for a QR code")
	})
})
