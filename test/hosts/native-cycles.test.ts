import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { CycleEntry } from "../../src/domain/Cycle.ts"
import { CyclePanel, CycleTimeline } from "../../src/native/Cycles.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { role, run } from "./native.ts"

// Cycles on a phone: the timeline opens a cycle on a tap; the panel splits it by person or label.

const now = "2026-12-10T15:00:00Z"
const running: CycleEntry = { id: "c14", number: 14, start: "2026-12-07", end: "2026-12-18", capacity: 20, totals: { scope: 24, started: 6, completed: 9 } }
const next: CycleEntry = { id: "c15", number: 15, name: "Holiday freeze", start: "2026-12-21", end: "2027-01-01", totals: { scope: 4, started: 0, completed: 0 } }

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Split: { id: Schema.String } })

const Harness = Native.component({
	name: "CyclesHarness",
	props: Schema.Struct({}),
	model: Schema.Struct({ opened: Schema.NullOr(Schema.String), split: Schema.String }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ opened: null, split: "people" }),
	update: {
		Opened: ($, { id }) => $.evolve({ opened: id }),
		Split: ($, { id }) => $.evolve({ split: id }),
	},
	view: (h, model) =>
		h.view.children(
			CycleTimeline(h, { label: "Cycles", cycles: [next, running], now, onOpen: (id) => Message.Opened({ id }) }),
			CyclePanel(h, {
				cycle: running,
				now,
				days: [{ date: "2026-12-07", scope: 20, completed: 2 }, { date: "2026-12-10", scope: 24, completed: 9 }],
				breakdowns: [
					{ id: "people", label: "People", rows: [{ id: "ines", label: "Ines Varga", done: 5, total: 11 }] },
					{ id: "labels", label: "Labels", rows: [{ id: "bug", label: "Bug", done: 1, total: 4 }] },
				],
				breakdown: model.split,
				onBreakdown: (id) => Message.Split({ id }),
			}),
		),
})

describe("native cycles", () => {
	it("lists the cycles with their state and scope, and opens one on a tap", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Harness, {})
				yield* play.expect(Locator.text("Holiday freeze")).toExist()
				yield* play.expect(Locator.text("120% of capacity · 24 in scope")).toExist()
				yield* play.fire(Locator.testId("cycle-c14"), "press", { x: 0, y: 0 })
				expect(play.root.model()).toMatchObject({ opened: "c14" })
			}),
		))

	it("shows the running cycle's numbers and switches its breakdown", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Harness, {})
				yield* play.expect(role("heading", { name: "Progress" })).toExist()
				yield* play.expect(Locator.text("9 · 38%")).toExist()
				yield* play.expect(Locator.text("Ines Varga")).toExist()
				yield* play.fire(Locator.testId("breakdown-labels"), "press", { x: 0, y: 0 })
				yield* play.expect(Locator.text("Bug")).toExist()
				yield* play.expect(Locator.text("25% of 4")).toExist()
			}),
		))
})
