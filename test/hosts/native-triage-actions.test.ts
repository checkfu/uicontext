import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { only } from "../../src/Emit.ts"
import { TriageActions } from "../../src/native/TriageActions.ts"
import { TriagePanel } from "../../src/TriageActions.core.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { run } from "./native.ts"

// Triage on a phone: a button opens its sheet, the sheet's button decides.

const Message = UiSchema.TaggedEnum({ Opened: { panel: Schema.NullOr(TriagePanel) }, Said: { text: Schema.String } })

const Harness = Native.component({
	name: "TriageHarness",
	model: Schema.Struct({ open: Schema.NullOr(TriagePanel), said: Schema.String }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ open: null, said: "" }),
	update: { Opened: ($, { panel }) => $.evolve({ open: panel }), Said: ($, { text }) => $.evolve({ said: text }) },
	view: (h, model) =>
		h.view.children(
			h.text.prop("testID", "said").children(`${model.open ?? "closed"} ${model.said}`),
			TriageActions(h, {
				key: "t",
				props: { subject: "LAB-148", open: model.open, now: "2026-12-09T22:10" },
				onEmit: only({ RequestedPanel: ({ panel }) => Message.Opened({ panel }), Declined: ({ note, subscribe }) => Message.Said({ text: `declined ${note} ${subscribe}` }) }),
			}),
		),
})

const press = { x: 0, y: 0 }

describe("native triage actions", () => {
	it("declines from its sheet", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Harness, {})
				const said = () => Locator.textOf(play.root.get(Locator.testId("said")))
				yield* play.fire(Locator.testId("triage-decline"), "press", press)
				expect(said()).toBe("decline ")
				yield* play.fire(Locator.testId("triage-confirm"), "press", press)
				expect(said()).toBe("closed declined  true")
			}),
		))
})

const Duplicate = Native.component({
	name: "TriageDuplicateHarness",
	model: Schema.Struct({ open: Schema.NullOr(TriagePanel), said: Schema.String }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ open: null, said: "" }),
	update: { Opened: ($, { panel }) => $.evolve({ open: panel }), Said: ($, { text }) => $.evolve({ said: text }) },
	view: (h, model) =>
		h.view.children(
			h.text.prop("testID", "said").children(`${model.open ?? "closed"} ${model.said}`),
			TriageActions(h, {
				key: "t",
				props: {
					subject: "LAB-151 CSV export misses the final line", open: model.open,
					fields: [{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }] }],
					duplicateOf: { id: "LAB-148", subject: "LAB-148 Export drops the last row", meta: "Reported by Ines" },
				},
				onEmit: only({
					RequestedPanel: ({ panel }) => Message.Opened({ panel }),
					RequestedDuplicate: () => Message.Opened({ panel: "duplicate" }),
					Accepted: ({ values }) => Message.Said({ text: `accepted ${values.status}` }),
					MarkedDuplicate: ({ of }) => Message.Said({ text: `marked ${of}` }),
				}),
			}),
		),
})

describe("native triage: where it lands, and duplicates", () => {
	it("accepts with its chips' values, and marks a duplicate after showing the original", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Duplicate, {})
				const said = () => Locator.textOf(play.root.get(Locator.testId("said")))
				yield* play.fire(Locator.testId("triage-accept"), "press", press)
				expect(play.root.text()).toContain("Status: Todo")
				yield* play.fire(Locator.testId("triage-confirm"), "press", press)
				expect(said()).toBe("closed accepted todo")
				yield* play.fire(Locator.testId("triage-duplicate"), "press", press)
				expect(play.root.text()).toContain("Duplicate of")
				expect(play.root.text()).toContain("LAB-148 Export drops the last row")
				yield* play.fire(Locator.testId("triage-confirm-duplicate"), "press", press)
				expect(said()).toBe("closed marked LAB-148")
			}),
		))
})
