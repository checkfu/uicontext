import { describe, expect, it } from "vitest"
import type { Property } from "../src/domain/Record.ts"
import { parseGeneratedRow, placeholdersOf, rowFromTemplate, rowPrompt, withoutPlaceholders, writable } from "../src/domain/RowTemplate.ts"

// Row templates and AI-written rows: what a template starts a row with, what the model is asked, and
// what of its answer fits the database.

const properties: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Not started" }, { value: "doing", label: "In progress" }] },
	{ key: "owner", label: "Owner", kind: "person", options: [{ value: "theo", label: "Theo Lambert" }] },
	{ key: "points", label: "Points", kind: "number" },
	{ key: "due", label: "Due", kind: "date" },
	{ key: "blockedBy", label: "Blocked by", kind: "relation" },
	{ key: "summary", label: "Summary", kind: "text", ai: { preset: "summary" } },
]
const bug = { id: "bug", label: "Bug fix", title: "Fix: {{ what breaks }}", values: { status: "todo" } }

describe("row templates", () => {
	it("finds and drops placeholders, and starts a row from a template by hand", () => {
		expect(placeholdersOf("Fix: {{ what breaks }} in {{area}}")).toEqual(["what breaks", "area"])
		expect(withoutPlaceholders("Fix {{ x }} now")).toBe("Fix now")
		expect(rowFromTemplate(bug, "New task")).toEqual({ title: "Fix", values: { status: "todo" }, body: "" })
		expect(rowFromTemplate({ ...bug, body: "## Steps\n\n1. {{ how to see it }}\n\n## Expected\n" }, "New task").body).toBe("## Steps\n\n1.\n\n## Expected")
		expect(rowFromTemplate({ ...bug, title: "{{ what }}" }, "New task").title).toBe("New task")
	})

	it("asks the model for the writable properties, a few examples and the template", () => {
		expect(writable(properties).map((p) => p.key)).toEqual(["status", "owner", "points", "due"])
		const prompt = rowPrompt({ database: "Launch tasks", properties, examples: [{ id: "a", title: "Ship it", values: { status: "doing" } }], template: bug, request: "Search is slow" })
		expect(prompt).toContain('- "Status": one of "Not started", "In progress"')
		expect(prompt).toContain("Title: Ship it\nStatus: In progress")
		expect(prompt).toContain("Title: Fix: {{ what breaks }}")
		expect(prompt).not.toContain("Blocked by")
		expect(prompt).toContain("Request: Search is slow")
	})

	it("keeps what fits the properties from the model's answer, and says what didn't", () => {
		const reply = 'Sure: {"title": "Fix: search {{ area }}", "values": {"status": "in progress", "Owner": "Theo Lambert", "Points": "3", "due": "2027-01-04T00:00:00Z", "Color": "red", "Blocked by": "x"}} done'
		const row = parseGeneratedRow(reply, properties)
		expect(row.title).toBe("Fix: search")
		expect(row.values).toEqual({ status: "doing", owner: "theo", points: 3, due: "2027-01-04" })
		expect(row.skipped).toEqual(["no property “Color”", "no property “Blocked by”"])
		expect(parseGeneratedRow('{"values": {"Status": "Blocked"}}', properties).skipped).toEqual(["Status: “Blocked” doesn’t fit"])
		expect(parseGeneratedRow("no json here", properties)).toEqual({ title: "", values: {}, skipped: [] })
	})
})
