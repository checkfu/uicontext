import * as Native from "@effect/ui-native/Native"
import { Locator, Play, Scene } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { AgentEditorEvents, type AgentEditorProps, insertToken } from "../../src/AgentEditor.core.ts"
import type { AgentRowOptions as WebAgentRowOptions, PinnedAgent as WebPinnedAgent } from "../../src/AgentList.ts"
import { AgentEditor } from "../../src/native/AgentEditor.ts"
import { AgentList, type AgentRowOptions, AgentRow, type PinnedAgent } from "../../src/native/AgentList.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, role, run, styleOf } from "./native.ts"

// An agent's settings and the list of agents on a phone: the browser's rules (../../src/AgentEditor.core.ts)
// drawn as grouped sections, and the browser's list rows.

parity<Accepts<AgentRowOptions<never>, Omit<WebAgentRowOptions<never>, "style">>>(true)
parity<Accepts<PinnedAgent, WebPinnedAgent>>(true)

const press = { x: 0, y: 0 }

const props: AgentEditorProps = {
	id: "digest",
	name: "Weekly digest",
	instructions: { value: "Summarize what changed.", tokens: [{ insert: "{Page}", label: "Page" }] },
	choices: [
		{
			id: "trigger",
			label: "Runs",
			value: "manual",
			options: [
				{ value: "manual", label: "When you run it" },
				{ value: "schedule", label: "On a schedule" },
			],
		},
	],
	tools: { items: [{ id: "edit", label: "Edit pages", on: false }] },
	knowledge: { label: "Pages it can open", items: [{ id: "launch", label: "Launch plan", detail: "Can edit" }], addLabel: "Share a page" },
	can: ["edit", "delete"],
	deletion: { consequences: "Every page it held is closed to it.", confirmName: true },
}

describe("agent settings on native", () => {
	it("saves typed text from the bar, and asks at once for a choice or a tool", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentEditor, props)
				yield* play.expect(role("heading", { name: "Weekly digest" })).toExist()
				yield* play.fire(Locator.testId("agent-instructions"), "input", { value: "Summarize what changed this week." })
				yield* play.expect(Locator.text("1 unsaved change")).toExist()
				yield* play.fire(role("button", { name: "Save changes" }), "press", press)
				expect(play.root.emitted).toEqual([AgentEditorEvents.RequestedSave({ id: "digest", name: undefined, description: undefined, instructions: "Summarize what changed this week." })])
				yield* play.fire(role("radio", { name: "On a schedule" }), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(AgentEditorEvents.RequestedChoice({ id: "digest", choice: "trigger", value: "schedule" }))
				yield* play.fire(role("switch", { name: "Edit pages" }), "change", { checked: true })
				expect(play.root.emitted.at(-1)).toEqual(AgentEditorEvents.RequestedTool({ id: "digest", tool: "edit", on: true }))
				yield* play.fire(role("button", { name: "Remove Launch plan" }), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(AgentEditorEvents.RequestedRemoveKnowledge({ id: "digest", source: "launch" }))
			}),
		))

	it("deletes only once the name is typed", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentEditor, props)
				yield* play.fire(Locator.testId("agent-delete"), "press", press)
				yield* play.expect(Locator.text("Every page it held is closed to it.")).toExist()
				yield* play.fire(Locator.testId("agent-confirm-name"), "input", { value: "Weekly digest" })
				yield* play.fire(role("button", { name: "Delete" }), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(AgentEditorEvents.RequestedDelete({ id: "digest" }))
			}),
		))

	it("reads only when it can't edit, and shows the app's refusal", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentEditor, { ...props, can: [], readOnly: { tone: "info", text: "Only its owner can change it." }, outcome: { _tag: "Refused", request: "save", reason: "The name is taken." } })
				yield* play.expect(Locator.text("Only its owner can change it.")).toExist()
				yield* play.expect(Locator.text("The name is taken.")).toExist()
				yield* play.expect(Locator.testId("agent-delete")).toBeAbsent()
				yield* play.expect(role("button", { name: "Remove Launch plan" })).toBeAbsent()
			}),
		))

	it("puts a field at the caret with a space either side", () => {
		expect(insertToken("Read the page", 4, "{Page}")).toEqual({ text: "Read {Page} the page", caret: 11 })
		expect(insertToken("Read", -1, "{Page}")).toEqual({ text: "Read {Page}", caret: 11 })
	})
})

const Agents = Native.component({ name: "Agents", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never, reads: { theme: themeSource } }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		AgentList(h, { label: "Agents", testID: "agents" }, [
			AgentRow(h, { key: "digest", name: "Weekly digest", persona: { shape: "drop", color: "teal" }, stamp: "Mon", preview: "Every week · Paused", unread: true }),
			AgentRow(h, { key: "triage", name: "Triage", persona: { shape: "hexagon", color: "amber" }, preview: "When a page is added under Requests", last: true }),
		]),
})

describe("agent list on native", () => {
	it("reads each row once: name, unread, when and status", () => {
		const s = Scene.start(Agents, {})
		expect(styleOf(s.get(Locator.testId("agent-digest"))).accessibilityLabel).toBe("Weekly digest, unread, Mon, Every week · Paused")
		expect(styleOf(s.get(Locator.testId("agents"))).accessibilityLabel).toBe("Agents")
	})
})
