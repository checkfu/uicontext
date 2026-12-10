import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { InlineCreateEvents, type InlineCreateProps } from "../../src/InlineCreate.core.ts"
import { InlineCreate } from "../../src/native/InlineCreate.ts"
import { role, run } from "./native.ts"

// Inline create on a phone: the browser's core (../../src/InlineCreate.core.ts), by touch.

const press = { x: 0, y: 0 }

const props: InlineCreateProps = {
	id: "ENG-7",
	label: "Add sub-issue",
	fields: [{ key: "priority", label: "Priority", kind: "select", empty: "No priority", options: [{ value: "high", label: "High" }, { value: "low", label: "Low" }] }],
	values: { priority: "high" },
}

describe("inline create on native", () => {
	it("opens, creates from the return key, keeps the card, and picks a chip from its sheet", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(InlineCreate, props)
				yield* play.fire(role("button", { name: "Add sub-issue" }), "press", press)
				yield* play.fire(Locator.testId("inline-create-ENG-7-title"), "input", { value: "Round each line" })
				yield* play.fire(Locator.testId("inline-create-ENG-7-title"), "submit", { value: "Round each line" })
				yield* play.expect(Locator.testId("inline-create-ENG-7-card")).toExist()
				yield* play.fire(role("button", { name: "Priority: High" }), "press", press)
				yield* play.fire(role("radio", { name: "Low" }), "press", press)
				yield* play.fire(Locator.testId("inline-create-ENG-7-title"), "input", { value: "Sum after" })
				yield* play.fire(role("button", { name: "Create" }), "press", press)
				yield* play.fire(role("button", { name: "Done" }), "press", press)
				yield* play.expect(role("button", { name: "Add sub-issue" })).toExist()
				expect(play.root.emitted).toEqual([
					InlineCreateEvents.RequestedCreate({ request: "ENG-7:create:1", title: "Round each line", description: "", values: { priority: "high" } }),
					InlineCreateEvents.RequestedCreate({ request: "ENG-7:create:2", title: "Sum after", description: "", values: { priority: "low" } }),
				])
			}),
		))
})
