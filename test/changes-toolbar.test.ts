import { describe, expect, it } from "vitest"
import { stepView } from "../src/ChangesToolbar.core.ts"
import { ChangesToolbar } from "../src/ChangesToolbar.ts"
import { serverHtml, textOf } from "./kit-harness.ts"

// The bar over a change: files or commits with their counts, the size, and the app's controls.

describe("changes toolbar", () => {
	it("steps between the views, wrapping", () => {
		expect(stepView("files", 1)).toBe("commits")
		expect(stepView("files", -1)).toBe("commits")
		expect(stepView("commits", 1)).toBe("files")
	})

	it("shows each view with its count, marks the current one, and keeps the app's controls", async () => {
		const html = await serverHtml((h) => ChangesToolbar(h, { view: "commits", files: 6, commits: 3, additions: 12, deletions: 4, onView: () => undefined as never, end: h.button.children("Split") }))
		expect(textOf(html)).toContain("Files 6 Commits 3")
		expect(textOf(html)).toContain("Split")
		expect(html).toMatch(/aria-selected="true"[^>]*>Commits/u)
	})
})
