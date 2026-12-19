import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Outcome } from "../src/domain/Outcome.ts"
import type { FormConfig, Property } from "../src/domain/Record.ts"
import { Value } from "../src/domain/Record.ts"
import {
	askedFields,
	errorsOf,
	FormView,
	FormViewEvents,
	FormViewMessage,
	type FormViewModel,
	FormViewProps,
	phaseOf,
	responseValues,
	shownFields,
} from "../src/FormView.ts"
import { run, ssr, textOf } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

const fields: ReadonlyArray<Property> = [
	{ key: "contact", label: "Your name", kind: "text" },
	{ key: "email", label: "Work email", kind: "email" },
	{ key: "phone", label: "Phone", kind: "phone" },
	{ key: "website", label: "Website", kind: "url" },
	{ key: "budget", label: "Budget", kind: "number", format: { style: "currency", currency: "USD" } },
	{ key: "start", label: "Start", kind: "date" },
	{ key: "size", label: "Team size", kind: "select", options: [{ value: "s", label: "Small" }, { value: "l", label: "Large" }] },
	{ key: "interests", label: "Interests", kind: "multiSelect", options: [{ value: "a", label: "Agents" }, { value: "f", label: "Forms" }] },
	{ key: "urgency", label: "Urgency", kind: "rating", max: 5 },
	{ key: "docs", label: "Docs", kind: "attachment" },
	{ key: "partners", label: "Partners", kind: "relation", options: [{ value: "p1", label: "Northwind" }] },
	{ key: "consent", label: "I agree", kind: "checkbox" },
	{ key: "source", label: "Source", kind: "select", options: [{ value: "web", label: "Web form" }] },
	{ key: "score", label: "Score", kind: "formula", formula: "1", result: "number" },
]

const form: FormConfig = {
	title: "Request a demo",
	description: "We reply within a day.",
	fields: [
		{ key: "title", label: "Company", required: true },
		{ key: "contact", required: true, help: "Who we should ask for." },
		{ key: "email", required: true },
		{ key: "phone" },
		{ key: "website" },
		{ key: "budget" },
		{ key: "start" },
		{ key: "size", required: true },
		{ key: "interests" },
		{ key: "urgency", required: true },
		{ key: "docs" },
		{ key: "partners" },
		{ key: "consent", required: true },
		{ key: "source", hidden: true },
		{ key: "score" },
	],
	defaults: { source: "web" },
	submitLabel: "Request demo",
	success: "Thanks, we'll be in touch.",
}

const props: FormViewProps = {
	agentId: "demo-form",
	label: "Request a demo",
	records: [],
	fields,
	view: { layout: "form", form },
	outcome: null,
}

const fill = (s: { send: (m: FormViewMessage) => unknown }) => {
	s.send(FormViewMessage.UpdatedField({ field: "title", value: "Lumen Freight" }))
	s.send(FormViewMessage.UpdatedField({ field: "contact", value: "Priya Shah" }))
	s.send(FormViewMessage.UpdatedField({ field: "email", value: "priya@lumen.test" }))
	s.send(FormViewMessage.UpdatedField({ field: "size", value: "s" }))
	s.send(FormViewMessage.UpdatedField({ field: "urgency", value: 4 }))
	s.send(FormViewMessage.UpdatedField({ field: "consent", value: true }))
}

const story = (p: FormViewProps = props) => Story.make(FormView, p)
const scoped = <A, E>(effect: Effect.Effect<A, E, import("effect").Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

describe("Form View", () => {
	it("asks listed, visible, fillable fields only", () => {
		const keys = askedFields(props).map((a) => a.key)
		expect(keys).toEqual(["title", "contact", "email", "phone", "website", "budget", "start", "size", "interests", "urgency", "docs", "partners", "consent"])
		expect(keys).not.toContain("source")
		expect(keys).not.toContain("score")
	})

	it("renders a control per kind with required marks, help and hints", async () => {
		const html = await ssr(Wrap, props)
		const text = textOf(html)
		expect(text).toContain("Request a demo")
		expect(text).toContain("We reply within a day.")
		expect(text).toContain("Who we should ask for.")
		expect(text).not.toContain("Source")
		expect(text).not.toContain("Score")
		expect(html).toContain('autocomplete="email"')
		expect(html).toContain('type="tel"')
		expect(html).toContain('type="date"')
		expect(html).toContain('inputmode="decimal"')
		expect(html).toContain('role="radiogroup"')
		expect(html).toContain('aria-label="4 stars"')
		expect(html).toContain("Add link")
		expect(html).toContain('type="search"')
		expect(html).toContain('role="checkbox"')
		expect(html).toContain("novalidate")
		expect(html.match(/aria-required="true"/g)?.length).toBeGreaterThanOrEqual(5)
	})

	it("validates each kind", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* story()
				const bad: ReadonlyArray<[string, typeof Value.Type, string]> = [
					["email", "not-an-email", "Enter an email address"],
					["phone", "12", "phone number"],
					["website", "nope", "web address"],
					["budget", "12abc", "Enter a number"],
					["start", "someday", "Enter a date"],
				]
				for (const [field, value] of bad) {
					s.send(FormViewMessage.UpdatedField({ field, value }))
					s.send(FormViewMessage.LeftField({ field }))
				}
				const errors = errorsOf(s.model as FormViewModel, props)
				for (const [field, , message] of bad) {
					expect(errors.find((e) => e.field === field)?.message).toContain(message)
				}
				// untouched required fields stay quiet until a submit
				expect(errors.some((e) => e.field === "contact")).toBe(false)
				s.send(FormViewMessage.UpdatedField({ field: "email", value: "ana@acme.test" }))
				s.send(FormViewMessage.UpdatedField({ field: "budget", value: "1,200" }))
				const after = errorsOf(s.model as FormViewModel, props)
				expect(after.some((e) => e.field === "email" || e.field === "budget")).toBe(false)
			}),
		))

	it("an empty submit shows every required error and focuses the first", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* story()
				s.send(FormViewMessage.SubmittedForm()).resolve(HtmlCommand.Focus, { found: true })
				const errors = errorsOf(s.model as FormViewModel, props).map((e) => e.field)
				expect(errors).toEqual(["title", "contact", "email", "size", "urgency", "consent"])
				expect(phaseOf(s.model as FormViewModel, props)).toBe("open")
				expect(s.model.request).toBeNull()
			}),
		))

	it("asks a conditional question only while the earlier answer meets its condition", () =>
		scoped(
			Effect.gen(function* () {
				const support: FormViewProps = {
					label: "Support",
					records: [],
					fields: [
						{ key: "kind", label: "Kind", kind: "select", options: [{ value: "bug", label: "Bug" }, { value: "billing", label: "Billing" }] },
						{ key: "steps", label: "Steps", kind: "text" },
						{ key: "browser", label: "Browser", kind: "text" },
					],
					view: {
						layout: "form",
						form: {
							title: "Support",
							fields: [
								{ key: "kind", required: true },
								{ key: "steps", required: true, when: { key: "kind", op: "is", value: ["bug"] } },
								// depends on a conditional question, so it hides with it
								{ key: "browser", when: { key: "steps", op: "isNotEmpty", value: null } },
							],
						},
					},
					outcome: null,
				}
				const keys = (values: Record<string, Value>) => shownFields(support, values).map((a) => a.key)
				expect(keys({ kind: "" })).toEqual(["kind"])
				expect(keys({ kind: "bug", steps: "" })).toEqual(["kind", "steps"])
				expect(keys({ kind: "bug", steps: "Click save" })).toEqual(["kind", "steps", "browser"])
				expect(keys({ kind: "billing", steps: "Click save" })).toEqual(["kind"])
				const s = yield* story(support)
				s.send(FormViewMessage.UpdatedField({ field: "kind", value: "bug" }))
				s.send(FormViewMessage.SubmittedForm()).resolve(HtmlCommand.Focus, { found: true })
				// the shown required question blocks the submit
				expect(errorsOf(s.model as FormViewModel, support).map((e) => e.field)).toEqual(["steps"])
				s.send(FormViewMessage.UpdatedField({ field: "steps", value: "Click save twice" }))
				// switching away hides it: no error, and its answer isn't sent
				s.send(FormViewMessage.UpdatedField({ field: "kind", value: "billing" }))
				// a hidden question takes no answer
				s.send(FormViewMessage.UpdatedField({ field: "browser", value: "Firefox" }))
				expect(s.model.form.values["browser"]).toBe("")
				s.send(FormViewMessage.SubmittedForm())
				const request = s.model.request!
				s.emitted(FormViewEvents.RequestedSubmit({ request, values: { kind: "billing" } }))
			}),
		))

	it("submits every value with the defaults, and settles from the outcome", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* story()
				fill(s)
				s.send(FormViewMessage.ToggledChoice({ field: "interests", choice: "a" }))
				s.send(FormViewMessage.UpdatedField({ field: "budget", value: "12,500" }))
				s.send(FormViewMessage.UpdatedDraft({ field: "docs", text: "acme.test/rfp.pdf" }))
				s.send(FormViewMessage.AddedLink({ field: "docs" }))
				s.send(FormViewMessage.SubmittedForm())
				const request = s.model.request!
				expect(request).toBeTruthy()
				const values = responseValues(props, s.model.form.values)
				expect(values).toMatchObject({
					source: "web",
					title: "Lumen Freight",
					contact: "Priya Shah",
					email: "priya@lumen.test",
					size: "s",
					urgency: 4,
					consent: true,
					budget: 12500,
					interests: ["a"],
					docs: ["https://acme.test/rfp.pdf"],
					phone: null,
					partners: [],
				})
				s.emitted(FormViewEvents.RequestedSubmit({ request, values }))
				const m = s.model as FormViewModel
				expect(phaseOf(m, props)).toBe("submitting")
				expect(phaseOf(m, { ...props, outcome: { _tag: "Pending", request } })).toBe("submitting")
				expect(phaseOf(m, { ...props, outcome: { _tag: "Refused", request, reason: "No" } })).toBe("refused")
				expect(phaseOf(m, { ...props, outcome: { _tag: "Accepted", request } })).toBe("submitted")
			}),
		))

	it("refused keeps the values and shows the reason; accepted thanks and resets", () =>
		run(
			Effect.gen(function* () {
				const { act, snapshot, root } = yield* withAgent(Host, {}, { allow: ["FormView.*"] })
				const before = yield* snapshot("demo-form")
				expect(before.state).toMatchObject({ state: "open", records: 0 })
				expect(before.state.fields.map((f: { key: string }) => f.key)).not.toContain("source")
				expect(before.actions.map((a: { name: string }) => a.name)).toEqual(["UpdatedField", "SubmittedForm"])
				const wrong = yield* act([{ id: "demo-form", action: "UpdatedField", input: { field: "size", value: "huge" } }])
				expect(wrong.results[0].error).toContain("isn't a choice")
				const empty = yield* act([{ id: "demo-form", action: "SubmittedForm" }])
				expect(empty.results[0].after.errors.length).toBe(6)
				const steps = [
					["title", "Lumen Freight"],
					["contact", "Priya"],
					["email", "priya@freemail.test"],
					["size", "l"],
					["urgency", 3],
					["consent", true],
				].map(([field, value]) => ({ id: "demo-form", action: "UpdatedField", input: { field, value } }))
				yield* act(steps)
				const refused = yield* act([{ id: "demo-form", action: "SubmittedForm" }])
				expect(refused.results[0].after).toMatchObject({ state: "refused", refusal: "Use your work email." })
				yield* TestHost.settle
				expect(root.text()).toContain("Use your work email.")
				expect(refused.results[0].after.fields.find((f: { key: string }) => f.key === "contact").value).toBe("Priya")
				yield* act([{ id: "demo-form", action: "UpdatedField", input: { field: "email", value: "priya@lumen.test" } }])
				const accepted = yield* act([{ id: "demo-form", action: "SubmittedForm" }])
				expect(accepted.results[0].after).toMatchObject({ state: "submitted" })
				yield* TestHost.settle
				expect(root.text()).toContain("Thanks, we'll be in touch.")
				const again = yield* act([{ id: "demo-form", action: "ClickedSubmitAnother" }])
				expect(again.results[0].after.state).toBe("open")
				expect(again.results[0].after.fields.find((f: { key: string }) => f.key === "contact").value).toBe("")
			}),
		))

	it("untracked: no outcome prop means submitted at once", () =>
		scoped(
			Effect.gen(function* () {
				const p = { ...props, outcome: undefined } as FormViewProps
				const s = yield* story(p)
				fill(s)
				s.send(FormViewMessage.SubmittedForm())
				s.emitted(FormViewEvents.RequestedSubmit({ request: s.model.request!, values: responseValues(p, s.model.form.values) }))
				expect(phaseOf(s.model as FormViewModel, p)).toBe("submitted")
			}),
		))

	it("a closed form shows its sentence and no fields", async () => {
		const closed = { ...props, view: { layout: "form" as const, form: { ...form, closed: "Closed for the holidays." } } }
		const html = await ssr(Wrap, closed)
		expect(textOf(html)).toContain("Closed for the holidays.")
		expect(html).not.toContain("<input")
		expect(html).not.toContain("<form")
	})

	it("mounted with an Accepted outcome starts on the thank-you panel", async () => {
		const html = await ssr(Wrap, { ...props, outcome: { _tag: "Accepted", request: "earlier" } })
		expect(textOf(html)).toContain("Thanks, we'll be in touch.")
		expect(textOf(html)).toContain("Submit another response")
	})

	it("rating arrows move the value; chips toggle; bad links are refused", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* story()
				s.send(FormViewMessage.PressedChoiceKey({ field: "urgency", from: "1", pressed: "ArrowRight" })).resolve(HtmlCommand.Focus, { found: true })
				expect(s.model.form.values.urgency).toBe(2)
				s.send(FormViewMessage.PressedChoiceKey({ field: "urgency", from: "2", pressed: "End" })).resolve(HtmlCommand.Focus, { found: true })
				expect(s.model.form.values.urgency).toBe(5)
				s.send(FormViewMessage.ToggledChoice({ field: "interests", choice: "f" }))
				s.send(FormViewMessage.ToggledChoice({ field: "interests", choice: "a" }))
				s.send(FormViewMessage.ToggledChoice({ field: "interests", choice: "f" }))
				expect(s.model.form.values.interests).toEqual(["a"])
				s.send(FormViewMessage.UpdatedDraft({ field: "docs", text: "not a link" }))
				s.send(FormViewMessage.AddedLink({ field: "docs" }))
				expect(errorsOf(s.model as FormViewModel, props).find((e) => e.field === "docs")?.message).toContain("full link")
			}),
		))
})

const ignore = {
	RequestedEdit: () => undefined,
	RequestedOpen: () => undefined,
	RequestedCreate: () => undefined,
	RequestedAction: () => undefined,
	RequestedReorder: () => undefined,
	RequestedView: () => undefined,
	Selected: () => undefined,
	RequestedSubmit: () => undefined,
}

// FormView inside a page, as an app places it, with the owner's share link in its slot
const Wrap = Html.component({ name: "FormWrap", props: FormViewProps, model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => FormView(h, { props: h.props, slots: { share: h.p.children("Share: https://forms.test/f/demo") }, onEmit: ignore }),
})

// a host whose pretend server refuses one email domain, at once
const HostMessage = UiSchema.TaggedEnum({ Submitted: { request: Schema.String, values: Schema.Record(Schema.String, Value) } })
const Host = Html.component({
	name: "FormHost",
	props: Schema.Struct({}),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }),
	message: HostMessage,
}).make({
	init: () => ({ outcome: null }),
	update: {
		Submitted: ($, { request, values }) =>
			$.evolve({
				outcome: String(values.email).endsWith("@freemail.test")
					? { _tag: "Refused", request, reason: "Use your work email." }
					: { _tag: "Accepted", request },
			}),
	},
	view: (h, model) =>
		FormView(h, {
			props: { ...props, outcome: model.outcome },
			onEmit: {
				RequestedSubmit: ({ request, values }) => HostMessage.Submitted({ request, values }),
				RequestedEdit: () => undefined,
				RequestedOpen: () => undefined,
				RequestedCreate: () => undefined,
				RequestedAction: () => undefined,
				RequestedReorder: () => undefined,
				RequestedView: () => undefined,
				Selected: () => undefined,
			},
		}),
})
