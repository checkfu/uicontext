import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { Bubble, BubbleGroup } from "../../src/Messaging.ts"
import { find, mount } from "./harness.ts"

// One long word or address in your own message, on a phone: the bubble wraps it inside the thread,
// in a column that ends at the thread's edge, rather than running off its start.

const word = "Benachrichtigungseinstellungssynchronisierungsdienstkonfigurationsüberprüfung"

const Host = Html.component({ name: "Host", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	// as a conversation stacks a row: a column, its group at the end
	view: (h) => h.div.attrs({ style: "display:flex;flex-direction:column;align-items:flex-end;width:360px" }).children(
		BubbleGroup(h, { mine: true, children: [Bubble(h, { mine: true, text: `Check ${word} at https://example.com/${word}` })] }),
	),
})

let dispose = async () => {}
afterEach(() => dispose())

it("keeps a bubble of one long word inside its thread", async () => {
	const mounted = mount(Host, {}, { width: 390 })
	dispose = mounted.dispose
	const thread = await find<HTMLElement>(mounted.root, "div[style]")
	const bubble = thread.firstElementChild!.firstElementChild as HTMLElement
	const outer = thread.getBoundingClientRect()
	const inner = bubble.getBoundingClientRect()
	expect(inner.left).toBeGreaterThanOrEqual(outer.left)
	expect(inner.width).toBeLessThanOrEqual(outer.width * 0.75 + 1)
})
