import { describe, expect, it } from "vitest"
import { formatCountdown, secondsLeft } from "../src/SessionTimeout.ts"

describe("session timeout", () => {
	it("counts whole seconds left, never below 0", () => {
		expect(secondsLeft(10_000, 0)).toBe(10)
		expect(secondsLeft(10_000, 9_001)).toBe(1)
		expect(secondsLeft(10_000, 12_000)).toBe(0)
	})

	it("writes the time left as a clock in the reader's digits", () => {
		expect(formatCountdown(125, "en-US")).toBe("2:05")
		expect(formatCountdown(9, "en-US")).toBe("0:09")
		expect(formatCountdown(3725, "en-US")).toBe("1:02:05")
		expect(formatCountdown(65, "ar-EG")).toBe("١:٠٥")
	})
})
