import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { commands } from "vitest/browser"
import { Inbox } from "../../src/Inbox.ts"
import { sx } from "../../src/Sx.ts"
import { scheme } from "../../src/themes.stylex.ts"
import { find, mount } from "./harness.ts"

// Inbox on a touch screen: a row's Read, Snooze and Done are plain buttons in the row, not the
// floating toolbar a pointer's hover shows.

const Host = Html.component({ name: "InboxTouchHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		h.div.attrs(sx(scheme.light)).children(Inbox(h, {
			props: {
				label: "Inbox",
				now: "2026-12-01T12:00:00Z",
				snoozeChoices: [{ label: "Tomorrow", until: "2026-12-02T09:00:00Z" }],
				items: [{ id: "i1", title: "Export button does nothing", summary: "New in triage", href: "/issues/1", at: "2026-12-01T11:30:00Z", read: false }],
			},
		})),
})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	await commands.touchScreen(false)
})

it("shows a row's tools as plain buttons on a touch screen", async () => {
	await commands.touchScreen(true)
	const mounted = mount(Host, {}, { width: 390 })
	dispose = mounted.dispose
	const done = await find(mounted.root, "button[title^='Done']")
	const tools = getComputedStyle(done.parentElement!)
	expect(tools.opacity).toBe("1")
	// no frame around them: no inset, no edge, no fill
	expect(tools.paddingTop).toBe("0px")
	expect(tools.boxShadow).toBe("none")
	expect(tools.backgroundColor).toBe("rgba(0, 0, 0, 0)")
})
