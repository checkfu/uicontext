import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { conditionsFromGroups, encodeConditions, StepPanelEvents, type StepPanelProps } from "../../src/StepPanel.core.ts"
import { StepPanel } from "../../src/native/StepPanel.ts"
import { role, run } from "./native.ts"

// One step's setup on a phone: the browser's props and events (../../src/StepPanel.core.ts), by touch.

const press = { x: 0, y: 0 }

const props: StepPanelProps = {
	id: "contact", title: "2. Create contact", can: ["test", "connect", "change"],
	app: { value: "crm", options: [{ value: "crm", label: "Pipeline CRM" }] },
	event: { value: "contact", options: [{ value: "contact", label: "Create contact" }] },
	account: { value: "sales", options: [{ value: "sales", label: "sales@example.com" }] },
	fields: [
		{ id: "email", label: "Email", kind: "text", value: "Hi {{form.email}}", required: true },
		{ id: "notify", label: "Tell the owner", kind: "boolean", value: "false", hint: "Emails them the new contact." },
	],
	data: [{ step: "form", label: "1. New form response", fields: [{ path: "email", label: "Email", sample: "dana@example.com" }, { path: "plan", label: "Plan" }] }],
	test: { note: "Testing creates a real contact." },
}

describe("step panel on native", () => {
	it("opens on Configure once setup is done, and edits text around a pill", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(StepPanel, props)
				yield* play.expect(Locator.testId("step-field-email-0")).toExist()
				yield* play.fire(Locator.testId("step-field-email-0"), "input", { value: "Hello " })
				expect(play.root.emitted.at(-1)).toEqual(StepPanelEvents.RequestedField({ id: "contact", field: "email", value: "Hello {{form.email}}" }))
				yield* play.fire(role("button", { name: "Remove Email" }), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(StepPanelEvents.RequestedField({ id: "contact", field: "email", value: "Hi " }))
			}),
		))

	it("renames the step, and asks nothing when the name is blank or the same", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(StepPanel, { ...props, can: ["rename"] })
				yield* play.fire(Locator.testId("step-rename"), "press", press)
				yield* play.fire(Locator.testId("step-name"), "input", { value: "   " })
				yield* play.fire(Locator.testId("step-name"), "submit", {})
				expect(play.root.emitted).toEqual([])
				yield* play.fire(Locator.testId("step-rename"), "press", press)
				yield* play.fire(Locator.testId("step-name"), "input", { value: " Add to CRM " })
				yield* play.fire(Locator.testId("step-name-done"), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(StepPanelEvents.RequestedRename({ id: "contact", title: "Add to CRM" }))
				const locked = yield* Play.make(StepPanel, props)
				yield* locked.expect(Locator.testId("step-rename")).toBeAbsent()
			}),
		))

	it("inserts data from an earlier step and flips a switch", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(StepPanel, props)
				yield* play.fire(Locator.testId("step-insert-email"), "press", press)
				yield* play.fire(Locator.testId("step-data-form-plan"), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(StepPanelEvents.RequestedField({ id: "contact", field: "email", value: "Hi {{form.email}}{{form.plan}}" }))
				yield* play.expect(Locator.text("Tell the owner")).toHaveCount(1)
				yield* play.expect(Locator.text("Emails them the new contact.")).toHaveCount(1)
				yield* play.fire(Locator.testId("step-switch-notify"), "change", { checked: true })
				expect(play.root.emitted.at(-1)).toEqual(StepPanelEvents.RequestedField({ id: "contact", field: "notify", value: "true" }))
			}),
		))

	it("tests the step, then continues to the next one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(StepPanel, props)
				yield* play.fire(Locator.testId("step-continue"), "press", press)
				yield* play.fire(Locator.testId("step-test"), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(StepPanelEvents.RequestedTest({ id: "contact" }))
				const tested = yield* Play.make(StepPanel, { ...props, test: { status: "succeeded", fields: [{ label: "Contact ID", value: "c_8124" }] } })
				yield* tested.fire(Locator.testId("step-continue"), "press", press)
				yield* tested.expect(Locator.text("c_8124")).toExist()
				const checked = yield* Play.make(StepPanel, { ...props, test: { status: "succeeded", checks: { label: "Test cases", items: [{ label: "Case 1 on Fast", passed: false, detail: "label was “billing”, wanted “bug”" }] } } })
				yield* checked.fire(Locator.testId("step-continue"), "press", press)
				yield* checked.expect(Locator.text("Case 1 on Fast")).toExist()
				yield* checked.expect(Locator.text("Fails")).toExist()
				yield* checked.expect(Locator.text("label was “billing”, wanted “bug”")).toExist()
				yield* tested.fire(Locator.testId("step-continue"), "press", press)
				expect(tested.root.emitted.at(-1)).toEqual(StepPanelEvents.RequestedContinue({ id: "contact" }))
			}),
		))

	it("won't test while a field shows an error", () =>
		run(
			Effect.gen(function* () {
				const bad = { ...props, fields: (props.fields ?? []).map((f) => (f.id === "email" ? { ...f, error: "That isn’t an email address." } : f)) }
				const play = yield* Play.make(StepPanel, bad)
				yield* play.expect(Locator.text("That isn’t an email address.")).toExist()
				yield* play.expect(Locator.testId("step-continue")).toBeAbsent()
				yield* play.expect(Locator.testId("step-test")).toBeAbsent()
				const fixed = yield* Play.make(StepPanel, props)
				yield* fixed.expect(Locator.testId("step-continue")).toExist()
			}),
		))

	it("asks to sign in again when the account's sign-in expired", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(StepPanel, { ...props, account: { ...props.account!, reconnect: "This account's sign-in expired." } })
				yield* play.expect(Locator.text("This account's sign-in expired.")).toExist()
				yield* play.fire(Locator.testId("step-reconnect"), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(StepPanelEvents.RequestedConnect({ id: "contact", account: "sales" }))
			}),
		))

	it("edits a path's rules: the data, the value, another rule and an \"or\" group", () =>
		run(
			Effect.gen(function* () {
				const plan = { left: "{{form.plan}}", op: "is", right: "Pro" }
				const value = (groups: Parameters<typeof conditionsFromGroups>[0]) => encodeConditions(conditionsFromGroups(groups))
				const play = yield* Play.make(StepPanel, {
					...props, account: undefined, test: undefined,
					fields: [{ id: "conditions", label: "Run this path if", kind: "conditions", value: value([[plan]]), operators: [{ value: "is", label: "is" }, { value: "exists", label: "exists", unary: true }] }],
				})
				yield* play.expect(Locator.text("Passes when Plan is “Pro”", { exact: false })).toExist()
				yield* play.fire(Locator.testId("step-rule-value-conditions-0"), "input", { value: "Team" })
				expect(play.root.emitted.at(-1)).toEqual(StepPanelEvents.RequestedField({ id: "contact", field: "conditions", value: value([[{ ...plan, right: "Team" }]]) }))
				yield* play.fire(Locator.testId("step-rule-data-conditions-0"), "press", press)
				yield* play.fire(Locator.testId("step-data-form-email"), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(StepPanelEvents.RequestedField({ id: "contact", field: "conditions", value: value([[{ ...plan, left: "{{form.email}}" }]]) }))
				yield* play.fire(Locator.testId("step-rule-add-conditions-0"), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(StepPanelEvents.RequestedField({ id: "contact", field: "conditions", value: value([[plan, { left: "", op: "", right: "" }]]) }))
				yield* play.fire(Locator.testId("step-rule-group-conditions"), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(StepPanelEvents.RequestedField({ id: "contact", field: "conditions", value: value([[plan], [{ left: "", op: "", right: "" }]]) }))
			}),
		))
})
