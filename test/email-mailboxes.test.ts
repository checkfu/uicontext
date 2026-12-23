import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { AutomationBuilderNative } from "../src/templates/automation-builder/native/App.ts"
import { WorkflowRoute } from "../src/templates/automation-builder/routes.ts"
import { describe, expect, it } from "vitest"
import { applies, parseEmail, templatesProblem } from "../src/domain/EmailParser.ts"
import { parsedPayload, seedMailboxes } from "../src/templates/automation-builder/domain/Mailboxes.ts"
import { emptyStep, outputsOf } from "../src/templates/automation-builder/domain/Workflow.ts"
import { addTemplate, markField, openOf } from "../src/templates/automation-builder/parserEdits.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { setupOf } from "../src/templates/automation-builder/stepSetup.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"

// Email parser mailboxes: a mailbox's templates each read the emails whose sender and subject fit,
// and a New parsed email trigger starts with the fields the reading template pulled out.

const run = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: WorkflowRoute }), Layer.succeed(SampleLatency, 0))
const phone = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<typeof layers>>) => effect.pipe(Effect.scoped, Effect.provide(layers), Effect.runPromise)
const press = { x: 0, y: 0 }

const box = seedMailboxes[0]!
const email = (id: string) => box.emails.find((e) => e.id === id)!

describe("email parser mailboxes", () => {
	it("picks the template by sender or subject, and reads its fields", () => {
		const receipt = { from: email("e3").from, subject: email("e3").subject, body: email("e3").body }
		expect(parseEmail(box.templates, receipt)).toMatchObject({ template: { name: "Receipts" }, values: { order: "NW-77812", total_paid: "$412.50" } })
		expect(parsedPayload(box, email("e2"))).toMatchObject({ template: "Overdue notices", invoice_number: "NW-4502", amount_due: "$86.40" })
		// a newsletter from the same sender fits no template's subject
		expect(parsedPayload(box, email("e0"))).toBeNull()
		expect(applies({ ...box.templates[0]!, pulls: [] }, receipt)).toBe(false)
		expect(templatesProblem([{ ...box.templates[0]!, name: " " }])).toBe("Name every template.")
		expect(templatesProblem([{ ...box.templates[0]!, pulls: [box.templates[0]!.pulls[0]!, box.templates[0]!.pulls[0]!] }])).toContain("two fields")
	})

	it("marks a value into the open template, or a new one for the sender", () => {
		const news = email("e0")
		const start = news.body.indexOf("Harbor")
		const made = markField([], undefined, news, "Company", "body", start, start + 6)
		expect(made).toMatchObject({ open: "t1", templates: [{ name: "Template 1", fromContains: "harbor.example", pulls: [{ name: "company", before: "note on what changed at " }] }] })
		expect(openOf(box.templates, null, email("e3"))?.name).toBe("Receipts")
		expect(addTemplate(box.templates, news)).toMatchObject({ open: "t3" })
	})

	it("starts a New parsed email trigger with the fields its mailbox reads", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const w = yield* workflows.get("support-summary")
			const trigger = { ...emptyStep("mail", "trigger"), app: "email-in", event: "parsed", fields: { mailbox: "mb-1" } }
			yield* workflows.saveSteps(w.id, [trigger, ...w.steps.slice(1)])
			const tested = yield* workflows.testStep(w.id, "mail", "2026-12-02T09:00:00Z")
			expect(tested.output).toMatchObject({ template: "Receipts", order: "NW-77812" })
			expect(outputsOf({ ...trigger, test: tested }).map((o) => o.label)).toEqual(expect.arrayContaining(["Template", "Order", "Total paid"]))
			const setup = setupOf(trigger, [trigger], new Map(), [], { testing: [], recent: [], connecting: null, mailboxes: yield* workflows.mailboxes }, w.id)
			expect(setup.fields?.find((f) => f.id === "mailbox")?.options?.map((o) => o.label)).toEqual(["Supplier invoices", "Lead forms"])
			yield* workflows.saveSteps(w.id, [{ ...trigger, fields: { mailbox: "mb-2" } }, ...w.steps.slice(1)])
			expect((yield* workflows.testStep(w.id, "mail", "2026-12-02T09:00:00Z")).error).toContain("No email in Lead forms")
		})))

	it("makes, saves and deletes mailboxes, saying why when it can't", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const id = yield* workflows.createMailbox("Orders")
			expect((yield* Effect.flip(workflows.createMailbox("orders"))).reason).toContain("already have")
			expect((yield* Effect.flip(workflows.saveTemplates(id, [{ id: "t1", name: "", fromContains: "", subjectContains: "", pulls: [] }]))).reason).toBe("Name every template.")
			yield* workflows.pasteEmail(id, { from: "shop@store.example", subject: "Order 12", body: "Order: 12" })
			expect((yield* workflows.mailboxes).find((b) => b.id === id)?.emails[0]).toMatchObject({ subject: "Order 12", pasted: true })
			yield* workflows.deleteMailbox(id)
			expect((yield* workflows.mailboxes).some((b) => b.id === id)).toBe(false)
		})))

	it("pastes a sample on a phone", () =>
		phone(Effect.gen(function* () {
			const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
			const router = yield* Router.Router
			yield* router.navigate("/parser?mailbox=mb-2")
			yield* play.fire(Locator.testId("parser-paste"), "press", press)
			yield* play.fire(Locator.testId("parser-paste-from"), "input", { value: "forms@site.example" })
			yield* play.fire(Locator.testId("parser-paste-subject"), "input", { value: "New lead" })
			yield* play.fire(Locator.testId("parser-paste-body"), "input", { value: "Name: Ada Park\nCompany: Lumen" })
			yield* play.fire(Locator.testId("parser-paste-add"), "press", press)
			yield* play.expect(Locator.text("Sample added.")).toExist()
			yield* play.expect(Locator.text("New lead", { exact: false })).toExist()
		})))
})
