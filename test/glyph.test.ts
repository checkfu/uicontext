import * as Native from "@effect/ui-native/Native"
import { Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { choiceItems } from "../src/Detail.core.ts"
import { GlyphView } from "../src/Glyph.ts"
import { GlyphView as NativeGlyphView } from "../src/native/Glyph.ts"
import { themeSource } from "../src/native/Theme.ts"
import { serverHtml } from "./kit-harness.ts"
import { role, run } from "./hosts/native.ts"

// No one where a person would be, and the duplicate and triage marks on a status ring.

const NoAssignee = Native.component({ name: "NoAssignee", model: Schema.Struct({}), message: Schema.Never, reads: { theme: themeSource } }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => h.view.children(NativeGlyphView(h, { _tag: "NoOne", label: "No assignee" }, 20)),
})

describe("glyphs", () => {
	it("draws no one as a named picture, and stamps a duplicate and a triage ring", async () => {
		const html = await serverHtml((h) => [
			GlyphView(h, { _tag: "NoOne", label: "No assignee" }),
			GlyphView(h, { _tag: "Ring", color: "currentColor", progress: 1, mark: "slash", label: "Duplicate" }),
			GlyphView(h, { _tag: "Ring", color: "currentColor", progress: 0, mark: "swap", label: "Triage" }),
		])
		expect(html).toMatch(/role="img"[^>]*aria-label="No assignee"|aria-label="No assignee"[^>]*role="img"/u)
		expect(html).toContain('stroke-dasharray="2.2 1.7"')
		expect(html).toContain('aria-label="Duplicate"')
		expect(html).toContain("M4.6 5.9h4.8M4.6 8.1h4.8")
		expect(html).toContain("M4.3 7h5.4")
	})

	it("names no one on a phone too", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(NoAssignee, {})
			yield* play.expect(role("img", { name: "No assignee" })).toExist()
		})))

	it("offers no one first in a person's picker", () => {
		const assignee = { key: "assignee", label: "Assignee", kind: "person" as const, options: [{ value: "maya", label: "Maya" }] }
		const [first] = choiceItems(assignee, "maya", ":none")
		expect(first).toEqual({ value: ":none", label: "No assignee", glyph: { _tag: "NoOne", label: "No assignee" } })
		const priority = { key: "priority", label: "Priority", kind: "select" as const, options: [{ value: "high", label: "High" }] }
		expect(choiceItems(priority, "high", ":none")[0]).toEqual({ value: ":none", label: "No priority" })
	})
})
