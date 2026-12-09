import { readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { describe, expect, it } from "vitest"

// The diff view is the app's to pass: an app that proposes edits to text or code (tables, the
// automation builder) shows them as diffs, and one that doesn't (team chat) doesn't ship the diff view.

const root = resolve(import.meta.dirname, "..")

// every source file a module reaches through its relative imports, dynamic ones included
const reach = (entry: string) => {
	const seen = new Set<string>()
	const walk = (file: string) => {
		if (seen.has(file)) return
		seen.add(file)
		const text = readFileSync(file, "utf8")
		for (const match of text.matchAll(/(?:from|import)\s*\(?\s*"(\.{1,2}\/[^"]+\.ts)"/gu)) {
			if (/^import\s+type\b/mu.test(text.slice(Math.max(0, match.index - 200), match.index + match[0].length).split("\n").at(-1) ?? "")) continue
			walk(join(dirname(file), match[1]!))
		}
	}
	walk(join(root, entry))
	return [...seen].map((file) => file.slice(root.length + 1))
}

describe("the assistant panel's diff view", () => {
	it("is part of tables, whose assistant proposes multi-line edits", () => {
		expect(readFileSync(join(root, "src/templates/tables/App.ts"), "utf8")).toContain("AssistantPanelWithDiff(h, {")
		expect(reach("src/templates/tables/App.ts")).toContain("src/Diff.ts")
	})

	it("is part of the automation builder, whose assistant proposes changes to steps", () => {
		expect(readFileSync(join(root, "src/templates/automation-builder/pages/workflows/WorkflowPage.ts"), "utf8")).toContain("AssistantPanelWithDiff(h, {")
		expect(reach("src/templates/automation-builder/pages/workflows/WorkflowPage.ts")).toContain("src/Diff.ts")
	})

	it("stays out of team chat's Ask panel, which proposes actions only", () => {
		expect(reach("src/templates/team-chat/components/AskPanel.ts")).not.toContain("src/Diff.ts")
	})
})
