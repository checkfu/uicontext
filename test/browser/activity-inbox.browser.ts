import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { ActivityInbox } from "../../src/ActivityInbox.ts"
import { find, mount } from "./harness.ts"

// ActivityInbox in a real browser: a row's snippet stops at two whole lines, even when the row's
// side column (a touch-sized Mark read) is taller than its text.

const Host = Html.component({ name: "ActivityInboxHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		ActivityInbox(h, {
			props: {
				filter: "all",
				now: "2026-12-01T12:00:00Z",
				items: [{
					id: "a1",
					kind: "mention",
					actor: { id: "sam", name: "Sam Lee", kind: "person" },
					context: "#incidents",
					snippet: "@Maya customers say the upgrade dialog is cut off on tablets. Screenshots are in the ticket, and support has three more reports from this morning alone.",
					at: "2026-12-01T10:00:00Z",
					unread: true,
					href: "/c/incidents",
				}],
			},
		}),
})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	document.querySelector("#touch-sized")?.remove()
})

it("clamps a long snippet to two whole lines beside a tall Mark read", async () => {
	// a touch screen's Mark read is a whole target, taller than the row's text
	const style = document.createElement("style")
	style.id = "touch-sized"
	style.textContent = "li button { min-block-size: 96px !important } li a span { line-height: 20px !important }"
	document.head.append(style)
	const mounted = mount(Host, {}, { width: 360 })
	dispose = mounted.dispose
	const link = await find(mounted.root, "li a")
	const snippet = link.lastElementChild as HTMLElement
	expect(link.getBoundingClientRect().height).toBeGreaterThan(90)
	expect(snippet.getBoundingClientRect().height).toBeLessThanOrEqual(41)
})
