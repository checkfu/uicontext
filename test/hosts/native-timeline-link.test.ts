import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import type { Item, Property } from "../../src/domain/Record.ts"
import { Timeline } from "../../src/native/Timeline.ts"
import { TimelineEvents } from "../../src/Timeline.core.ts"
import { run } from "./native.ts"

// On a phone, the dot past a bar's end drags out a new dependency onto the row it blocks.

const fields: ReadonlyArray<Property> = [
	{ key: "start", label: "Start", kind: "date" },
	{ key: "end", label: "End", kind: "date" },
]
const records: ReadonlyArray<Item> = [
	{ id: "p1", title: "Launch", values: { start: "2026-03-02", end: "2026-03-08" } },
	{ id: "p2", title: "Docs", values: { start: null, end: null } },
	{ id: "p3", title: "Pricing", values: { start: "2026-03-12", end: "2026-03-20" } },
]
const ROW = 60
const gesture = (dy: number) => ({ x0: 0, y0: 0, moveX: 0, moveY: dy, dx: 20, dy, vx: 0, vy: 0, numberActiveTouches: 1 })

describe("native timeline: new dependencies", () => {
	it("drags from a bar's dot to the row it blocks, past rows it can't", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Timeline, { label: "Projects", records, fields, from: "2026-03-01", to: "2026-03-30", linkable: true })
				yield* play.fire(Locator.testId("timeline-axis"), "layout", { layout: { x: 0, y: 0, width: 300, height: 28 } })
				const dot = Locator.testId("link-p1")
				// the undated row can't be blocked: letting go there asks for nothing
				yield* play.fire(dot, "panStart", gesture(0))
				yield* play.fire(dot, "pan", gesture(ROW))
				yield* play.fire(dot, "panEnd", gesture(ROW))
				expect(play.root.emitted).toEqual([])
				yield* play.fire(dot, "panStart", gesture(0))
				yield* play.fire(dot, "pan", gesture(2 * ROW + 8))
				yield* play.fire(dot, "panEnd", gesture(2 * ROW + 8))
				expect(play.root.emitted).toEqual([TimelineEvents.RequestedDependency({ from: "p1", to: "p3" })])
			}),
		))

	it("has no dot unless linkable", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Timeline, { label: "Projects", records, fields, from: "2026-03-01", to: "2026-03-30" })
				yield* play.fire(Locator.testId("timeline-axis"), "layout", { layout: { x: 0, y: 0, width: 300, height: 28 } })
				yield* play.expect(Locator.testId("link-p1")).toBeAbsent()
			}),
		))
})
