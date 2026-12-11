import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import type { Item, Property } from "../src/Property.ts"
import { asksMore, layoutOf, MORE_WITHIN, nearEnd } from "../src/RecordList.core.ts"
import { RecordList, RecordListEvents, RecordListMessage, type RecordListProps } from "../src/RecordList.ts"

// A list over server pages: it asks for the next page once as the reader nears the end, or when a
// fold leaves it short, and its group headers say the server's counts.

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "done", label: "Done" }] },
]
const page = (from: number, count: number): ReadonlyArray<Item> =>
	Array.from({ length: count }, (_, i) => ({ id: `r${from + i}`, title: `Row ${from + i}`, values: { status: from + i < 60 ? "todo" : "done" } }))

const props = (extra: Partial<RecordListProps> = {}): RecordListProps => ({ label: "Issues", records: page(0, 50), fields, more: true, ...extra })

describe("a list over server pages", () => {
	it("asks for the next page when the reader nears the end, and only once for this page", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.NearedEnd())
		s.emitted(RecordListEvents.RequestedMore())
		s.send(RecordListMessage.NearedEnd())
		expect(s.current.emitted).toEqual([])
	})

	it("asks again once a new page has arrived", () => {
		expect(asksMore({ more: true, records: page(0, 50) }, 50)).toBe(false)
		expect(asksMore({ more: true, records: page(0, 100) }, 50)).toBe(true)
		expect(asksMore({ more: false, records: page(0, 100) }, 50)).toBe(false)
	})

	it("asks when a fold may leave the list too short to scroll", () => {
		const s = Story.start(RecordList, props({ view: { groupBy: "status" } }))
		s.send(RecordListMessage.ToggledGroup({ group: "todo" }))
		expect(s.model.collapsed).toEqual(["todo"])
		s.emitted(RecordListEvents.RequestedMore())
	})

	it("asks for nothing when the app has no more", () => {
		const s = Story.start(RecordList, props({ more: false }))
		s.send(RecordListMessage.NearedEnd())
		expect(s.current.emitted).toEqual([])
	})

	it("counts near the end from the last row in view", () => {
		expect(nearEnd(10, false, 100)).toBe(false)
		expect(nearEnd(100 - MORE_WITHIN, false, 100)).toBe(true)
		expect(nearEnd(3, true, 100)).toBe(true)
	})

	it("puts the server's count on a group's header", () => {
		const layout = layoutOf({ ...props({ view: { groupBy: "status" } }), totals: { todo: 412 } }, [])
		const groups = layout.entries.filter((entry) => entry._tag === "Group")
		expect(groups.map((g) => [g.group.value, g.whole])).toEqual([["todo", 412]])
	})
})
