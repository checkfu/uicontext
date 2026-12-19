import { UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlServer } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import {
	conditionOperators, conditionsHold, conditionsOf, encodeConditions, ruleGroups, ruleHolds, StepConfigurator, StepPanel, StepPanelEvents, type StepPanelProps,
} from "../src/StepPanel.ts"
import { ruleEdits } from "../src/StepPanel.core.ts"
import { run } from "./kit-harness.ts"
import { agentPage } from "./agent-harness.ts"

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

const eventChoice = { value: "contact", options: [{ value: "contact", label: "Create contact" }] }

const props: StepPanelProps = {
	id: "s2",
	title: "2. Create contact",
	app: {
		value: "crm",
		options: [
			{ value: "crm", label: "CRM" },
			{ value: "chat", label: "Chat", disabled: "Not allowed by your workspace" },
		],
	},
	event: eventChoice,
	account: { value: "a1", options: [{ value: "a1", label: "Sales" }] },
	fields: [
		{ id: "email", label: "Email", kind: "text", required: true, value: "" },
		{ id: "stage", label: "Stage", kind: "select", value: "lead", options: [{ value: "lead", label: "Lead" }, { value: "customer", label: "Customer" }] },
		{ id: "sync", label: "Sync", kind: "boolean", value: "false" },
	],
	data: [{ step: "1", label: "1. Form", fields: [{ path: "email", label: "Email", sample: "grace@example.com" }] }],
	test: { note: "Uses 1 task." },
	can: ["test", "connect"],
}

describe("StepPanel", () => {
	it("asks at once for app, event, account and selects, and skips a blocked app", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(StepPanel, props)
				s.send({ _tag: "PickedApp", value: "chat" })
				s.send({ _tag: "PickedApp", value: "crm" }).emitted(StepPanelEvents.RequestedApp({ id: "s2", app: "crm" }))
				s.send({ _tag: "PickedAccount", value: "a1" }).emitted(StepPanelEvents.RequestedAccount({ id: "s2", account: "a1" }))
				s.send({ _tag: "ClickedConnect" }).emitted(StepPanelEvents.RequestedConnect({ id: "s2" }))
				s.send({ _tag: "UpdatedField", field: "sync", value: "true" }).emitted(
					StepPanelEvents.RequestedField({ id: "s2", field: "sync", value: "true" }),
				)
			}),
		))

	it("commits a text field on change, once, and inserts data at the caret", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(StepPanel, props)
				s.send({ _tag: "TypedField", field: "email", text: "a@b.co", caret: 6 })
				s.send({ _tag: "CommittedField", field: "email" }).emitted(
					StepPanelEvents.RequestedField({ id: "s2", field: "email", value: "a@b.co" }),
				)
				s.send({ _tag: "CommittedField", field: "email" })
				// typing again, then inserting data: the token goes in at the caret and commits at once
				s.send({ _tag: "TypedField", field: "email", text: "To: ", caret: 4 })
				s.send({ _tag: "InsertedData", field: "email", token: "{{1.email}}" }).emitted(
					StepPanelEvents.RequestedField({ id: "s2", field: "email", value: "To: {{1.email}}" }),
				)
				expect(s.model.carets.email).toBe(15)
				s.resolve(HtmlCommand.Focus, { found: true }).resolve(HtmlCommand.Select, { found: true })
				// it went out with the insert, so leaving the field sends nothing more
				s.send({ _tag: "CommittedField", field: "email" })
			}),
		))

	it("tests only once the required fields are filled", () =>
		scoped(
			Effect.gen(function* () {
				const empty = yield* Story.make(StepPanel, props)
				empty.send({ _tag: "ClickedTest" })
				const filled = yield* Story.make(StepPanel, {
					...props,
					fields: [{ id: "email", label: "Email", kind: "text", required: true, value: "{{1.email}}" }],
				})
				filled.send({ _tag: "ClickedTest" }).emitted(StepPanelEvents.RequestedTest({ id: "s2" }))
			}),
		))

	it.each([
		{ label: "absent", event: undefined, ready: true },
		{ label: "unselected", event: { ...eventChoice, value: null }, ready: false },
		{ label: "empty", event: { ...eventChoice, value: "" }, ready: false },
		{ label: "selected", event: eventChoice, ready: true },
	])("gates field rendering and testing when the event selector is $label", ({ event, ready }) =>
		scoped(
			Effect.gen(function* () {
				const configured = {
					...props,
					event,
					account: undefined,
					fields: [
						{
							id: "table",
							label: "Table",
							kind: "select" as const,
							value: "projects",
							required: true,
							options: [{ value: "projects", label: "Projects" }],
						},
					],
				}
				const { html } = yield* HtmlServer.renderToHtml(StepPanel, configured)
				// a step that's set up opens on Configure, with its fields; otherwise on Setup
				expect(html.includes('id="step-s2-field-table"')).toBe(ready)
				expect(/aria-current="step"[^>]*aria-label="Configure/u.test(html)).toBe(ready)

				const story = yield* Story.make(StepPanel, configured)
				const clicked = story.send({ _tag: "ClickedTest" })
				if (ready) clicked.emitted(StepPanelEvents.RequestedTest({ id: "s2" }))
				else clicked.check(({ emitted }) => expect(emitted).toEqual([]))
			}),
		),
	)

	it("renders blocked options with the reason, the mapped data with its sample, and the test's cost", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				// Setup shows while the account isn't chosen
				const setup = yield* HtmlServer.renderToHtml(StepPanel, { ...props, account: { value: null, options: [{ value: "a1", label: "Sales" }] } })
				expect(setup.html).toContain("Chat · Not allowed by your workspace")
				const { html } = yield* HtmlServer.renderToHtml(StepPanel, {
					...props,
					fields: [{ id: "email", label: "Email", kind: "text", required: true, value: "{{1.email}} {{9.gone}}" }],
				})
				expect(html).toContain("1. Form › Email")
				expect(html).toContain("grace@example.com")
				expect(html).toContain("Missing data")
				expect(html).toContain("Some of this data is no longer available")
				expect(html).toContain('aria-label="Insert data into Email"')
			}),
		))

	it("shows the account placeholder until one is chosen, and no empty select when there are none", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const choose = yield* HtmlServer.renderToHtml(StepPanel, {
					...props,
					account: { label: "CRM account", value: null, placeholder: "Choose an account…", options: [{ value: "a1", label: "Sales" }] },
				})
				expect(choose.html).toMatch(/<option[^>]*selected[^>]*>Choose an account…<\/option>/u)
				const none = yield* HtmlServer.renderToHtml(StepPanel, {
					...props,
					account: { label: "CRM account", value: null, placeholder: "No CRM account yet. Connect one to use this step.", options: [] },
				})
				expect(none.html).not.toContain('name="s2-account"')
				expect(none.html).toContain("No CRM account yet. Connect one to use this step.")
				expect(none.html).toContain("Connect an account")
			}),
		))
})

const PageMessage = UiSchema.TaggedEnum({ Field: { field: Schema.String, value: Schema.String } })
const Page = Html.component({ name: "Page", model: Schema.Record(Schema.String, Schema.String), message: PageMessage }).make({
	init: () => ({ email: "" }),
	update: { Field: ($, { field, value }) => ({ ...$.model, [field]: value }) },
	view: (h, values) =>
		h.div.children(
			StepPanel(h, {
				props: {
					...props,
					fields: [{ id: "email", label: "Email", kind: "text", required: true, value: values.email ?? "" }],
				},
				onEmit: {
					RequestedApp: () => PageMessage.Field({ field: "x", value: "" }),
					RequestedAppEvent: () => undefined,
					RequestedOptions: () => undefined,
					RequestedSample: () => undefined,
					RequestedRename: () => undefined,
					RequestedEvent: () => PageMessage.Field({ field: "x", value: "" }),
					RequestedAccount: () => PageMessage.Field({ field: "x", value: "" }),
					RequestedConnect: () => PageMessage.Field({ field: "x", value: "" }),
					RequestedField: ({ field, value }) => PageMessage.Field({ field, value }),
					RequestedTest: () => PageMessage.Field({ field: "tested", value: "yes" }),
					RequestedContinue: () => undefined,
				},
			}),
			h.output.children(`${values.email}|${values.tested ?? "no"}`),
		),
})

describe("StepPanel's agent contract", () => {
	it("maps a field with a token and tests the step", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, {}, ["StepPanel.*"])
				const choices = yield* page.query("step:s2")
				expect(JSON.stringify(choices)).toContain("{{1.email}}")
				const refused = yield* page.act({ id: "step:s2", action: "PickedApp", input: { value: "chat" } })
				expect(refused.results[0].error).toContain("Not allowed")
				const done = yield* page.act({ id: "step:s2", action: "UpdatedField", input: { field: "email", value: "{{1.email}}" } })
				expect(done.results[0].error).toBeUndefined()
				yield* TestHost.settle
				const tested = yield* page.act({ id: "step:s2", action: "ClickedTest" })
				expect(tested.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(page.root.text()).toContain("{{1.email}}|yes")
			}),
		))
})

describe("StepPanel's stages", () => {
	const filled: StepPanelProps = { ...props, fields: [{ id: "email", label: "Email", kind: "text", required: true, value: "{{1.email}}" }] }

	it("keeps Test locked until Configure is done, and Continue walks Setup › Configure › Test, then asks for the next step", () =>
		scoped(
			Effect.gen(function* () {
				const empty = yield* Story.make(StepPanel, props)
				empty.send({ _tag: "ClickedStage", stage: "test" })
				expect(empty.model.stage).toBeNull()
				// the required field is empty, so Continue on Configure does nothing
				empty.send({ _tag: "ClickedContinue" }).check(({ emitted }) => expect(emitted).toEqual([]))
				expect(empty.model.stage).toBeNull()

				const s = yield* Story.make(StepPanel, { ...filled, test: { status: "succeeded" } })
				s.send({ _tag: "ClickedStage", stage: "setup" })
				expect(s.model.stage).toBe("setup")
				s.send({ _tag: "ClickedContinue" })
				expect(s.model.stage).toBe("configure")
				s.send({ _tag: "ClickedContinue" })
				expect(s.model.stage).toBe("test")
				s.send({ _tag: "ClickedContinue" }).emitted(StepPanelEvents.RequestedContinue({ id: "s2" }))
			}),
		))

	it("holds Configure while a field shows an error", () =>
		scoped(
			Effect.gen(function* () {
				const bad = { ...filled, fields: (filled.fields ?? []).map((f) => (f.id === "email" ? { ...f, error: "That isn’t an email address." } : f)) }
				const s = yield* Story.make(StepPanel, bad)
				s.send({ _tag: "ClickedStage", stage: "test" })
				expect(s.model.stage).toBeNull()
				s.send({ _tag: "ClickedContinue" }).check(({ emitted }) => expect(emitted).toEqual([]))
			}),
		))

	it("won't continue past a test that's stale or failed", () =>
		scoped(
			Effect.gen(function* () {
				for (const test of [{ status: "succeeded" as const, stale: true }, { status: "failed" as const }, {}]) {
					const s = yield* Story.make(StepPanel, { ...filled, test })
					s.send({ _tag: "ClickedContinue" })
					expect(s.model.stage).toBe("test")
					s.send({ _tag: "ClickedContinue" }).check(({ emitted }) => expect(emitted).toEqual([]))
				}
			}),
		))

	it("marks each stage done, needing attention or not started", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const { html } = yield* HtmlServer.renderToHtml(StepPanel, { ...props, test: { status: "failed", error: "Refused" } })
				expect(html).toContain('aria-label="Setup, done"')
				expect(html).toContain('aria-label="Configure, needs attention"')
				expect(html).toContain('aria-label="Test, needs attention"')
				expect(html).toContain("Fill in Email to continue.")
			}),
		))

	it("keeps the earlier name", () => {
		expect(StepConfigurator).toBe(StepPanel)
	})
})

describe("StepPanel's rules", () => {
	const data = [{ step: "1", label: "1. Form", fields: [{ path: "size", label: "Company size", type: "number" as const, sample: "240" }, { path: "plan", label: "Plan", sample: "Pro" }] }]
	const rules = (value: string): StepPanelProps => ({
		...props, data,
		fields: [{ id: "conditions", label: "Only continue if", kind: "conditions", required: true, value, operators: conditionOperators }],
	})
	const one = encodeConditions({ match: "all", rules: [{ left: "{{1.size}}", op: "gt", right: "200" }] })

	it("adds an \"or\" group and an \"and\" rule to a group, and drops a group that empties", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(StepPanel, rules(one))
				s.send({ _tag: "ClickedAddGroup", field: "conditions" }).emitted(StepPanelEvents.RequestedField({
					id: "s2", field: "conditions",
					value: encodeConditions({ match: "all", rules: [{ left: "{{1.size}}", op: "gt", right: "200" }], or: [[{ left: "", op: "", right: "" }]] }),
				}))
				const two = encodeConditions({ match: "all", rules: [{ left: "{{1.size}}", op: "gt", right: "200" }], or: [[{ left: "{{1.plan}}", op: "equals", right: "Enterprise" }]] })
				const t = yield* Story.make(StepPanel, rules(two))
				t.send({ _tag: "ClickedAddRule", field: "conditions", group: 0 }).emitted(StepPanelEvents.RequestedField({
					id: "s2", field: "conditions",
					value: encodeConditions({ match: "all", rules: [{ left: "{{1.size}}", op: "gt", right: "200" }, { left: "", op: "", right: "" }], or: [[{ left: "{{1.plan}}", op: "equals", right: "Enterprise" }]] }),
				}))
				// the second group's only rule is index 1: removing it removes the group
				t.send({ _tag: "ClickedRemoveRule", field: "conditions", index: 1 }).emitted(StepPanelEvents.RequestedField({ id: "s2", field: "conditions", value: one }))
			}),
		))

	it("says the rules in a sentence and checks them against the sample data", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const two = encodeConditions({ match: "all", rules: [{ left: "{{1.size}}", op: "lt", right: "100" }], or: [[{ left: "{{1.plan}}", op: "equals", right: "Pro" }]] })
				const { html } = yield* HtmlServer.renderToHtml(StepPanel, rules(two))
				expect(html).toContain("Passes when Company size is less than 100, or Plan is “Pro”.")
				expect(html).toContain("The sample data passes.")
				expect(html).toContain("Sample: 240")
			}),
		))

	it("reads \"any\" as one group per rule, and judges only the comparisons it knows", () => {
		const any = conditionsOf(encodeConditions({ match: "any", rules: [{ left: "a", op: "equals", right: "b" }, { left: "c", op: "exists", right: "" }] }))
		expect(ruleGroups(any)).toHaveLength(2)
		expect(conditionsHold(any, (r) => ruleHolds(r.op, r.left, r.right))).toBe(true)
		expect(ruleHolds("matches-regex", "a", "a")).toBeUndefined()
		expect(ruleHolds("gt", "1,240", "1000")).toBe(true)
		expect(ruleHolds("gt", "", "0")).toBe(false)
		expect(conditionsHold(conditionsOf(""), () => false)).toBe(true)
	})

	it("edits rule groups the same way on every host", () => {
		const a = { left: "{{form.plan}}", op: "is", right: "Pro" }
		const b = { left: "{{form.size}}", op: "gt", right: "200" }
		const blank = { left: "", op: "", right: "" }
		expect(ruleEdits.match([[a, b]], "any")).toEqual([[a], [b]])
		expect(ruleEdits.match([[a], [b]], "all")).toEqual([[a, b]])
		expect(ruleEdits.operator([[a], [b]], 1, "exists", conditionOperators)).toEqual([[a], [{ ...b, op: "exists", right: "" }]])
		expect(ruleEdits.side([[a], [b]], 1, "right", "50")).toEqual([[a], [{ ...b, right: "50" }]])
		expect(ruleEdits.add([[a], [b]], 0)).toEqual([[a, blank], [b]])
		expect(ruleEdits.group([[a]])).toEqual([[a], [blank]])
		expect(ruleEdits.remove([[a, b]], 0)).toEqual([[b]])
	})
})
