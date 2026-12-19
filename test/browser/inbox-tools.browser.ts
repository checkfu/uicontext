import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { commands } from "vitest/browser"
import { Inbox, type InboxItem } from "../../src/Inbox.ts"
import { only } from "../../src/Emit.ts"
import { sx } from "../../src/Sx.ts"
import { scheme } from "../../src/themes.stylex.ts"
import { find, mount, until } from "./harness.ts"

// A row's tools float where its time sits, and the time fades out to make room for them. Faded, the
// time used to lie over the tools and take their clicks: with a real mouse on the row, Done is
// pressed where the time is.

const Message = UiSchema.TaggedEnum({ MarkedDone: { item: Schema.String } })

const item: InboxItem = { id: "i1", title: "Export button does nothing", summary: "New in triage", href: "/issues/1", at: "2026-12-01T11:30:00Z", read: false }

const Host = Html.component({ name: "InboxToolsHost", model: Schema.Struct({ done: Schema.Array(Schema.String) }), message: Message }).make({
	init: () => ({ done: [] }),
	update: { MarkedDone: ($, { item }) => $.evolve({ done: (all) => [...all, item] }) },
	view: (h, model) =>
		h.div.attrs(sx(scheme.light)).children(
			h.output.attrs({ "data-done": model.done.join(",") }),
			Inbox(h, {
				props: {
					label: "Inbox",
					now: "2026-12-01T12:00:00Z",
					snoozeChoices: [{ label: "Tomorrow", until: "2026-12-02T09:00:00Z" }],
					items: [item],
				},
				onEmit: only({ RequestedDone: ({ item }) => Message.MarkedDone({ item }) }),
			}),
		),
})

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

it("presses a row's Done where its time overlaps it", async () => {
	const mounted = mount(Host, {}, { width: 640 })
	dispose = mounted.dispose
	const { root } = mounted
	const done = await find(root, "button[title^='Done']")
	const time = await find(root, "time")
	// a real mouse comes onto the row: the tools show in the time's place
	await commands.pointTo("li", 5)
	const over = done.getBoundingClientRect()
	const behind = time.getBoundingClientRect()
	// the time is under the tool, and faded: nothing there to take the press
	expect(behind.left).toBeLessThan(over.right)
	expect(behind.right).toBeGreaterThan(over.left)
	expect(getComputedStyle(time).opacity).toBe("0")
	expect(getComputedStyle(time).pointerEvents).toBe("none")
	const pressed = document.elementFromPoint(over.left + over.width / 2, over.top + over.height / 2)
	expect(done.contains(pressed)).toBe(true)
	await commands.pointTo("button[title^='Done']", 2, 0, 0, true)
	await until(() => root.querySelector("output")?.getAttribute("data-done") === "i1", "Done was pressed")
})
