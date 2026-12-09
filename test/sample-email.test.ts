import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { labelledValues, markAt, pullLines, withPull } from "../src/domain/EmailParser.ts"
import { SampleEmail } from "../src/SampleEmail.ts"
import { labelledOf, SampleEmailEvents, SampleEmailMessage } from "../src/SampleEmail.core.ts"
import { eventOf } from "../src/templates/automation-builder/domain/Apps.ts"
import { emptyStep } from "../src/templates/automation-builder/domain/Workflow.ts"
import { setupOf } from "../src/templates/automation-builder/stepSetup.ts"

// A sample email to mark values in: a selection names itself from its line, marks by the text
// around it, and a labelled value marks at a click.

const body = "Hi,\n\nInvoice number: NW-4471\nAmount due: $1,290.00\nTotal: $1,290.00\n\nThanks"
const props = { from: "billing@harbor.example", subject: "Invoice NW-4471 overdue", body, marked: [] }
const at = (needle: string, from = 0) => body.indexOf(needle, from)

describe("sample email", () => {
	it("finds labelled values and where they sit", () => {
		const values = labelledValues(body)
		expect(values.map((v) => [v.label, v.value])).toEqual([["Invoice number", "NW-4471"], ["Amount due", "$1,290.00"], ["Total", "$1,290.00"]])
		expect(body.slice(values[1]!.start, values[1]!.end)).toBe("$1,290.00")
		// the second copy of a value is told apart by its own label
		expect(markAt(body, at("$1,290.00", at("Total")), at("$1,290.00", at("Total")) + 9)).toEqual({ before: "Total: ", after: "" })
		expect(pullLines(withPull("Invoice number = NW-4471\n", "Amount due", " $1,290.00 "))).toEqual([{ label: "Invoice number", value: "NW-4471" }, { label: "Amount due", value: "$1,290.00" }])
	})

	it("names a selection from its line, then marks it", () => {
		const start = at("NW-4471", at("Invoice number"))
		Story.start(SampleEmail, props)
			.send(SampleEmailMessage.Selected({ part: "body", start, end: start + 7 }))
			.send(SampleEmailMessage.ClickedMark())
			.emitted(SampleEmailEvents.RequestedMark({ label: "Invoice number", part: "body", start, end: start + 7, value: "NW-4471" }))
	})

	it("says why it can't mark", () => {
		const s = Story.start(SampleEmail, { ...props, marked: [{ label: "Invoice number", value: "NW-4471" }] })
		s.send(SampleEmailMessage.ClickedMark())
		expect(s.model.problem?.key).toBe("selectFirst")
		const start = at("NW-4471", at("Invoice number"))
		s.send(SampleEmailMessage.Selected({ part: "body", start, end: start + 7 })).send(SampleEmailMessage.ClickedMark())
		expect(s.model.problem).toEqual({ key: "taken", name: "Invoice number" })
		s.send(SampleEmailMessage.TypedName({ value: "Subject" })).send(SampleEmailMessage.ClickedMark())
		expect(s.model.problem?.key).toBe("everyEmail")
		expect(s.current.emitted).toEqual([])
		expect(labelledOf({ ...props, marked: [{ label: "Invoice number", value: "NW-4471" }] }).map((v) => v.marked)).toEqual([true, false, false])
	})

	it("marks a labelled value at a click, and part of a line opened on a phone", () => {
		const start = at("$1,290.00")
		Story.start(SampleEmail, props)
			.send(SampleEmailMessage.ClickedLabelled({ part: "body", start }))
			.emitted(SampleEmailEvents.RequestedMark({ label: "Amount due", part: "body", start, end: start + 9, value: "$1,290.00" }))
		const line = at("Amount due")
		const s = Story.start(SampleEmail, props).send(SampleEmailMessage.PressedLine({ part: "body", start: line, end: line + 21 }))
		expect([s.model.name, s.model.value]).toEqual(["Amount due", "$1,290.00"])
		s.send(SampleEmailMessage.TypedValue({ value: "1,290" })).send(SampleEmailMessage.ClickedMark())
			.emitted(SampleEmailEvents.RequestedMark({ label: "Amount due", part: "body", start: line + 13, end: line + 18, value: "1,290" }))
		expect(s.model.line).toBeNull()
	})

	it("shows the email, and only shows it when it can't change", () =>
		Effect.runPromise(Effect.gen(function* () {
			const { html } = yield* HtmlServer.renderToHtml(SampleEmail, props)
			expect(html).toContain("Invoice NW-4471 overdue")
			expect(html).toContain("Mark Invoice number: NW-4471")
			const off = yield* HtmlServer.renderToHtml(SampleEmail, { ...props, disabled: true })
			expect(off.html).not.toContain("Field name")
		})))

	it("sits beside the Email in trigger's Pull out", () => {
		const step = { ...emptyStep("mail", "trigger"), app: "email-in", event: "receive", sample: "mail-1", fields: { pull: "" } }
		const pull = setupOf(step, [step], new Map(), [], { testing: [], recent: [], connecting: null }, "w").fields?.find((f) => f.id === "pull")
		expect(pull?.email?.subject).toBe(eventOf("email-in", "receive")!.samples![0]!.values["subject"])
		expect(pull?.email?.body).toContain("Invoice number: NW-4471")
	})
})
