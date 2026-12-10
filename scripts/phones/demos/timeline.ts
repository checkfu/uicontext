import { Locator } from "effect/ui/testing"
import type { Item, Property } from "../../../src/domain/Record.ts"
import { Timeline } from "../../../src/native/Timeline.ts"
import { scene } from "../demo.ts"

const dated: ReadonlyArray<Property> = [{ key: "start", label: "Start", kind: "date" }, { key: "end", label: "End", kind: "date" }]

const plans: ReadonlyArray<Item> = [
	{ id: "p1", title: "Launch", values: { start: "2026-03-02", end: "2026-03-08" } },
	{ id: "p2", title: "Docs", values: { start: "2026-03-05", end: "2026-03-14" } },
	{ id: "p3", title: "Pricing", values: { start: "2026-03-12", end: "2026-03-20" } },
]

export default scene((h) => Timeline(h, { props: { label: "Projects", records: plans, fields: dated, from: "2026-03-01", to: "2026-03-30", today: "2026-03-10", linkable: true, dependencies: [{ from: "p1", to: "p3" }] } }),
	// the bars are laid out against the axis's measured width
	(play) => play.fire(Locator.testId("timeline-axis"), "layout", { layout: { x: 0, y: 0, width: 328, height: 28 } }))
