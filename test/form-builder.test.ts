import { Story } from "effect/ui/testing"
import { Effect, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import type { FormConfig, Property } from "../src/domain/Record.ts"
import { FormBuilder, FormBuilderEvents, type FormBuilderProps, moveQuestion, questionsOf, setAsked } from "../src/FormBuilder.ts"

// Form Builder: which fields a form asks, in what order and how; each change asks for the whole form.

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "To do" }] },
	{ key: "due", label: "Due", kind: "date" },
	{ key: "owner", label: "Owner", kind: "person" },
	{ key: "total", label: "Total", kind: "formula" },
]
const form: FormConfig = {
	title: "Ask the team",
	fields: [{ key: "title", label: "What do you need?", required: true }, { key: "due" }, { key: "status", hidden: true }],
	defaults: { status: "todo" },
}
const props: FormBuilderProps = { label: "Request form", fields, form, titleLabel: "Task" }

describe("FormBuilder", () => {
	it("lists the asked questions first in order, then the rest, never a computed field", () => {
		expect(questionsOf(fields, form, "Task").map((q) => `${q.key}:${q.asked}`)).toEqual(["title:true", "due:true", "status:false", "owner:false"])
		const [first, second] = questionsOf(fields, form, "Task")
		expect([first!.first, first!.last, second!.last]).toEqual([true, false, true])
	})

	it("asks a field again at the end; one with a default stays hidden when no longer asked", () => {
		expect(setAsked(form, "owner", true).fields.at(-1)).toEqual({ key: "owner" })
		expect(setAsked(form, "status", true).fields.find((e) => e.key === "status")).toEqual({ key: "status" })
		expect(setAsked(setAsked(form, "status", true), "status", false).fields.find((e) => e.key === "status")).toEqual({ key: "status", hidden: true })
		expect(setAsked(form, "due", false).fields.map((e) => e.key)).toEqual(["title", "status"])
	})

	it("moves a question among the asked ones, and not past the ends", () => {
		expect(moveQuestion(form, "due", -1).fields.map((e) => e.key)).toEqual(["due", "title", "status"])
		expect(moveQuestion(form, "title", -1)).toBe(form)
		expect(moveQuestion(form, "due", 1)).toBe(form)
	})

	it("asks for the whole form on each change, and drops blank wording", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(FormBuilder, props)
			s.send({ _tag: "ToggledRequired", key: "due" })
			expect(s.current.emitted).toEqual([FormBuilderEvents.RequestedForm({ form: { ...form, fields: [form.fields[0]!, { key: "due", required: true }, form.fields[2]!] } })])
			s.emitted(s.current.emitted[0]!)
			s.send({ _tag: "EditedQuestion", key: "title", text: "  " })
			expect((s.current.emitted[0] as { form: FormConfig }).form.fields[0]).toEqual({ key: "title", required: true })
			s.emitted(s.current.emitted[0]!)
			s.send({ _tag: "ToggledOpen", open: false })
			expect((s.current.emitted[0] as { form: FormConfig }).form.closed).toBeDefined()
			s.emitted(s.current.emitted[0]!)
		})))

	it("changes nothing when read-only", () =>
		scoped(Effect.gen(function* () {
			const s = yield* Story.make(FormBuilder, { ...props, readOnly: "Ask an admin" })
			s.send({ _tag: "ToggledAsked", key: "owner" }).send({ _tag: "EditedTitle", text: "New" })
			expect(s.current.emitted).toEqual([])
		})))
})
