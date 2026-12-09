import { describe, expect, it } from "vitest"
import { takesEvent, triggerActions, triggerRequestOf } from "../src/domain/EventTrigger.ts"

const sources = [{ id: "docs", name: "Team docs", tools: ["recent_pages"] }]
const form = { source: "hook" as const, app: "issues", events: "", pollSource: "docs", tool: "recent_pages", every: 15, label: " New issues " }

describe("event triggers", () => {
	it("asks for a hook or a poll, or names the field that's wrong", () => {
		expect(triggerRequestOf(form, sources)).toEqual({ _tag: "Ok", request: { _tag: "Hook", app: "issues", events: "*", label: "New issues" } })
		expect(triggerRequestOf({ ...form, label: "" }, sources)).toEqual({ _tag: "Problem", field: "label" })
		expect(triggerRequestOf({ ...form, source: "poll", every: 7 }, sources)).toEqual({ _tag: "Ok", request: { _tag: "Poll", source: "docs", tool: "recent_pages", every: 15, label: "New issues" } })
		expect(triggerRequestOf({ ...form, source: "poll", tool: "delete_pages" }, sources)).toEqual({ _tag: "Problem", field: "tool" })
		expect(triggerRequestOf({ ...form, source: "poll", pollSource: "gone" }, sources)).toEqual({ _tag: "Problem", field: "source" })
	})

	it("offers pause to a listening trigger, check now to a listening poll, and resume to a stopped one", () => {
		const hook = { id: "a", label: "A", source: "hook" as const, app: "X", events: "*", stage: "listening" as const }
		expect(triggerActions(hook)).toEqual(["pause", "remove"])
		expect(triggerActions({ ...hook, source: "poll" })).toEqual(["pause", "check", "remove"])
		expect(triggerActions({ ...hook, stage: "failing" })).toEqual(["resume", "remove"])
	})

	it("takes the events its filter names", () => {
		expect(takesEvent("issue.*", "issue.opened")).toBe(true)
		expect(takesEvent("issue.labeled, message", "message")).toBe(true)
		expect(takesEvent("issue.*", "issues.opened")).toBe(false)
		expect(takesEvent("*", "anything")).toBe(true)
	})
})
