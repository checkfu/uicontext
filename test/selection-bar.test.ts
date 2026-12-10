import { UiSchema } from "effect/ui"
import { Html, HtmlServer } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { SelectionBar } from "../src/SelectionBar.ts"

// The selection's bar: the count with a ✕ that clears it, a button per field, and "…" for the rest.

const Message = UiSchema.TaggedEnum({ Cleared: {}, Opened: { field: Schema.String }, Picked: {} })

const Page = Html.component({ name: "BarPage", model: Schema.Struct({}), message: Message }).make({
	init: () => ({}),
	update: { Cleared: ($) => $.model, Opened: ($) => $.model, Picked: ($) => $.model },
	view: (h) =>
		SelectionBar(h, {
			label: "Issues: selected rows",
			count: "2 selected",
			clear: { label: "Clear selection", onClear: Message.Cleared() },
			fields: [{ key: "status", label: "Status", shortcut: "s", onPress: Message.Opened({ field: "status" }) }],
			more: { label: "More actions", entries: [{ _tag: "Item", value: "trash", label: "Delete" }], onSelect: () => Message.Picked() },
		}),
})

describe("SelectionBar", () => {
	it("says how many, offers a way out, the fields' pickers and a menu of the rest", async () => {
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Page, {}))
		expect(html).toMatch(/role="toolbar"[^>]*aria-label="Issues: selected rows"/u)
		expect(html).toContain(">2 selected<")
		expect(html).toMatch(/aria-label="Clear selection"[^>]*aria-keyshortcuts="Escape"|aria-keyshortcuts="Escape"[^>]*aria-label="Clear selection"/u)
		expect(html).toMatch(/aria-keyshortcuts="s"[^>]*>Status</u)
		expect(html).toContain('aria-label="More actions"')
	})
})
