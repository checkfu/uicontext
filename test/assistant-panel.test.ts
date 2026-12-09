import { describe, expect, it } from "vitest"
import { AssistantPanel, AssistantPanelWithDiff, isValueChange, type ProposedChange } from "../src/blocks/AssistantPanelDiff.ts"
import { Diff, newlineDiffers } from "../src/Diff.ts"
import { renderHtml } from "./kitHarness.ts"

// The Assistant Panel shows a one-line value change inline, keeps the file diff for multi-line
// content, and Diff notes a missing final newline only when that is the difference.

describe("Diff's final newline note", () => {
	it("appears only when one side ends with a newline and the other doesn't", async () => {
		expect(newlineDiffers("a", "b")).toBe(false)
		expect(newlineDiffers("a\n", "b\n")).toBe(false)
		expect(newlineDiffers("a\n", "a")).toBe(true)
		expect(await renderHtml(Diff, { id: "d", before: "let a = 1", after: "let a = 2" })).not.toContain("No newline at end of file")
		expect(await renderHtml(Diff, { id: "d", before: "let a = 1\n", after: "let a = 1" })).toContain("No newline at end of file")
	})
})

const agent = { id: "relay", name: "Relay", kind: "agent" } as const
const change = (id: string, before: string, after: string): ProposedChange => ({
	id, title: id, status: "proposed", target: { id: "step", label: "Step 2" }, change: { _tag: "Diff", kind: "code", before, after },
})

describe("AssistantPanel's changes", () => {
	it("tells a one-line value from multi-line content", () => {
		expect(isValueChange("#new-accounts", "#sales")).toBe(true)
		expect(isValueChange("{{form.email}}\n", "{{form.email ?? form.work_email}}\n")).toBe(true)
		expect(isValueChange("a\nb", "a\nc")).toBe(false)
	})

	it("shows a value change inline, the old value struck through and the changed words marked", async () => {
		const html = await renderHtml(AssistantPanelWithDiff, {
			agent, mode: "build", messages: [],
			changes: [change("subject", "New lead", "New lead from {{company}}"), change("filter", "email exists\n", "email exists\nAND not a test\n")],
		})
		expect(html).toContain('aria-label="Change from New lead to New lead from {{company}}"')
		expect(html).toMatch(/<del [^>]*>New lead<\/del>/u)
		expect(html).toMatch(/<ins [^>]*>New lead<span [^>]*> from \{\{company\}\}<\/span><\/ins>/u)
		expect(html).not.toContain("No newline at end of file")
		// the multi-line change keeps the full diff, with its line numbers
		expect(html).toContain("AND not a test")
		expect(html.match(/<del[ >]/gu)?.length).toBe(1)
	})

	it("without the diff view, shows a multi-line change as its old and new lines", async () => {
		const html = await renderHtml(AssistantPanel, { agent, mode: "build", messages: [], changes: [change("filter", "email exists\n", "email exists\nAND not a test\n")] })
		expect(html).toContain("AND not a test")
		expect(html).toMatch(/<ins [^>]*>/u)
		expect(html).not.toContain("No newline at end of file")
	})
})
