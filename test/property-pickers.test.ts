import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play, Story } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { Property, Value } from "../src/domain/Record.ts"
import { NONE, pickerItems, pickerName, pickerWords, PropertyPickersEvents } from "../src/PropertyPickers.core.ts"
import { PropertyPickers as WebPropertyPickers } from "../src/PropertyPickers.ts"
import { PropertyPickers } from "../src/native/PropertyPickers.ts"
import { themeSource } from "../src/native/Theme.ts"
import { ssr, textOf } from "./kit-harness.ts"
import { role, run } from "./hosts/native.ts"

// A record's fields as buttons that pick their values: one menu for every field, a digit picks.

const fields: ReadonlyArray<Property> = [
	{
		key: "status",
		label: "Status",
		kind: "select",
		options: [
			{ value: "backlog", label: "Backlog", glyph: { _tag: "Ring", color: "gray", progress: 0, dashed: true, label: "Backlog" } },
			{ value: "todo", label: "Todo", glyph: { _tag: "Ring", color: "gray", progress: 0, label: "Todo" } },
			{ value: "done", label: "Done", glyph: { _tag: "Ring", color: "green", progress: 1, mark: "check", label: "Done" } },
		],
	},
	{ key: "assignee", label: "Assignee", kind: "person", empty: "No assignee", options: [{ value: "ada", label: "Ada" }, { value: "lin", label: "Lin" }] },
	{ key: "labels", label: "Labels", kind: "multiSelect", options: [{ value: "bug", label: "Bug" }, { value: "perf", label: "Performance" }] },
	{ key: "due", label: "Due date", kind: "date" },
	{ key: "estimate", label: "Estimate", kind: "number", readOnly: "Set by the plan" },
]
const values: Readonly<Record<string, Value>> = { status: "backlog", assignee: null, labels: ["bug"], due: null }
const base = { label: "Properties", fields, values, prompts: { assignee: "Assign" } }

describe("property pickers", () => {
	it("words a field by its value, or its prompt while empty, and numbers its choices with No … first", () => {
		expect(pickerWords(base, fields[0]!)).toEqual({ text: "Backlog", empty: false })
		expect(pickerWords(base, fields[1]!)).toEqual({ text: "Assign", empty: true })
		// the prompt leads the name, as speech input hears it
		expect(pickerName(base, fields[1]!, "None")).toBe("Assign, No assignee")
		expect(pickerWords(base, fields[3]!)).toEqual({ text: "Due date", empty: true })
		// "No assignee" leads once there's someone to take off
		expect(pickerItems(fields[1]!, null).map((i) => i.value)).toEqual(["ada", "lin"])
		const people = pickerItems(fields[1]!, "ada")
		expect(people.map((i) => i.value)).toEqual([NONE, "ada", "lin"])
		expect(people[0]).toMatchObject({ label: "No assignee", glyph: { _tag: "NoOne" } })
		expect(pickerItems(fields[0]!, "backlog")[1]).toMatchObject({ value: "backlog", checked: true, glyph: { _tag: "Ring" } })
	})

	it("opens one field's menu, picks by digit or by press, and keeps a many-value field open", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(WebPropertyPickers, base)
					s.send({ _tag: "OpenedField", key: "status" })
					expect(s.model.open).toBe("status")
					// 3 is the third choice: Done
					s.send({ _tag: "TypedQuery", query: "3" }).emitted(PropertyPickersEvents.RequestedChange({ key: "status", value: "done" }))
					expect(s.model).toEqual({ open: null, query: "" })
					// 1 is the first person; 0 would be "No assignee" once someone's set
					s.send({ _tag: "OpenedField", key: "assignee" })
					s.send({ _tag: "TypedQuery", query: "1" }).emitted(PropertyPickersEvents.RequestedChange({ key: "assignee", value: "ada" }))
					s.send({ _tag: "OpenedField", key: "labels" })
					s.send({ _tag: "PickedChoice", value: "perf", checked: true }).emitted(PropertyPickersEvents.RequestedChange({ key: "labels", value: ["bug", "perf"] }))
					expect(s.model.open).toBe("labels")
					s.send({ _tag: "PickedChoice", value: "bug", checked: false }).emitted(PropertyPickersEvents.RequestedChange({ key: "labels", value: [] }))
					s.send({ _tag: "ClosedMenu" })
					// a read-only field and a date don't open the menu
					s.send({ _tag: "OpenedField", key: "estimate" })
					s.send({ _tag: "OpenedField", key: "due" })
					expect(s.model.open).toBeNull()
					s.send({ _tag: "PickedDate", key: "due", value: "2027-01-15" }).emitted(PropertyPickersEvents.RequestedChange({ key: "due", value: "2027-01-15" }))
				}),
			),
		))

	it("draws chips or label-less rows in the browser, each named for its field and value", async () => {
		const chips = await ssr(WebPropertyPickers, base)
		expect(chips).toContain('role="group"')
		expect(chips).toContain('aria-label="Status: Backlog"')
		expect(chips).toContain('aria-label="Assign, No assignee"')
		expect(chips).toContain('aria-haspopup="menu"')
		expect(chips).toContain('popovertarget=')
		expect(textOf(chips)).toContain("Assign")
		const rows = await ssr(WebPropertyPickers, { ...base, look: "rows" })
		expect(textOf(rows)).not.toContain("Status")
		expect(rows).toMatch(/aria-label="Estimate: None"[^>]*disabled/u)
	})

	it("picks from a sheet on a phone", () => {
		const Message = UiSchema.TaggedEnum({ Changed: { key: Schema.String, value: Schema.Unknown } })
		const Host = Native.component({ name: "PickersHost", model: Schema.Struct({ values: Schema.Record(Schema.String, Schema.Unknown) }), message: Message, reads: { theme: themeSource } }).make({
			init: () => ({ values }),
			update: { Changed: ($, { key, value }) => $.evolve({ values: (v) => ({ ...v, [key]: value }) }) },
			view: (h, model) =>
				h.view.children(
					PropertyPickers(h, {
						props: { ...base, values: model.values as Readonly<Record<string, Value>> },
						onEmit: { RequestedChange: ({ key, value }) => Message.Changed({ key, value }) },
					}),
				),
		})
		return run(
			Effect.gen(function* () {
				const play = yield* Play.make(Host, {})
				yield* play.fire(role("button", { name: "Assign, No assignee" }), "press", { x: 0, y: 0 })
				yield* play.expect(Locator.make("sheet", (root) => Locator.elements(root).filter((n) => n.props?.role === "radiogroup"))).toExist()
				yield* play.fire(role("radio", { name: "Ada" }), "press", { x: 0, y: 0 })
				expect(play.root.model()?.values.assignee).toBe("ada")
				yield* play.expect(role("button", { name: "Assignee: Ada" })).toExist()
			}),
		)
	})
})
