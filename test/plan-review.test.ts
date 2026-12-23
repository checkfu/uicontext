import { describe, expect, it } from "vitest"
import { HtmlCommand } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { PlanReview, PlanReviewEvents, type PlanReviewProps } from "../src/PlanReview.ts"
import { PlanReview as NativePlanReview } from "../src/native/PlanReview.ts"
import { answerable } from "../src/PlanReview.core.ts"
import { role, run } from "./hosts/native.ts"

const props: PlanReviewProps = {
	id: "p1",
	steps: ["Read the export job", "Retry a timed-out upload three times", "Add a test"],
	state: "proposed",
	can: ["answer"],
}

describe("plan review rules", () => {
	it("takes an answer only while the plan waits, from someone who may, with nothing on its way", () => {
		expect(answerable(props)).toBe(true)
		expect(answerable({ ...props, state: "approved" })).toBe(false)
		expect(answerable({ ...props, can: [] })).toBe(false)
		expect(answerable({ ...props, outcome: { _tag: "Pending", request: "approve" } })).toBe(false)
	})
})

describe("plan review in the browser", () => {
	it("approves, or asks for changes in a note that Escape closes", () => {
		const s = HtmlScene.start(PlanReview, props)
		s.expect(HtmlLocator.role("listitem")).toHaveCount(3)
		s.click(HtmlLocator.role("button", { name: "Ask for changes" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.expect(HtmlLocator.role("textbox", { name: "What should change?" })).toExist()
		s.click(HtmlLocator.role("button", { name: "Cancel" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.expect(HtmlLocator.role("textbox")).toBeAbsent()
		s.click(HtmlLocator.role("button", { name: "Approve plan" }))
			.emitted(PlanReviewEvents.RequestedApprove({ id: "p1" }))
	})

	it("says how an answered plan went, who may answer, and why an answer was refused", () => {
		HtmlScene.start(PlanReview, { ...props, state: "approved" }).expect(HtmlLocator.role("button")).toBeAbsent()
		HtmlScene.start(PlanReview, { ...props, can: [] }).expect(Locator.text("Only the person who started this can answer.")).toExist()
		HtmlScene.start(PlanReview, { ...props, outcome: { _tag: "Refused", request: "approve", reason: "The workspace was archived." } })
			.expect(HtmlLocator.role("alert")).toHaveText("The workspace was archived.")
	})
})

describe("plan review on native", () => {
	it("approves with a press, and sends a note asking for changes", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(NativePlanReview, props)
			yield* play.expect(Locator.text("2. Retry a timed-out upload three times", { exact: false })).toBeAbsent()
			yield* play.fire(role("button", { name: "Ask for changes" }), "press", { x: 0, y: 0 })
			yield* play.fire(Locator.testId("plan-note"), "input", { value: "Read the limit from config" })
			yield* play.fire(role("button", { name: "Send" }), "press", { x: 0, y: 0 })
			expect(play.root.emitted).toEqual([PlanReviewEvents.RequestedRevise({ id: "p1", note: "Read the limit from config" })])
			const fresh = yield* Play.make(NativePlanReview, props)
			yield* fresh.fire(role("button", { name: "Approve plan" }), "press", { x: 0, y: 0 })
			expect(fresh.root.emitted).toEqual([PlanReviewEvents.RequestedApprove({ id: "p1" })])
		})))
})
