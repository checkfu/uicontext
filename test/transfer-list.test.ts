import { describe, expect, it } from "vitest"
import { moved, sideOf, type TransferItem } from "../src/TransferList.ts"

const items: ReadonlyArray<TransferItem> = [
	{ id: "a", label: "View issues", description: "See issues" },
	{ id: "b", label: "Edit issues" },
	{ id: "c", label: "Billing", description: "Invoices and the plan" },
	{ id: "d", label: "Audit log" },
]

describe("transfer list", () => {
	it("splits the items into sides, the chosen in their own order", () => {
		expect(sideOf(items, ["c", "a"], "available").map((i) => i.id)).toEqual(["b", "d"])
		expect(sideOf(items, ["c", "a"], "chosen").map((i) => i.id)).toEqual(["c", "a"])
		expect(sideOf(items, ["gone"], "chosen")).toEqual([])
	})

	it("searches labels and descriptions, ignoring case", () => {
		expect(sideOf(items, [], "available", "ISSUES").map((i) => i.id)).toEqual(["a", "b"])
		expect(sideOf(items, [], "available", " plan ").map((i) => i.id)).toEqual(["c"])
	})

	it("adds moved items to the end in the order given, and removes them back", () => {
		expect(moved(["a"], ["d", "b", "a"], "available")).toEqual(["a", "d", "b"])
		expect(moved(["a", "d", "b"], ["d"], "chosen")).toEqual(["a", "b"])
	})
})
