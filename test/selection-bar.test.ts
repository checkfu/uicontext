import { UiSchema } from "effect/ui"
import { Html, HtmlServer } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { SelectionBar } from "../src/SelectionBar.ts"

// The selection's bar. Calm by default: the count, one Actions menu and ✕. The full bar has a button
// per field and "…" for the rest.

const Message = UiSchema.TaggedEnum({ Cleared: {}, Opened: { field: Schema.String }, Picked: {}, Archived: {} })

const Page = Html.component({
	name: "BarPage",
	props: Schema.Struct({ variant: Schema.optional(Schema.Literals(["compact", "full"])), single: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({}),
	message: Message,
}).make({
	init: () => ({}),
	update: { Cleared: ($) => $.model, Opened: ($) => $.model, Picked: ($) => $.model, Archived: ($) => $.model },
	view: (h) =>
		SelectionBar(h, {
			label: "Issues: selected rows",
			count: "2 selected",
			clear: { label: "Clear selection", onClear: Message.Cleared() },
			...(h.props.single === true
				? { actions: [{ key: "archive", label: "Archive", onPress: Message.Archived() }] }
				: {
						fields: [{ key: "status", label: "Status", shortcut: "s", onPress: Message.Opened({ field: "status" }) }],
						more: { label: "More actions", entries: [{ _tag: "Item", value: "trash", label: "Delete" }], onSelect: () => Message.Picked() },
					}),
			variant: h.props.variant,
		}),
})

const render = (props: { readonly variant?: "compact" | "full"; readonly single?: boolean }) => Effect.runPromise(HtmlServer.renderToHtml(Page, props)).then(({ html }) => html)

describe("SelectionBar", () => {
	it("reads as the count, one Actions menu and a way out, by default", async () => {
		const html = await render({})
		expect(html).toMatch(/role="toolbar"[^>]*aria-label="Issues: selected rows"/u)
		expect(html).toContain(">2 selected<")
		expect(html).toContain(">Actions<")
		expect(html).not.toMatch(/>Status</u)
		// ✕ comes last
		expect(html.indexOf("Actions")).toBeLessThan(html.indexOf('aria-label="Clear selection"'))
	})

	it("shows the only action as itself rather than a menu of one", async () => {
		const html = await render({ single: true })
		expect(html).toMatch(/<button[^>]*>Archive</u)
		expect(html).not.toContain(">Actions<")
	})

	it("lays out a button per field and a menu of the rest when full", async () => {
		const html = await render({ variant: "full" })
		expect(html).toMatch(/aria-label="Clear selection"[^>]*aria-keyshortcuts="Escape"|aria-keyshortcuts="Escape"[^>]*aria-label="Clear selection"/u)
		expect(html).toMatch(/aria-keyshortcuts="s"[^>]*>Status</u)
		expect(html).toContain('aria-label="More actions"')
	})
})
