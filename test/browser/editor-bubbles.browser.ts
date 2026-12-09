import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { afterEach, describe, expect, it } from "vitest"
import { Editor } from "../../src/Editor.ts"
import { find, mount, until } from "./harness.ts"

// A comment bubble sits in the margin beside the text. When something ends the margin (a side panel
// beside the page), the bubble moves in and keeps clear of that edge.

const Host = Html.component({ name: "BubbleHost", model: Schema.Struct({ room: Schema.Number }), message: Schema.Never }).make({
	init: () => ({ room: 56 }),
	update: {},
	view: (h, model) =>
		h.div.attrs({ id: "page", style: `width: ${640 + model.room}px; overflow: auto; padding: 24px 0` }).children(
			h.div.attrs({ style: "width: 640px" }).children(
				Editor(h, {
					key: "doc",
					props: {
						id: "doc",
						label: "Page",
						blocks: [{ id: "a", type: "paragraph", content: [{ text: "Is this still right?" }] }],
						comments: [{ id: "c1", range: { anchor: { block: "a", offset: 8 }, focus: { block: "a", offset: 13 } }, count: 12 }],
					},
					onEmit: () => undefined,
				}),
			),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

describe("comment bubbles", () => {
	it("keep clear of the edge that ends a narrow margin", async () => {
		const mounted = mount(Host, {}, { width: 900, height: 400 })
		dispose = mounted.dispose
		const bubble = await find(mounted.root, "[data-comment-bubble]")
		const page = mounted.root.querySelector("#page")!.getBoundingClientRect()
		const text = mounted.root.querySelector('[data-block="a"]')!.getBoundingClientRect()
		await until(() => bubble.style.top !== "", "the bubble is placed")
		const box = bubble.getBoundingClientRect()
		expect(page.right - box.right).toBeGreaterThanOrEqual(12)
		expect(box.left).toBeGreaterThan(text.right)
	})
})
