import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { QrCode, type QrLevel } from "../../src/QrCode.ts"
import { CycleBurnUp } from "../../www/src/examples/burn-chart/demo.ts"
import { TeePicker } from "../../www/src/examples/variant-picker/demo.ts"
import { RingPicker } from "../../www/src/examples/variant-picker/ring.ts"
import { find, mount, until } from "./harness.ts"

// Variant picker, burn chart and QR code by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const radio = (root: ParentNode, name: string, value: string) => root.querySelector<HTMLInputElement>(`input[name='${name}'][value='${value}']`)!

it("marks sold-out and not-made values, clears a pick that doesn't fit, and asks for a missing size", async () => {
	const m = mount(TeePicker, {}, { width: 500 })
	mounted.push(m)
	const text = () => m.root.textContent ?? ""
	await find(m.root, "[data-variant-picker]")
	expect(radio(m.root, "tee-1", "M").getAttribute("aria-label")).toBe("M, sold out")
	await userEvent.click(m.root.querySelector("button")!)
	await until(() => text().includes("Choose a size."), "Add without a size asks for one")
	expect(m.root.querySelector("fieldset[aria-invalid=true]")).not.toBeNull()
	// the arrow keys move through the sizes and choose
	await userEvent.click(radio(m.root, "tee-1", "S").closest("label")!)
	await until(() => radio(m.root, "tee-1", "S").checked && text().includes("In stock"), "S is picked")
	expect(text()).not.toContain("Choose a size.")
	await userEvent.keyboard("{ArrowRight}")
	await until(() => radio(m.root, "tee-1", "M").checked && text().includes("Sold out"), "the arrow picks M, sold out in Black")
	await userEvent.click(radio(m.root, "tee-0", "Sand").closest("label")!)
	await until(() => radio(m.root, "tee-1", "XL").getAttribute("aria-label") === "XL, not made in Sand", "XL isn't made in Sand")
	await until(() => text().includes("Only 15 left") === false && text().includes("In stock"), "Sand in M is in stock")
	await userEvent.click(radio(m.root, "tee-1", "XL").closest("label")!)
	await until(() => radio(m.root, "tee-1", "XL").checked && !radio(m.root, "tee-0", "Sand").checked, "XL clears Sand")
	expect(text()).toContain("$52.00")
})

it("picks a size from a select and gives the price once the metal is picked", async () => {
	const m = mount(RingPicker, {}, { width: 500 })
	mounted.push(m)
	const text = () => m.root.textContent ?? ""
	const select = await find<HTMLSelectElement>(m.root, "select")
	await until(() => text().includes("$180.00–$680.00"), "a range before any pick")
	expect(text()).toContain("Width:2 mm")
	await userEvent.click(radio(m.root, "ring-0", "Gold").closest("label")!)
	await userEvent.selectOptions(select, "7")
	await until(() => text().includes("$640.00") && text().includes("Only 2 left"), "Gold in 7")
	await userEvent.click(radio(m.root, "ring-0", "Silver").closest("label")!)
	await until(() => [...select.options].find((o) => o.value === "12")?.textContent === "12, not made in Silver", "Silver stops at 11")
})

it("shows the forecast and draws the lines", async () => {
	const Burn = Html.component({ name: "Burn", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => CycleBurnUp(h) })
	const m = mount(Burn, {}, { width: 900 })
	mounted.push(m)
	const text = () => m.root.textContent ?? ""
	await until(() => text().includes("Behind") && text().includes("+6 since the start"), "the stats and verdict")
	await until(() => m.root.querySelectorAll("svg path").length >= 4, "scope, started, completed, pace and forecast")
})

// draws the code onto a canvas and reads it back, where the browser can read QR codes
const decode = async (svg: SVGSVGElement): Promise<string | null> => {
	const Detector = (globalThis as { BarcodeDetector?: new (o: { formats: Array<string> }) => { detect: (c: HTMLCanvasElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector
	if (Detector === undefined) return null
	const formats = await (Detector as unknown as { getSupportedFormats: () => Promise<Array<string>> }).getSupportedFormats()
	if (!formats.includes("qr_code")) return null
	const image = new Image()
	image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg).replace("<svg", '<svg width="400" height="400"'))}`
	await image.decode()
	const canvas = document.createElement("canvas")
	canvas.width = 400
	canvas.height = 400
	const ctx = canvas.getContext("2d")!
	ctx.fillStyle = "#fff"
	ctx.fillRect(0, 0, 400, 400)
	ctx.drawImage(image, 0, 0, 400, 400)
	const found = await new Detector({ formats: ["qr_code"] }).detect(canvas)
	return found[0]?.rawValue ?? ""
}

it("draws codes a reader can read", async () => {
	const cases: ReadonlyArray<readonly [string, QrLevel]> = [
		["HELLO WORLD", "Q"],
		["https://birchwood.example/join/7Hq2-Rk9w", "M"],
		["otpauth://totp/Birchwood:ana%40birchwood.example?secret=JBSWY3DPEHPK3PXPJBSWY3DP&issuer=Birchwood", "H"],
		["0123456789012345678901234567890123456789", "L"],
		["Café, naïve, 日本語 ✓", "M"],
		["x".repeat(400), "M"],
	]
	const Codes = Html.component({ name: "Codes", model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => h.div.children(cases.map(([value, level], i) => h.div.key(String(i)).children(QrCode(h, { value, level, size: 300 })))),
	})
	const m = mount(Codes, {}, { width: 900 })
	mounted.push(m)
	await until(() => m.root.querySelectorAll("svg[role=img]").length === cases.length, "every code drawn")
	const svgs = [...m.root.querySelectorAll<SVGSVGElement>("svg[role=img]")]
	for (const [i, [value]] of cases.entries()) {
		const read = await decode(svgs[i]!)
		if (read === null) return
		expect(read).toBe(value)
	}
})
