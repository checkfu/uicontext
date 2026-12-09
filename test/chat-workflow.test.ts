import * as Native from "@effect/ui-native/Native"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Layer, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { answersFor, fillVariables, stepLine, type WorkflowFormField, workflowProblem } from "../src/domain/ChatWorkflow.ts"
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
