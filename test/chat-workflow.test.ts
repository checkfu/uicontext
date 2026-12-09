import * as Native from "@effect/ui-native/Native"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Layer, Schema } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import { answersFor, everyLabel, fillVariables, stepLine, triggerLine, type WorkflowFormField, workflowProblem } from "../src/domain/ChatWorkflow.ts"
import { WorkflowForm as NativeWorkflowForm } from "../src/native/WorkflowForm.ts"
import { themeSource } from "../src/native/Theme.ts"
import { Chat, ChatFixture } from "../src/templates/team-chat/services/Chat.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"
import { run as runNative } from "./hosts/native.ts"

// Workflows in a team chat: a shortcut starts one, a form stops it until the person answers, their
// answers fill the next steps, and skipping the form cancels the run.

const fields: ReadonlyArray<WorkflowFormField> = [
	{ name: "what", label: "What's broken", kind: "text", options: [], required: true },
	{ name: "severity", label: "Severity", kind: "choice", options: ["SEV1", "SEV2"], required: true },
	{ name: "impact", label: "Who's affected", kind: "long", options: [], required: false },
]
const at = "2026-12-09T10:00:00.000Z"
const sample = <A, E>(effect: Effect.Effect<A, E, Chat>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Chat.sample.pipe(Layer.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(ChatFixture, "sample")))))))

describe("chat workflows", () => {
	it("checks a form's answers: required, and a choice among its options", () => {
		expect(answersFor(fields, { severity: "SEV1" })).toEqual({ problem: "What's broken is required.", field: "what" })
		expect(answersFor(fields, { what: "Login", severity: "SEV9" })).toEqual({ problem: "Severity: pick one of the options.", field: "severity" })
		expect(answersFor(fields, { what: " Login ", severity: "SEV2" })).toEqual({ answers: { what: "Login", severity: "SEV2", impact: "" } })
	})

	it("fills variables, says what a step does, and won't publish an empty one", () => {
		expect(fillVariables("New: {{ what }} ({{severity}}){{nope}}", { what: "Login", severity: "SEV1" })).toBe("New: Login (SEV1)")
		expect(stepLine({ _tag: "Form", title: "Incident details", fields })).toBe("Ask for Incident details (3 fields)")
		expect(stepLine({ _tag: "Message", to: "general", text: "hi" }, (id) => `#${id}`)).toBe("Send a message to #general")
		expect(workflowProblem([])).toBe("Add a step.")
		expect(workflowProblem([{ _tag: "Message", to: "trigger", text: " " }])).toBe("Step 1: the message is empty.")
	})

	it("runs a shortcut until its form, then posts with the answers", () =>
		sample(Effect.gen(function* () {
			const chat = yield* Chat
			yield* chat.runWorkflow({ conversation: "incidents", workflow: "incident", id: "run-1", at })
			const [form] = yield* chat.workflowForms
			expect(form).toMatchObject({ run: "run-1", title: "Incident details", conversation: "incidents" })
			expect((yield* chat.workflowRuns)[0]).toMatchObject({ stage: "waiting", step: 1, steps: 3 })
			yield* chat.answerWorkflowForm({ run: "run-1", answers: { what: "Checkout is down", severity: "SEV1: customers can't work", impact: "" }, at })
			expect(yield* chat.workflowForms).toEqual([])
			expect((yield* chat.workflowRuns)[0]).toMatchObject({ stage: "succeeded", step: 3 })
			const posted = (yield* chat.conversation("incidents", 60)).messages.at(-1)!
			expect(posted.actor.name).toBe("Incident intake")
			expect(posted.body).toContain("**New incident: Checkout is down**")
			expect(posted.body).toMatch(/Tracked as ISS-\d+/u)
			expect(posted.body).not.toContain("{{")
			expect((yield* chat.workflows).find((w) => w.id === "incident")!.runs).toBe(4)
		})))

	it("cancels a run when its form is skipped, and won't start an unpublished workflow", () =>
		sample(Effect.gen(function* () {
			const chat = yield* Chat
			yield* chat.runWorkflow({ conversation: "incidents", workflow: "incident", id: "run-2", at })
			yield* chat.cancelWorkflowRun({ run: "run-2", at })
			expect(yield* chat.workflowForms).toEqual([])
			expect((yield* chat.workflowRuns)[0]!.stage).toBe("canceled")
			expect((yield* Effect.flip(chat.answerWorkflowForm({ run: "run-2", answers: {}, at }))).reason).toBe("This form isn't waiting anymore.")
			expect((yield* Effect.flip(chat.runWorkflow({ conversation: "general", workflow: "time-off", id: "run-3", at }))).reason).toBe("That workflow isn't published.")
			yield* chat.setWorkflowStage({ id: "standup-digest", stage: "published" })
			expect((yield* chat.workflows).find((w) => w.id === "standup-digest")!.stage).toBe("published")
		})))

	it("says what starts each one", () => {
		expect(triggerLine({ trigger: "reaction", shortcut: "", emoji: "🐛", conversation: "" })).toBe("When someone reacts with 🐛")
		expect(triggerLine({ trigger: "shortcut", shortcut: "Report an incident", conversation: "" })).toBe("From a shortcut: Report an incident")
		expect(triggerLine({ trigger: "joined", shortcut: "", conversation: "design-crit" }, (id) => `#${id}`)).toBe("When someone joins #design-crit")
		expect(triggerLine({ trigger: "schedule", shortcut: "", every: 1_440, conversation: "eng" }, (id) => `#${id}`)).toBe("Every day in #eng")
		expect(everyLabel(1_440)).toBe("Every day")
		expect(everyLabel(120)).toBe("Every 2 hours")
	})

	it("runs on its trigger: someone added to the channel, a reaction, and the schedule", () =>
		Effect.gen(function* () {
			const chat = yield* Chat
			const last = (id: string) => Effect.map(chat.conversation(id, 60), (c) => c.messages.at(-1)!)
			yield* chat.addMembers("design-crit", ["lena"])
			expect((yield* last("design-crit")).body).toContain("Welcome, Lena Fischer!")
			yield* chat.react({ message: "eng-platform-2", emoji: "🐛", on: true })
			const filed = yield* last("eng-platform")
			expect(filed.actor.name).toBe("File a bug from a 🐛")
			expect(filed.body).toMatch(/^Maya Chen flagged a bug\. Filed as ISS-\d+/u)
			// another emoji starts nothing
			yield* chat.react({ message: "eng-platform-2", emoji: "🎉", on: true })
			expect((yield* last("eng-platform")).id).toBe(filed.id)
			// the stand-up is due a few seconds after the sample starts, then a day later
			yield* TestClock.adjust("20 seconds")
			expect((yield* last("eng-platform")).body).toContain("Stand-up time.")
			const standup = (yield* chat.workflows).find((w) => w.id === "standup")!
			expect(standup.runs).toBe(23)
			expect(Date.parse(standup.nextAt!) - Date.parse(standup.lastRunAt!)).toBe(86_400_000)
		}).pipe(
			Effect.provide(Chat.sample),
			Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(ChatFixture, "sample"), TestClock.layer())),
			Effect.runPromise,
		))

	it("on a phone, the form says who asks and marks what may be left empty", () =>
		runNative(Effect.gen(function* () {
			const Phone = Native.component({ name: "Phone", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never, reads: { theme: themeSource } })
				.make({ init: () => ({}), update: ($) => $.model, view: (h) => h.view.children(NativeWorkflowForm(h, {
					props: { title: "Incident details", workflow: "Incident intake", fields },
				})) })
			const play = yield* Play.make(Phone, {})
			yield* play.expect(Locator.testId("workflow-form")).toExist()
			expect(play.root.text()).toContain("Incident intake asks you to fill this out.")
			expect(play.root.text()).toContain("Who's affected (optional)")
		})))
})
