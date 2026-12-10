import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { CycleEntry } from "../../src/domain/Cycle.ts"
import { Breakdown, type BreakdownOptions, CyclePanel, type CyclePanelOptions, CycleSchedule, cycleSay, CycleTimeline, scheduleItems, scheduleNote, withScheduleChoice } from "../../src/native/Cycles.ts"
import { SettingList } from "../../src/native/SettingList.ts"
import { themeSource } from "../../src/native/Theme.ts"
import type { BreakdownOptions as WebBreakdownOptions, CyclePanelOptions as WebCyclePanelOptions } from "../../src/Cycles.ts"
import { type Accepts, parity, role, run } from "./native.ts"

// Cycles on a phone: the timeline opens a cycle on a tap; the panel splits it by person or label.

// the panel takes the browser's options, less its header slot and heading level
parity<Accepts<Omit<CyclePanelOptions<never>, "width" | "testID">, Omit<WebCyclePanelOptions<never>, "actions" | "headingLevel">>>(true)
// the breakdown on its own takes the browser's options, less the heading level
parity<Accepts<BreakdownOptions<never>, Omit<WebBreakdownOptions<never>, "headingLevel">>>(true)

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

const SplitHarness = Native.component({
	name: "BreakdownHarness",
	props: Schema.Struct({}),
	model: Schema.Struct({ split: Schema.NullOr(Schema.String) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ split: null }),
	update: { Opened: ($) => $.model, Split: ($, { id }) => $.evolve({ split: id }) },
	view: (h, model) =>
		h.view.children(Breakdown(h, {
			title: "Progress",
			breakdowns: [
				{ id: "people", label: "People", rows: [{ id: "ines", label: "Ines Varga", done: 1, total: 2 }] },
				{ id: "labels", label: "Labels", rows: [] },
			],
			breakdown: model.split,
			onBreakdown: (id) => Message.Split({ id }),
		})),
})

describe("native cycles", () => {
	it("splits any body of work on its own, under the caller's title", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SplitHarness, {})
				yield* play.expect(role("heading", { name: "Progress" })).toExist()
				yield* play.expect(Locator.text("50% of 2")).toExist()
				yield* play.fire(Locator.testId("breakdown-labels"), "press", { x: 0, y: 0 })
				yield* play.expect(Locator.text("Nothing planned in yet")).toExist()
			}),
		))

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

const ScheduleHarness = Native.component({
	name: "ScheduleHarness",
	props: Schema.Struct({}),
	model: CycleSchedule,
	message: UiSchema.TaggedEnum({ Picked: { id: Schema.String, value: Schema.String } }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ weeks: 2, cooldown: 1, start: "2026-12-07", ahead: 2 }),
	update: { Picked: ($, { id, value }) => withScheduleChoice($.model, id, value) },
	view: (h, schedule) =>
		h.view.children(
			h.text.children(scheduleNote(cycleSay(h), schedule, now)),
			SettingList(h, { props: { label: "Cycle schedule", items: scheduleItems(cycleSay(h), schedule) } }),
		),
})

describe("native cycle schedule", () => {
	it("says what runs now and draws the schedule rows", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ScheduleHarness, {})
				yield* play.expect(Locator.text("This cycle runs Dec 7 to Dec 20; the next starts Dec 28")).toExist()
				yield* play.expect(Locator.text("Cooldown")).toExist()
				yield* play.expect(Locator.text("Plan ahead")).toExist()
			}),
		))
})
