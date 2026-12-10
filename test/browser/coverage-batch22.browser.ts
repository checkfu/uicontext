import { afterEach, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { QrCode, type QrLevel } from "../../src/QrCode.ts"
import { CycleBurnUp } from "../../www/src/examples/burn-chart/demo.ts"
import { mount, until } from "./harness.ts"

// Burn chart and QR code by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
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
