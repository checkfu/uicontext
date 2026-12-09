import { describe, expect, it } from "vitest"
import { extract, markOf, parseWith, pullsFrom } from "../src/domain/EmailParser.ts"
import { eventOf } from "../src/templates/automation-builder/domain/Apps.ts"
import { emptyStep, outputOf, outputsOf, problemOf } from "../src/templates/automation-builder/domain/Workflow.ts"
import { setupOf } from "../src/templates/automation-builder/stepSetup.ts"

// The Email in trigger's parser: a value marked in a sample is found in the next email of its kind.

const [first, second] = eventOf("email-in", "receive")!.samples!
const trigger = (fields: Record<string, string>, sample: string | null = "mail-1") => ({ ...emptyStep("mail", "trigger"), app: "email-in", event: "receive", sample, fields })

describe("email parser", () => {
	it("marks a value by the text around it, and finds the next email's value there", () => {
		const body = first!.values["body"]!
		expect(markOf(body, "$1,290.00")).toEqual({ before: "Amount due: ", after: "" })
		expect(extract(second!.values["body"]!, { before: "Amount due: ", after: "" })).toBe("$86.40")
		const { pulls } = pullsFrom("Invoice number = NW-4471\nAmount due = $1,290.00", first!.values)
		expect(parseWith(pulls, second!.values)).toEqual({ invoice_number: "NW-4502", amount_due: "$86.40" })
	})

	it("says what's wrong with a line", () => {
		expect(pullsFrom("Invoice", first!.values).problem).toContain("as a name, then =")
		expect(pullsFrom("Subject = x", first!.values).problem).toBe(`Every email has "subject" already. Pick another name.`)
		expect(pullsFrom("Total = $5", first!.values).problem).toContain(`"$5" isn't in the sample email`)
	})

	it("adds the pulled fields to the trigger's data, each sample giving its own", () => {
		const step = trigger({ pull: "Invoice number = NW-4471\nDue date = Nov 18, 2026" })
		expect(outputsOf(step).map((o) => o.path)).toEqual(["from", "subject", "body", "invoice_number", "due_date"])
		expect(outputOf({ ...step, sample: "mail-2" })).toMatchObject({ invoice_number: "NW-4502", due_date: "Dec 1, 2026" })
		const bad = trigger({ pull: "Total = $5" })
		expect(problemOf(bad, [bad], [])).toBe("Fix the fields to pull out")
		expect(setupOf(bad, [bad], new Map(), [], { testing: [], recent: [], connecting: null }, "w").fields?.find((f) => f.id === "pull")?.error).toContain("isn't in the sample email")
	})
})
