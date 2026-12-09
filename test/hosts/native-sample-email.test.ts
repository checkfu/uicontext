import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { SampleEmailEvents } from "../../src/SampleEmail.core.ts"
import { SampleEmail } from "../../src/native/SampleEmail.ts"
import { run } from "./native.ts"

// A sample email on a phone: a labelled value marks at a tap, and any line opens a sheet to mark
// part of it under a name.

const press = { x: 0, y: 0 }
const body = "Hi,\n\nInvoice number: NW-4471\nAmount due: $1,290.00"
const props = { from: "billing@harbor.example", subject: "Invoice NW-4471 overdue", body, marked: [] }

describe("sample email on native", () => {
	it("marks a labelled value at a tap, and part of a line from its sheet", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SampleEmail, props)
				const amount = body.indexOf("$1,290.00")
				yield* play.fire(Locator.testId(`sample-email-mark-body-${amount}`), "press", press)
				expect(play.root.emitted).toEqual([SampleEmailEvents.RequestedMark({ label: "Amount due", part: "body", start: amount, end: amount + 9, value: "$1,290.00" })])
				const line = body.indexOf("Invoice number")
				yield* play.fire(Locator.testId(`sample-email-line-body-${line}`), "press", press)
				yield* play.fire(Locator.testId("sample-email-value"), "input", { value: "4471" })
				yield* play.fire(Locator.testId("sample-email-mark"), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(SampleEmailEvents.RequestedMark({ label: "Invoice number", part: "body", start: line + 19, end: line + 23, value: "4471" }))
			}),
		))
})
