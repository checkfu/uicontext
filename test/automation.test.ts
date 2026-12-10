import { describe, expect, it } from "vitest"
import { type Automation, automationText, type FieldMatch, meets, runAutomations, startsMeeting } from "../src/domain/Automation.ts"
import type { Item, Property } from "../src/domain/Record.ts"

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Not started" }, { value: "doing", label: "In progress" }, { value: "done", label: "Done" }] },
	{ key: "start", label: "Start", kind: "date" },
	{ key: "owner", label: "Owner", kind: "person", options: [{ value: "ana", label: "Ana" }] },
]
const started: Automation = { id: "a", on: true, when: { kind: "set", key: "status", to: "doing" }, then: [{ key: "start", to: { kind: "today" } }] }
const added: Automation = { id: "b", on: true, when: { kind: "added" }, then: [{ key: "owner", to: { kind: "me" } }] }
const context = { today: "2026-12-08", me: "ana" }
const task = (status: string): Item => ({ id: "t", title: "Task", values: { status, start: null } })

describe("database automations", () => {
	it("runs when its field is set to its value, once, and not when switched off", () => {
		expect(runAutomations([started], fields, task("todo"), task("doing"), context)).toEqual({ item: { ...task("doing"), values: { status: "doing", start: "2026-12-08" } }, ran: ["a"] })
		expect(runAutomations([started], fields, task("doing"), task("doing"), context).ran).toEqual([])
		expect(runAutomations([started], fields, task("todo"), task("done"), context).ran).toEqual([])
		expect(runAutomations([{ ...started, on: false }], fields, task("todo"), task("doing"), context).ran).toEqual([])
	})

	it("runs on a record added, and reads in plain words", () => {
		expect(runAutomations([added, started], fields, null, task("todo"), context).item.values["owner"]).toBe("ana")
		expect(automationText(started, fields, "task")).toBe("When Status is set to In progress, set Start to today")
		expect(automationText(added, fields, "task")).toBe("When a task is added, set Owner to the person who changed it")
	})

	it("starts when a change makes a record meet every condition, not on edits while it already does", () => {
		const urgentBug: ReadonlyArray<FieldMatch> = [{ key: "priority", to: "urgent" }, { key: "labels", to: "bug" }]
		const issue = (priority: string, labels: ReadonlyArray<string>): Item => ({ id: "i", title: "Issue", values: { priority, labels } })
		expect(meets(issue("urgent", ["bug", "ui"]), urgentBug)).toBe(true)
		expect(meets(issue("low", ["bug"]), urgentBug)).toBe(false)
		expect(meets(issue("low", []), [])).toBe(true)
		expect(startsMeeting(urgentBug, issue("low", ["bug"]), issue("urgent", ["bug"]))).toBe(true)
		expect(startsMeeting(urgentBug, null, issue("urgent", ["bug"]))).toBe(true)
		expect(startsMeeting(urgentBug, issue("urgent", ["bug"]), issue("urgent", ["bug", "ui"]))).toBe(false)
		expect(startsMeeting(urgentBug, issue("urgent", ["bug"]), issue("low", ["bug"]))).toBe(false)
	})
})
