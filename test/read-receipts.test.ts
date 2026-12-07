import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Receipt, SeenBy, seenNames } from "../src/ReadReceipts.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

describe("read receipts", () => {
	it("spells out two names, or three, and counts the rest", () => {
		const from = {}
		expect(seenNames(from, ["Maya"], 2, "en")).toBe("Maya")
		expect(seenNames(from, ["Maya", "Tom", "Ana"], 2, "en")).toBe("Maya, Tom, and Ana")
		expect(seenNames(from, ["Maya", "Tom", "Ana", "Jo"], 2, "en")).toBe("Maya, Tom, and 2 others")
	})

	it("says where a message has got to, and offers Retry when it failed", async () => {
		const read = textOf(await ssr(page((h) => Receipt(h, { status: "read", at: "2026-12-01T14:41:00Z", timeZone: "UTC", locale: "en-US" })), {}))
		expect(read).toContain("Read 2:41")
		const failed = await ssr(page((h) => Receipt(h, { status: "failed", onRetry: "retry" as never })), {})
		expect(failed).toContain('role="alert"')
		expect(textOf(failed)).toContain("Not sent")
		expect(textOf(failed)).toContain("Retry")
	})

	it("names who has seen it, or just Seen in a conversation of two, and nothing when nobody has", async () => {
		const people = [{ id: "a", name: "Maya" }, { id: "b", name: "Tom" }, { id: "c", name: "Ana" }, { id: "d", name: "Jo" }]
		expect(textOf(await ssr(page((h) => SeenBy(h, { people, locale: "en" })), {}))).toContain("Seen by Maya, Tom, and 2 others")
		expect(textOf(await ssr(page((h) => SeenBy(h, { people: people.slice(0, 1), direct: true })), {}))).toBe("Seen")
		expect(textOf(await ssr(page((h) => h.div.children(SeenBy(h, { people: [] }))), {}))).toBe("")
	})
})
