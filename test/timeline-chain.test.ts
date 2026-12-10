import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import type { Item, Property } from "../src/Property.ts"
import { Timeline, TimelineEvents, TimelineMessage, type TimelineProps } from "../src/Timeline.ts"
import { dependentsOf, spanOf } from "../src/Timeline.core.ts"

// A drag with Shift held carries the records that wait on the bar along by the same days.

const fields: ReadonlyArray<Property> = [
	{ key: "start", label: "Start", kind: "date" },
	{ key: "target", label: "Target", kind: "date" },
]
const item = (id: string, start: string, target: string): Item => ({ id, title: id, values: { start, target } })
const props: TimelineProps = {
	label: "Projects",
	records: [item("api", "2026-12-01", "2026-12-10"), item("app", "2026-12-11", "2026-12-15"), item("launch", "2026-12-16", "2026-12-20"), item("docs", "2026-12-02", "2026-12-04")],
	fields,
	view: { start: "start", end: "target" },
	from: "2026-11-30",
	to: "2027-01-31",
	scale: "week",
	dependencies: [{ from: "api", to: "app" }, { from: "app", to: "launch" }, { from: "docs", to: "launch" }],
}
// a week's day is 14px wide
const DAY = 14

describe("a chained drag", () => {
	it("finds what waits on a record, and what waits on those", () => {
		expect(dependentsOf(props, "api")).toEqual(["app", "launch"])
		expect(dependentsOf(props, "launch")).toEqual([])
	})

	it("shows the waiting records moved while the bar moves, and asks for all of their dates on release", () => {
		const s = Story.start(Timeline, props)
		s.send(TimelineMessage.PressedBar({ item: "api", mode: "move", x: 0, chain: true }))
		s.send(TimelineMessage.MovedPointer({ x: DAY * 3 }))
		const still = { pending: [], drag: null }
		const [, , launch, docs] = props.records
		const before = spanOf(still, props, launch!)!
		expect(spanOf(s.model, props, launch!)).toEqual({ start: before.start + 3, end: before.end + 3 })
		expect(spanOf(s.model, props, docs!)).toEqual(spanOf(still, props, docs!))
		s.send(TimelineMessage.ReleasedPointer())
		expect(s.model.pending.map((e) => `${e.item}.${e.key}=${String(e.value)}`)).toEqual([
			"api.start=2026-12-04",
			"api.target=2026-12-13",
			"app.start=2026-12-14",
			"app.target=2026-12-18",
			"launch.start=2026-12-19",
			"launch.target=2026-12-23",
		])
		for (const e of s.model.pending) s.emitted(TimelineEvents.RequestedEdit({ request: e.request, item: e.item, key: e.key, value: e.value }))
	})

	it("moves only the bar without Shift, and never chains a start edge", () => {
		const s = Story.start(Timeline, props)
		s.send(TimelineMessage.PressedBar({ item: "api", mode: "start", x: 0, chain: true }))
		expect(s.model.drag?.chain).toBeUndefined()
		s.send(TimelineMessage.MovedPointer({ x: DAY * 2 }))
		s.send(TimelineMessage.ReleasedPointer())
		expect(s.model.pending.map((e) => e.item)).toEqual(["api"])
		for (const e of s.model.pending) s.emitted(TimelineEvents.RequestedEdit({ request: e.request, item: e.item, key: e.key, value: e.value }))
	})
})
