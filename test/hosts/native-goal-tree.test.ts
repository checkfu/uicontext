import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, it } from "vitest"
import type { GoalTreeOptions as WebGoalTreeOptions } from "../../src/GoalTree.ts"
import { type Goal, goalHealth, goalProgress, goalTree, type Health } from "../../src/domain/Goals.ts"
import { GoalTree, type GoalTreeOptions } from "../../src/native/GoalTree.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, role } from "./native.ts"

// Goals on a phone: each under its parent with its health rolled up, a row that opens it, and the
// worst health carried up to the parent.

parity<Accepts<GoalTreeOptions<never>, WebGoalTreeOptions>>(true)

const goals: ReadonlyArray<Goal> = [
	{ id: "reach", name: "Reach every neighborhood", parent: null, records: [] },
	{ id: "van", name: "Run the book van", parent: "reach", records: ["route", "repairs"] },
	{ id: "read", name: "Summer reading", parent: null, records: ["schools"] },
]
const work: Readonly<Record<string, { readonly health?: Health; readonly done: number; readonly total: number }>> = {
	route: { health: "onTrack", done: 3, total: 4 },
	repairs: { health: "onTrack", done: 1, total: 4 },
	schools: { done: 0, total: 2 },
}

const Message = UiSchema.TaggedEnum({ Open: { id: Schema.String } })

const Harness = Native.component({
	name: "GoalTreeHarness",
	props: Schema.Struct({}),
	model: Schema.Struct({ repairs: Schema.Literals(["onTrack", "atRisk", "offTrack"]) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ repairs: "onTrack" as const }),
	update: {
		// opening the van's goal sends its repairs off track
		Open: ($, { id }) => (id === "van" ? $.evolve({ repairs: "offTrack" }) : $.model),
	},
	view: (h, model) => {
		const of = (id: string) => (id === "repairs" ? { ...work["repairs"]!, health: model.repairs } : work[id])
		return GoalTree(h, {
			goals: goalTree(goals).map(({ goal, depth }) => ({
				id: goal.id, name: goal.name, depth, owner: "Ines", target: "Apr 2027",
				rollUp: goalHealth(goal, (r) => of(r)?.health, goals), progress: goalProgress(goal, of, goals),
			})),
			onOpen: (id) => Message.Open({ id }),
		})
	},
})

const press = { x: 0, y: 0 }

describe("native goal tree", () => {
	it("shows each goal's health, counts, owner and progress", () => {
		const s = Scene.start(Harness, {})
		s.expect(Locator.text("2 on track")).toExist()
		s.expect(Locator.text("1 without a report")).toExist()
		s.expect(Locator.text("Ines · Apr 2027")).toExist()
		s.expect(role("button", { name: /^Reach every neighborhood, On track/u })).toExist()
		s.expect(role("progressbar", { name: "Run the book van progress" })).toExist()
	})

	it("carries the worst health up to the parent", () => {
		const s = Scene.start(Harness, {})
		s.fire(Locator.testId("goal-van"), "press", press)
		s.expect(role("button", { name: /^Reach every neighborhood, Off track/u })).toExist()
		s.expect(Locator.text("1 on track, 1 off track")).toExist()
	})
})
