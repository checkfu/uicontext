import { afterEach, describe, expect, it, vi } from "vitest"
import { formatDate } from "../src/domain/RecordQuery.ts"

describe("formatting thousands of dates", () => {
	afterEach(() => vi.restoreAllMocks())

	it("builds one formatter per locale and options, and formats as before", () => {
		const built = vi.spyOn(Intl, "DateTimeFormat")
		const out = Array.from({ length: 1000 }, (_, i) => formatDate(`2026-12-${String((i % 28) + 1).padStart(2, "0")}`, "en-US"))
		expect(built.mock.calls.length).toBeLessThanOrEqual(1)
		expect(out[2]).toBe("Dec 3")
		expect(formatDate("2026-12-03", "de-DE", { weekday: "long" })).toBe(new Intl.DateTimeFormat("de-DE", { month: "short", day: "numeric", timeZone: "UTC", weekday: "long" }).format(new Date("2026-12-03T00:00:00Z")))
		// a date with a time is shown in the reader's zone; one without, as that day everywhere
		expect(formatDate("2026-12-03T10:00:00Z", "en-US", { hour: "numeric", timeZone: "UTC" })).toBe("Dec 3, 10 AM")
		expect(formatDate("not a date", "en-US")).toBe("not a date")
	})
})
