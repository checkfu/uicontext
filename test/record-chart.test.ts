import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import type { Item, Property } from "../src/domain/Record.ts"
import { bucketId, chartSeriesOf, chartSlicesOf, computeChart, defaultChart, settleChart } from "../src/domain/RecordChart.ts"
import { RecordChart } from "../src/RecordChart.ts"
import { RecordChartEvents, RecordChartMessage, type RecordChartProps } from "../src/RecordChart.core.ts"

// A chart of records: grouping, folding and ordering, worked out the same on every host, and the
// settings a person changes.

const properties: ReadonlyArray<Property> = [
	{ key: "notes", label: "Notes", kind: "text" },
	{ key: "stage", label: "Stage", kind: "select", options: [{ value: "lead", label: "Lead" }, { value: "won", label: "Won" }, { value: "lost", label: "Lost" }] },
	{ key: "owner", label: "Owner", kind: "person", options: [{ value: "ana", label: "Ana" }, { value: "kofi", label: "Kofi" }] },
	{ key: "tags", label: "Tags", kind: "multiSelect", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] },
	{ key: "amount", label: "Amount", kind: "number", format: { style: "currency", currency: "EUR" } },
	{ key: "close", label: "Close", kind: "date" },
	{ key: "hot", label: "Hot", kind: "checkbox" },
]

const deal = (id: string, values: Item["values"]): Item => ({ id, title: id, values })
const items: ReadonlyArray<Item> = [
	deal("d1", { stage: "won", owner: "ana", tags: ["a", "b"], amount: 100, close: "2026-01-05", hot: true }),
	deal("d2", { stage: "lead", owner: "kofi", tags: ["a"], amount: 50, close: "2026-03-20" }),
	deal("d3", { stage: "won", owner: null, tags: [], amount: 30, close: "2026-03-02" }),
	deal("d4", { stage: null, owner: "ana", tags: [], amount: "20", close: null }),
]

describe("record charts", () => {
	it("starts on the first select, counting records", () => {
		expect(defaultChart(properties)).toEqual({ kind: "bar", groupBy: "stage", aggregate: "count" })
		expect(defaultChart([{ key: "due", label: "Due", kind: "date" }]).groupBy).toBe("due")
	})

	it("drops a property that's gone, and counts when a sum has nothing to add", () => {
		const settled = settleChart({ kind: "bar", groupBy: "gone", stackBy: "stage", aggregate: "sum", field: "notes" }, properties)
		// the stack can't be the group; a sum of text reads the first number instead
		expect(settled).toMatchObject({ groupBy: "stage", stackBy: null, aggregate: "sum", field: "amount" })
		expect(settleChart({ kind: "bar", groupBy: "stage", aggregate: "average" }, properties.filter((p) => p.kind !== "number"))).toMatchObject({ aggregate: "count", field: null })
	})

	it("shows every choice in order, no value last, and folds each group", () => {
		const data = computeChart({ kind: "bar", groupBy: "stage", aggregate: "sum", field: "amount" }, items, properties)
		expect(data.categories.map((c) => [c.label, c.value, c.records])).toEqual([["Lead", 50, 1], ["Won", 130, 2], ["Lost", 0, 0], ["No value", 20, 1]])
		expect(data.measure).toBe("Sum of Amount")
		expect(data.total).toBe(200)
		const hidden = computeChart({ kind: "bar", groupBy: "stage", aggregate: "count", hideEmpty: true, sort: "value-desc" }, items, properties)
		expect(hidden.categories.map((c) => c.label)).toEqual(["Won", "Lead", "Lost"])
	})

	it("puts a record with many choices in each, and fills the months between dates", () => {
		const tags = computeChart({ kind: "bar", groupBy: "tags", aggregate: "count", hideEmpty: true }, items, properties)
		expect(tags.categories.map((c) => [c.id, c.value])).toEqual([["a", 2], ["b", 1]])
		const months = computeChart({ kind: "line", groupBy: "close", bucket: "month", aggregate: "count" }, items, properties, { locale: "en-US" })
		expect(months.categories.map((c) => [c.label, c.value])).toEqual([["Jan 2026", 1], ["Feb 2026", 0], ["Mar 2026", 2], ["No value", 1]])
		expect(bucketId("2026-03-04", "week")).toBe("2026-03-02")
	})

	it("stacks by a second property, and reads checkboxes and empty words", () => {
		const data = computeChart({ kind: "bar", groupBy: "stage", stackBy: "owner", aggregate: "count", hideEmpty: true }, items, properties, { noValue: "Nobody" })
		expect(data.series.map((s) => [s.label, s.values])).toEqual([["Ana", [0, 1, 0]], ["Kofi", [1, 0, 0]], ["Nobody", [0, 1, 0]]])
		expect(chartSeriesOf(data)[0]?.points[1]).toEqual({ x: "Won", y: 1 })
		const hot = computeChart({ kind: "donut", groupBy: "hot", stackBy: "owner", aggregate: "count" }, items, properties)
		// a donut never stacks, and its slices leave out zeros
		expect(hot.series).toHaveLength(1)
		expect(chartSlicesOf(hot).map((s) => [s.label, s.value])).toEqual([["Checked", 1], ["Unchecked", 3]])
	})

	it("is one number for a number chart", () => {
		const data = computeChart({ kind: "number", groupBy: "stage", aggregate: "average", field: "amount" }, items, properties)
		expect(data.total).toBe(50)
		expect(data.categories).toHaveLength(1)
	})

	it("asks for each change of its settings, and only real ones", () => {
		const props: RecordChartProps = { label: "Deals", properties, items }
		const s = Story.start(RecordChart, props)
		s.send(RecordChartMessage.ToggledSettings({ open: true }))
		expect(s.model.settings).toBe(true)
		s.send(RecordChartMessage.PickedKind({ kind: "hbar" })).emitted(RecordChartEvents.RequestedConfig({ config: { kind: "hbar", groupBy: "stage", stackBy: null, aggregate: "count", field: null } }))
		s.send(RecordChartMessage.PickedAggregate({ aggregate: "sum" })).emitted(RecordChartEvents.RequestedConfig({ config: { kind: "bar", groupBy: "stage", stackBy: null, aggregate: "sum", field: "amount" } }))
		// the same group, a property that isn't there, or a kind that doesn't exist ask for nothing
		s.send(RecordChartMessage.PickedGroupBy({ key: "stage" })).send(RecordChartMessage.PickedGroupBy({ key: "nope" })).send(RecordChartMessage.PickedKind({ kind: "pie" }))
		expect(s.current.emitted).toEqual([])
	})

	it("changes nothing when it isn't editable", () => {
		const s = Story.start(RecordChart, { label: "Deals", properties, items, editable: false })
		s.send(RecordChartMessage.ToggledSettings({ open: true })).send(RecordChartMessage.PickedKind({ kind: "line" }))
		expect(s.model.settings).toBe(false)
		expect(s.current.emitted).toEqual([])
	})
})
