import { describe, expect, it } from "vitest"
import type { Item, Property } from "../src/domain/Record.ts"
import { sortedDropValues } from "../src/domain/RecordQuery.ts"

// A record dropped among others sorted by a choice moves its value just enough to stay where it was put.

const priority: Property = {
	key: "priority",
	label: "Priority",
	kind: "select",
	options: [
		{ value: "urgent", label: "Urgent" },
		{ value: "high", label: "High" },
		{ value: "low", label: "Low" },
	],
}
const issue = (id: string, p: string | null): Item => ({ id, title: id, values: { priority: p } })
const others = [issue("a", "urgent"), issue("b", "high"), issue("c", "high"), issue("d", "low")]
const asc = [{ key: "priority", direction: "asc" as const }]

describe("sortedDropValues", () => {
	it("leaves a record that already fits", () => {
		expect(sortedDropValues(others, [priority], asc, issue("x", "high"), "c")).toEqual({})
	})
	it("raises a record dropped above higher ones", () => {
		expect(sortedDropValues(others, [priority], asc, issue("x", "low"), "c")).toEqual({ priority: "high" })
	})
	it("takes the nearest bound at a boundary", () => {
		// between urgent and high: a low one becomes high, an urgent one stays
		expect(sortedDropValues(others, [priority], asc, issue("x", "low"), "b")).toEqual({ priority: "high" })
		expect(sortedDropValues(others, [priority], asc, issue("x", "urgent"), "b")).toEqual({})
	})
	it("lowers a record dropped at the end", () => {
		expect(sortedDropValues(others, [priority], asc, issue("x", "urgent"), null)).toEqual({ priority: "low" })
	})
	it("reads a descending sort", () => {
		const desc = [{ key: "priority", direction: "desc" as const }]
		const reversed = [...others].reverse()
		expect(sortedDropValues(reversed, [priority], desc, issue("x", "urgent"), "c")).toEqual({ priority: "high" })
	})
	it("leaves fields that aren't choices, read-only ones and lists without a sort", () => {
		const due: Property = { key: "due", label: "Due", kind: "date" }
		expect(sortedDropValues(others, [due], [{ key: "due", direction: "asc" }], issue("x", null), "c")).toEqual({})
		expect(sortedDropValues(others, [{ ...priority, readOnly: "Set by rules." }], asc, issue("x", "low"), "c")).toEqual({})
		expect(sortedDropValues(others, [priority], [], issue("x", "low"), "c")).toEqual({})
	})
})
