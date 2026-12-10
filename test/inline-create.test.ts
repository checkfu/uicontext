import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import type { Property } from "../src/domain/Record.ts"
import { InlineCreateMessage, refusal } from "../src/InlineCreate.core.ts"
import { InlineCreate, InlineCreateEvents, type InlineCreateProps, NONE, valuesOf } from "../src/InlineCreate.ts"

// Inline create: a record added in place, its chips starting from the parent's values, the card
// kept open for the next one, and a refused one's words offered back.

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "doing", label: "In progress" }] },
	{ key: "priority", label: "Priority", kind: "select", empty: "No priority", options: [{ value: "high", label: "High" }] },
	{ key: "assignee", label: "Assignee", kind: "person", empty: "Unassigned", options: [{ value: "ada", label: "Ada" }] },
]
const props: InlineCreateProps = { id: "ENG-7", label: "Add sub-issue", fields, values: { priority: "high", team: "eng" } }

describe("InlineCreate", () => {
	it("starts its chips from the parent, a required field on its first choice", () => {
		const s = Story.start(InlineCreate, props)
		expect(valuesOf(props, s.current.model)).toEqual({ status: "todo", priority: "high", assignee: null, team: "eng" })
	})

	it("creates on Enter, keeps the card and its chips, and closes on request", () => {
		const s = Story.start(InlineCreate, props)
		s.send(InlineCreateMessage.ClickedAdd())
		s.send(InlineCreateMessage.Submitted({ close: false }))
		expect(s.current.emitted).toEqual([])
		s.send(InlineCreateMessage.PickedValue({ key: "assignee", value: "ada" }))
		s.send(InlineCreateMessage.PickedValue({ key: "priority", value: NONE }))
		s.send(InlineCreateMessage.ChangedTitle({ title: "  Round each line  " }))
		s.send(InlineCreateMessage.Submitted({ close: false }))
		s.emitted(InlineCreateEvents.RequestedCreate({ request: "ENG-7:create:1", title: "Round each line", description: "", values: { status: "todo", priority: null, assignee: "ada", team: "eng" } }))
		expect(s.current.model).toMatchObject({ open: true, title: "", picked: { assignee: "ada", priority: null } })
		s.send(InlineCreateMessage.ChangedTitle({ title: "Sum after rounding" }))
		s.send(InlineCreateMessage.Submitted({ close: true }))
		expect(s.current.model.open).toBe(false)
		expect(s.current.emitted.at(-1)).toMatchObject({ request: "ENG-7:create:2", title: "Sum after rounding", values: { assignee: "ada" } })
	})

	it("keeps the words on Escape, and offers a refused one's back", () => {
		const s = Story.start(InlineCreate, props)
		s.send(InlineCreateMessage.ClickedAdd())
		s.send(InlineCreateMessage.ChangedTitle({ title: "Half typed" }))
		s.send(InlineCreateMessage.ClickedCancel())
		s.send(InlineCreateMessage.ClickedAdd())
		expect(s.current.model.title).toBe("Half typed")
		s.send(InlineCreateMessage.Submitted({ close: true }))
		s.emitted(InlineCreateEvents.RequestedCreate({ request: "ENG-7:create:1", title: "Half typed", description: "", values: { status: "todo", priority: "high", assignee: null, team: "eng" } }))
		const refused = { ...props, outcomes: [{ _tag: "Refused" as const, request: "ENG-7:create:1", reason: "That team is archived." }] }
		s.props(refused)
		expect(refusal(refused, s.current.model)).toEqual({ request: "ENG-7:create:1", reason: "That team is archived." })
		s.send(InlineCreateMessage.ClickedEditAgain({ request: "ENG-7:create:1" }))
		expect(s.current.model).toMatchObject({ open: true, title: "Half typed" })
		expect(refusal(refused, s.current.model)).toBeNull()
	})
})
