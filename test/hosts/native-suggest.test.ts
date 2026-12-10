import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { SuggestEvents, type SuggestProps } from "../../src/Suggest.core.ts"
import { Suggest } from "../../src/native/Suggest.ts"
import { role, run, styleOf } from "./native.ts"

// A suggestion on a phone: the browser's core (../../src/Suggest.core.ts), answered by touch.

const press = { x: 0, y: 0 }

const props: SuggestProps = {
	id: "s1",
	field: "Assignee",
	value: { value: "priya", label: "Priya Das" },
	alternatives: [{ value: "sam", label: "Sam Rivera" }],
	status: "pending",
	reason: "Priya fixed the last three checkout bugs.",
	source: "Triage",
}

describe("suggestions on native", () => {
	it("accepts with a press and holds while the answer travels", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Suggest, props)
				yield* play.fire(role("button", { name: "Accept Priya Das" }), "press", press)
				expect(play.root.emitted).toEqual([SuggestEvents.RequestedAccept({ id: "s1", value: "priya" })])
				yield* play.expect(Locator.text("Accepting…")).toExist()
				play.root.setProps({ ...props, notice: "Priya isn't on this team." })
				yield* play.expect(role("alert", { name: "Priya isn't on this team." })).toExist()
			}),
		))

	it("keeps a chip on one line, its notice under it rather than inside", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Suggest, { ...props, notice: "Priya isn't on this team." })
				const chip = play.root.get(Locator.testId("suggest-s1"))
				expect(styleOf(chip).flexWrap).toBeUndefined()
				expect(Locator.elements(chip).some((n) => n.props?.["role"] === "alert")).toBe(false)
				yield* play.expect(role("alert", { name: "Priya isn't on this team." })).toExist()
			}),
		))

	it("opens the reason in a sheet, where another value can be accepted", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Suggest, props)
				yield* play.fire(role("button", { name: "Why?" }), "press", press)
				expect(play.root.emitted).toEqual([SuggestEvents.RequestedOpenWhy({ id: "s1" })])
				yield* play.expect(Locator.text("Priya fixed the last three checkout bugs.")).toExist()
				yield* play.fire(role("button", { name: "Sam Rivera" }), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(SuggestEvents.RequestedAccept({ id: "s1", value: "sam" }))
			}),
		))

	it("undoes an applied value, dismisses, and says how one ended", () =>
		run(
			Effect.gen(function* () {
				const auto = yield* Play.make(Suggest, { ...props, status: "auto-applied" })
				yield* auto.fire(role("button", { name: "Undo" }), "press", press)
				expect(auto.root.emitted).toEqual([SuggestEvents.RequestedUndo({ id: "s1" })])
				const chip = yield* Play.make(Suggest, props)
				yield* chip.fire(role("button", { name: "Dismiss Priya Das" }), "press", press)
				expect(chip.root.emitted).toEqual([SuggestEvents.RequestedDismiss({ id: "s1" })])
				const done = yield* Play.make(Suggest, { ...props, status: "accepted" })
				yield* done.expect(Locator.text("Assignee: Priya Das · Accepted")).toExist()
			}),
		))
})
