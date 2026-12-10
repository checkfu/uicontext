import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { barHeights, SparkBars } from "../src/charts/SparkBars.ts"
import { KeyHints, spokenHint } from "../src/KeyHints.ts"
import { isDark, SwatchPicker } from "../src/SwatchPicker.ts"
import { splitName, ThumbnailTile } from "../src/ThumbnailTile.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

describe("swatch picker", () => {
	it("puts a light check on dark colors", () => {
		expect(isDark("#1f2937")).toBe(true)
		expect(isDark("#fef08a")).toBe(false)
		expect(isDark("#fff")).toBe(false)
	})

	it("is a named group of radios, each named for its color", async () => {
		const html = await ssr(page((h) => SwatchPicker(h, { name: "c", label: "Label color", value: "#2563eb", none: "No color", onChange: () => undefined as never, swatches: [{ value: "#2563eb", name: "Blue" }, { value: "#16a34a", name: "Green" }] })), {})
		expect(html).toContain("<fieldset")
		expect(html).toContain("Label color</legend>")
		expect(html.match(/type="radio"/g)).toHaveLength(3)
		expect(html).toContain('aria-label="No color"')
		expect(html).toContain('aria-label="Blue"')
	})
})

describe("thumbnail tile", () => {
	it("keeps a long name's end", () => {
		expect(splitName("Quarterly-report-final-v3.pdf")).toEqual(["Quarterly-report-final", "-v3.pdf"])
		expect(splitName("Plan.pdf")).toEqual(["Plan.pdf", ""])
	})

	it("shows the type when there's no picture, and is a toggle when it can be chosen", async () => {
		const html = await ssr(page((h) => ThumbnailTile(h, { name: "Supplier contacts.xlsx", meta: "48 KB" })), {})
		expect(textOf(html)).toContain("xlsx")
		const toggle = await ssr(page((h) => ThumbnailTile(h, { name: "Logo.svg", onPress: "pressed" as never, selected: true })), {})
		expect(toggle).toContain('aria-pressed="true"')
	})
})

describe("spark bars", () => {
	it("measures columns against the largest, leaving gaps for no data", () => {
		expect(barHeights([5, 10, null, 0])).toEqual([0.5, 1, null, 0])
	})

	it("says the total, the most and the latest", async () => {
		const html = await ssr(page((h) => SparkBars(h, { label: "Deploys", values: [3, 9, 2, null] })), {})
		expect(html).toContain('aria-label="Deploys: 14 in all, most 9, latest 2."')
	})
})

describe("key hints", () => {
	it("says each hint in words", async () => {
		expect(spokenHint({ keys: ["up", "down"], label: "Move" })).toBe("Up arrow or Down arrow: Move")
		const html = await ssr(page((h) => KeyHints(h, { hints: [{ keys: "esc", label: "Close" }] })), {})
		expect(html).toContain('aria-label="Keyboard shortcuts"')
		expect(textOf(html)).toContain("Escape: Close")
	})
})
