import { describe, expect, it } from "vitest"
import { css, resting } from "../www/src/phone/css.ts"

describe("phone preview css", () => {
	// the host sends a gradient under the name React Native 0.83 reads
	it("draws a gradient sent as experimental_backgroundImage", () => {
		const stops = [{ color: 0xff3d5afe | 0, position: "0%" }, { color: 0x009b5cff, position: "60%" }]
		const out = css({ experimental_backgroundImage: [{ type: "linear-gradient", direction: { type: "angle", value: 135 }, colorStops: stops }] }, false)
		expect(out).toContain("background-image:linear-gradient(135deg, rgba(61,90,254,1) 0%, rgba(155,92,255,0) 60%)")
	})

	// the bar's inline title fades in as the large title scrolls under it: a drawing is unscrolled
	it("draws a scroll-driven value where it starts", () => {
		const fade = { _tag: "Interpolate", input: { _tag: "Scroll", source: "page", axis: "y" }, inputRange: [36, 52], outputRange: [0, 1], extrapolate: "clamp" }
		const shown = resting({ animation: { opacity: { value: fade } } })
		expect(css(shown, false)).toContain("opacity:0")
		const slid = resting({ animation: { transform: { value: [{ translateY: { _tag: "Add", left: 8, right: { _tag: "Scroll", source: "page", axis: "y" } } }, { rotate: "45deg" }], from: undefined } } })
		expect(css(slid, false)).toContain("transform:translateY(8px) rotate(45deg)")
	})
})
