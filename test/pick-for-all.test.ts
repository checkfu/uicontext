import { describe, expect, it } from "vitest"
import type { Item, Property } from "../src/domain/Record.ts"
import { pickForAll } from "../src/domain/RecordQuery.ts"

// One pick on several records: a choice sets them all; a label goes on every record, or off every one
// when they all have it already.

const labels: Property = { key: "labels", label: "Labels", kind: "multiSelect", options: [{ value: "bug", label: "Bug" }, { value: "ui", label: "UI" }] }
const priority: Property = { key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High" }] }
const item = (id: string, values: Item["values"]): Item => ({ id, title: id, values })

describe("pickForAll", () => {
	it("sets a choice on the records it changes", () => {
		expect(pickForAll([item("a", { priority: "high" }), item("b", { priority: null })], priority, "high")).toEqual([{ item: "b", value: "high" }])
	})

	it("adds a label to every record missing it, and takes it off when all have it", () => {
		const some = [item("a", { labels: ["bug"] }), item("b", { labels: ["ui"] })]
		expect(pickForAll(some, labels, "bug")).toEqual([{ item: "b", value: ["ui", "bug"] }])
		const all = [item("a", { labels: ["bug"] }), item("b", { labels: ["ui", "bug"] })]
		expect(pickForAll(all, labels, "bug")).toEqual([{ item: "a", value: [] }, { item: "b", value: ["ui"] }])
	})
})
