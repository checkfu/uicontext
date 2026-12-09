import * as Native from "@effect/ui-native/Native"
import { Effect, Layer, Schema } from "effect"
import { Locator, Play } from "effect/ui/testing"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { blankDraft, draftOf, draftProblem, editField, variablesBefore } from "../src/domain/ChatWorkflow.ts"
import { WorkflowEditorEvents, WorkflowEditorLogic, WorkflowEditorMessage } from "../src/WorkflowEditor.core.ts"
import { designWorkflow, workflowApps } from "../src/templates/team-chat/domain/WorkflowDesign.ts"
import { Chat, ChatFixture } from "../src/templates/team-chat/services/Chat.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"
import { WorkflowEditor as NativeWorkflowEditor } from "../src/native/WorkflowEditor.ts"
import { themeSource } from "../src/native/Theme.ts"
import { run as runNative } from "./hosts/native.ts"

// Building a chat workflow: the editor checks the draft before it saves, steps move and change
// kind-by-kind, a form's questions name their variables, and the sample saves, publishes and drafts
// one from a sentence.

const props = { draft: blankDraft(), channels: [{ id: "general", label: "#general" }, { id: "incidents", label: "#incidents" }], apps: workflowApps }
const sample = <A, E>(effect: Effect.Effect<A, E, Chat>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Chat.sample.pipe(Layer.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(ChatFixture, "sample")))))))

describe("chat workflow builder", () => {
	it("won't save until the draft is whole, then hands it up", () => {
		const s = Story.start(WorkflowEditorLogic, props)
		s.send(WorkflowEditorMessage.PressedSave({ publish: true }))
		expect(s.current.emitted).toEqual([])
		expect(draftProblem(s.current.model.draft)).toBe("Give the workflow a name.")
		s.send(WorkflowEditorMessage.ChangedName({ value: "  Incident intake " }))
		s.send(WorkflowEditorMessage.ChangedShortcut({ value: "Report an incident" }))
		s.send(WorkflowEditorMessage.PressedAddStep({ kind: "Form" }))
		s.send(WorkflowEditorMessage.ChangedField({ index: 1, field: 0, key: "label", value: "What's broken" }))
		s.send(WorkflowEditorMessage.PressedMoveStep({ index: 1, by: -1 }))
		expect(s.current.model.draft.steps.map((x) => x._tag)).toEqual(["Form", "Message"])
		s.send(WorkflowEditorMessage.ChangedStep({ index: 1, key: "text", value: "New: {{whats_broken}}" }))
		s.send(WorkflowEditorMessage.PressedSave({ publish: true }))
		s.emitted(WorkflowEditorEvents.RequestedSave({
			publish: true,
			draft: {
				...blankDraft(), name: "Incident intake", shortcut: "Report an incident",
				steps: [
					{ _tag: "Form", title: "", fields: [{ name: "whats_broken", label: "What's broken", kind: "text", options: [], required: true }] },
					{ _tag: "Message", to: "trigger", text: "New: {{whats_broken}}" },
				],
			},
		}))
	})

	it("asks the app to draft from a sentence, and not from nothing", () => {
		const s = Story.start(WorkflowEditorLogic, props)
		s.send(WorkflowEditorMessage.PressedDesign())
		expect(s.current.emitted).toEqual([])
		s.send(WorkflowEditorMessage.ChangedDescription({ value: " File a bug from a 🐛 " }))
		s.send(WorkflowEditorMessage.PressedDesign())
		s.emitted(WorkflowEditorEvents.RequestedDesign({ description: "File a bug from a 🐛" }))
	})

	it("offers each step the trigger's variables and what earlier steps gave", () => {
		const steps = designWorkflow("When someone reacts with 🐛, file an issue", []).steps
		expect(variablesBefore(steps, 1, "reaction")).toEqual(["trigger.person", "trigger.conversation", "trigger.emoji", "trigger.message", "issue"])
		expect(variablesBefore(steps, 0, "schedule")).toEqual(["trigger.conversation"])
		expect(editField({ name: "a", label: "", kind: "text", options: [], required: false }, "options", "Low, , High", 0).options).toEqual(["Low", "High"])
	})

	it("drafts from a sentence: the trigger, the channel, and the steps", () => {
		const channels = [{ id: "eng-platform", name: "eng-platform" }]
		expect(designWorkflow("When someone reacts with 🐛, file an issue", channels)).toMatchObject({ trigger: "reaction", emoji: "🐛", steps: [{ _tag: "App", app: "Issue tracker" }, { _tag: "Message" }] })
		expect(designWorkflow("Every friday, post a digest in #eng-platform", channels)).toMatchObject({ trigger: "schedule", every: 10_080, conversation: "eng-platform", steps: [{ _tag: "Ai" }, { _tag: "Message", to: "eng-platform" }] })
		expect(designWorkflow("Ask for time off dates", channels)).toMatchObject({ trigger: "shortcut", shortcut: "Ask for time off dates", steps: [{ _tag: "Form" }, { _tag: "Message" }] })
	})

	it("saves a new workflow, publishes it, and changes it later", () =>
		sample(Effect.gen(function* () {
			const chat = yield* Chat
			const refused = yield* Effect.flip(chat.saveWorkflow({ draft: blankDraft(), publish: false }))
			expect(refused.reason).toBe("Give the workflow a name.")
			const draft = { ...blankDraft(), name: "Say hi", shortcut: "Say hi", steps: [{ _tag: "Message" as const, to: "trigger", text: "Hi, {{trigger.person}}" }] }
			const id = yield* chat.saveWorkflow({ draft, publish: true })
			const saved = (yield* chat.workflows).find((w) => w.id === id)!
			expect(saved).toMatchObject({ name: "Say hi", stage: "published", trigger: "shortcut", shortcut: "Say hi", runs: 0 })
			yield* chat.saveWorkflow({ draft: { ...draftOf(saved), name: "Say hello" }, publish: false })
			expect((yield* chat.workflows).find((w) => w.id === id)).toMatchObject({ name: "Say hello", stage: "published" })
			yield* chat.runWorkflow({ conversation: "general", workflow: id, id: "run-hi", at: "2026-12-09T10:00:00.000Z" })
			expect((yield* chat.conversation("general", 60)).messages.at(-1)!.body).toContain("Hi, ")
			expect((yield* chat.designWorkflow("Welcome people who join #design-crit")).trigger).toBe("joined")
		})))

	it("on a phone, draws each step with its variables and the step kinds to add", () =>
		runNative(Effect.gen(function* () {
			const draft = designWorkflow("When someone reacts with 🐛, file an issue", [])
			const Phone = Native.component({ name: "Phone", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never, reads: { theme: themeSource } })
				.make({ init: () => ({}), update: ($) => $.model, view: (h) => h.view.children(NativeWorkflowEditor(h, { props: { ...props, draft } })) })
			const play = yield* Play.make(Phone, {})
			yield* play.expect(Locator.testId("workflow-editor")).toExist()
			yield* play.expect(Locator.testId("wf-step-1")).toExist()
			expect(play.root.text()).toContain("1. Use a connected app")
			expect(play.root.text()).toContain("{{issue}}")
			yield* play.expect(Locator.testId("wf-add-Form")).toExist()
		})))
})
