import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { BurnChart, burnForecast, burnSentence, workdaysThrough } from "../src/charts/Burn.ts"
import { QrCode, qrMatrix, qrPath } from "../src/QrCode.ts"
import type { VariantSet } from "../src/VariantEditor.ts"
import { firstAvailable, pickValue, valueState, VariantPicker, variantOf } from "../src/VariantPicker.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

const row = (c: string, s: string, stock: number | null, offered = true, price = 48) => ({ values: [c, s], price, sku: "", stock, offered })
const tee: VariantSet = {
	options: [{ name: "Color", values: ["Black", "Sand"] }, { name: "Size", values: ["S", "M", "XL"] }],
	variants: [row("Black", "S", 3), row("Black", "M", 0), row("Black", "XL", null, true, 52), row("Sand", "S", 0), row("Sand", "M", 4), row("Sand", "XL", 0, false)],
}

describe("variant picker", () => {
	it("says what each value is with the other picks", () => {
		expect(valueState(tee, ["Black", null], 1, "M")).toBe("soldOut")
		expect(valueState(tee, ["Sand", null], 1, "XL")).toBe("unmade")
		expect(valueState(tee, ["Black", null], 1, "XL")).toBe("available")
		// a color sold out in every size, once the size is left open
		expect(valueState(tee, [null, "S"], 0, "Sand")).toBe("soldOut")
	})

	it("keeps picks that go together and clears the one that doesn't", () => {
		expect(pickValue(tee, ["Black", "XL"], 0, "Sand")).toEqual(["Sand", null])
		expect(pickValue(tee, ["Black", "M"], 0, "Sand")).toEqual(["Sand", "M"])
		expect(variantOf(tee, ["Sand", "M"])?.stock).toBe(4)
		expect(variantOf(tee, ["Sand", null])).toBeUndefined()
		expect(firstAvailable(tee)).toEqual(["Black", "S"])
	})

	it("draws swatches, sizes, the price range and the stock", async () => {
		const html = await ssr(page((h) => VariantPicker(h, { id: "t", value: tee, picked: ["Black", null], swatches: { Black: "#000", Sand: "#d6c7a1" }, onPick: () => undefined as never })), {})
		const text = textOf(html)
		expect((html.match(/type="radio"/g) ?? []).length).toBe(5)
		expect(html).toContain('aria-label="M, sold out"')
		expect(text).toContain("$48.00–$52.00")
		const picked = await ssr(page((h) => VariantPicker(h, { id: "t", value: tee, picked: ["Black", "S"], onPick: () => undefined as never })), {})
		expect(textOf(picked)).toContain("Only 3 left")
		const sand = await ssr(page((h) => VariantPicker(h, { id: "t", value: tee, picked: ["Sand", null], missing: true, onPick: () => undefined as never })), {})
		expect(sand).toContain('aria-label="XL, not made in Sand"')
		expect(textOf(sand)).toContain("Choose a size.")
	})
})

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
