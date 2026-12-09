import { describe, expect, it } from "vitest"
import { hydrationState } from "../src/templates/shared/sample.ts"

// The development server renders the plain sample: a page asked for a fixture loads its own data
// instead of hydrating that.

describe("sample fixtures", () => {
	it("drops the server's state for a fixture in development, and keeps it otherwise", () => {
		const state = '{"queries":{"x":1}}'
		expect(hydrationState(state, "?fixture=huge", true)).toBe("{}")
		expect(hydrationState(state, "?m=fh-100&fixture=worst", true)).toBe("{}")
		expect(hydrationState(state, "?m=fh-100", true)).toBe(state)
		expect(hydrationState(state, "?fixture=huge", false)).toBe(state)
	})
})
