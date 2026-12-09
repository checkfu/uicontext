import { describe, expect, it } from "vitest"
import { css } from "../www/src/phone/css.ts"

describe("phone preview css", () => {
	// the host sends a gradient under the name React Native 0.83 reads
	it("draws a gradient sent as experimental_backgroundImage", () => {
		const stops = [{ color: 0xff3d5afe | 0, position: "0%" }, { color: 0x009b5cff, position: "60%" }]
		const out = css({ experimental_backgroundImage: [{ type: "linear-gradient", direction: { type: "angle", value: 135 }, colorStops: stops }] }, false)
		expect(out).toContain("background-image:linear-gradient(135deg, rgba(61,90,254,1) 0%, rgba(155,92,255,0) 60%)")
	})
})
