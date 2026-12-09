import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Block, paragraph, plainText } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { caretAtEnd, find, mount, until } from "./harness.ts"

// Blocks that move slide from where they were. On a long page every place is read before any slide
// starts: a slide started between two reads made the next read lay the page out again, once per
// moved block, and a drop on a 5,000-block page took 50 seconds.

const Message = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
const Long = Html.component({
	name: "LongPage",
	model: Schema.Struct({ blocks: Schema.Array(Block) }),
	message: Message,
}).make({
	init: () => ({ blocks: Array.from({ length: 1500 }, (_, i) => paragraph(`b${i}`, `Line ${i}`)) }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		h.div.attrs({ style: "padding: 40px 80px" }).children(
			Editor(h, {
				props: { id: "long", label: "Page", blocks: model.blocks },
				onEmit: {
					RequestedChange: ({ blocks }) => Message.Edited({ blocks }),
					RequestedPickCommand: () => undefined,
					RequestedQueryMention: () => undefined,
					RequestedAction: () => undefined,
					RequestedOpenLink: () => undefined,
					RequestedOpenMention: () => undefined,
					RequestedOpenComment: () => undefined,
					Blurred: () => undefined,
					RequestedUpload: () => undefined,
					RequestedPressButton: () => undefined,
					RequestedMoveBlocks: () => undefined,
					RequestedCancelUpload: () => undefined,
					RequestedRetryUpload: () => undefined,
				},
			}),
			h.output.children(model.blocks.slice(0, 3).map((b) => plainText(b.content)).join(" | ")),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

describe("moving a block on a long page", () => {
	it("reads every place before any block slides, and slides only what's near the screen", async () => {
		const mounted = mount(Long, {})
		dispose = mounted.dispose
		const editor = await find(mounted.root, '[role="textbox"][contenteditable="true"]')
		await find(editor, '[data-block="b1499"] [data-text]')
		editor.focus()
		caretAtEnd(editor.querySelector('[data-block="b0"] [data-text]')!)
		await userEvent.keyboard("{Escape}")
		await until(() => editor.querySelector('[data-block="b0"]')?.hasAttribute("data-selected") === true, "the block is chosen")

		const animate = Element.prototype.animate
		const measure = Element.prototype.getBoundingClientRect
		let slides = 0
		let readsAfterSlide = 0
		// a read after a slide started and before the next frame's callbacks end: in the slide's own task it
		// lays the page out again. The frame's first callbacks were asked for before the slides (the handles
		// placing themselves once); a later frame, which a busy machine can fit in before any timer, is free.
		let sliding = false
		Element.prototype.animate = function (this: Element, ...args: Parameters<Element["animate"]>) {
			slides += 1
			if (!sliding) requestAnimationFrame(() => (sliding = false))
			sliding = true
			return animate.apply(this, args)
		}
		Element.prototype.getBoundingClientRect = function (this: Element) {
			if (sliding && this.hasAttribute("data-block")) readsAfterSlide += 1
			return measure.call(this)
		}
		try {
			await userEvent.keyboard("{Alt>}{Shift>}{ArrowDown}{/Shift}{/Alt}")
			await until(() => mounted.root.querySelector("output")?.textContent === "Line 1 | Line 0 | Line 2", "the block moved down")
		} finally {
			Element.prototype.animate = animate
			Element.prototype.getBoundingClientRect = measure
		}
		expect(slides).toBe(2)
		// the handles go beside the chosen block once: one read, however long the page (main read all 1,500)
		expect(readsAfterSlide).toBeLessThanOrEqual(1)
	})
})
