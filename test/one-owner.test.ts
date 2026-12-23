import { describe, it } from "vitest"
import { HtmlCommand } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { EvalCompare, EvalCompareEvents, type EvalCase } from "../src/EvalCompare.ts"
import { RecurrenceEditor, RecurrenceEditorEvents, weekdayMornings } from "../src/RecurrenceEditor.ts"
import { RetrievalResults, RetrievalResultsEvents } from "../src/RetrievalResults.ts"
import { EnterNew } from "../src/Motion.ts"
import { ShiftPlanner, ShiftPlannerEvents } from "../src/ShiftPlanner.ts"

// The app owns each piece's value. A piece asks for a change; when the app keeps the old value
// (a scene never changes props), the piece still shows the old value.

describe("eval compare", () => {
	const variants = [{ id: "a", name: "A" }, { id: "b", name: "B" }]
	const cases: ReadonlyArray<EvalCase> = [{ id: "1", input: "x", outputs: { a: { text: "" }, b: { text: "" } } }]

	it("asks for a verdict and keeps showing the app's", () => {
		// the cases list settles what's already there; it runs as long as the list is shown
		const s = HtmlScene.start(EvalCompare, { label: "Run", variants, cases, value: { "1": "b" } }).expectMount(EnterNew({ key: "" }))
		const a = HtmlLocator.role("radio", { name: "A" })
		s.click(a)
			.emitted(EvalCompareEvents.RequestedChange({ value: { "1": "a" } }))
			.expect(a).toBeChecked(false)
			.expect(HtmlLocator.role("radio", { name: "B" })).toBeChecked()
	})
})

describe("retrieval results", () => {
	const chunks = [{ id: "c1", source: "Policy.pdf", text: "Refunds within 30 days.", score: 0.9 }]

	it("asks to exclude a passage and keeps it in until the app agrees", () => {
		const s = HtmlScene.start(RetrievalResults, { label: "Sources", query: "refund", chunks, value: [] }).expectMount(EnterNew({ key: "" }))
		s.click(HtmlLocator.role("button", { name: "Exclude" }))
			.emitted(RetrievalResultsEvents.RequestedChange({ value: ["c1"] }))
			.expect(HtmlLocator.role("button", { name: "Exclude" })).toHaveAttribute("aria-pressed", "false")
	})
})

describe("shift planner", () => {
	const props = {
		label: "Week",
		days: ["2026-03-02", "2026-03-03"],
		people: [{ id: "p1", name: "Ada" }],
		value: [{ id: "a", person: "p1", day: "2026-03-02", start: "09:00", end: "17:00" }],
		locale: "en-GB",
	}

	it("asks to remove a shift and keeps it until the app agrees", () => {
		const s = HtmlScene.start(ShiftPlanner, props)
		const filled = Locator.and(HtmlLocator.role("gridcell"), Locator.not(Locator.attr("aria-label")))
		s.keydown(filled, "Delete")
			.emitted(ShiftPlannerEvents.RequestedChange({ value: [] }))
			.expect(Locator.text("09:00", { exact: false })).toExist()
	})

	it("asks to change a shift's start and keeps the old time", () => {
		const s = HtmlScene.start(ShiftPlanner, props)
		s.click(Locator.text("09:00", { exact: false }))
			.resolve(HtmlCommand.Focus, { found: true })
			.change(HtmlLocator.label("Starts"), "10:00")
			.emitted(ShiftPlannerEvents.RequestedChange({ value: [{ ...props.value[0]!, start: "10:00" }] }))
			.expect(HtmlLocator.label("Starts")).toHaveValue("09:00")
	})
})

describe("recurrence editor", () => {
	const rule = weekdayMornings("2026-03-02")
	const props = { label: "Standup", value: rule, from: "2026-03-04T08:00", locale: "en-US" }
	const cron = HtmlLocator.label("Cron")

	it("asks for a new interval and keeps the app's rule", () => {
		const s = HtmlScene.start(RecurrenceEditor, props)
		s.type(Locator.attr("max", "99"), "2")
			.emitted(RecurrenceEditorEvents.RequestedChange({ value: { ...rule, interval: 2 } }))
			.expect(HtmlLocator.role("status")).toHaveText("Every weekday at 9:00 AM")
	})

	it("keeps a cron line while it's typed, then shows the app's rule again", () => {
		const s = HtmlScene.start(RecurrenceEditor, props)
		s.type(cron, "0 8 * * 1-5")
			.emitted(RecurrenceEditorEvents.RequestedChange({ value: { ...rule, times: ["08:00"] } }))
			.expect(cron).toHaveValue("0 8 * * 1-5")
			.expect(HtmlLocator.role("status")).toHaveText("Every weekday at 9:00 AM")
			.blur(cron)
			.expect(cron).toHaveValue("0 9 * * 1-5")
	})
})
