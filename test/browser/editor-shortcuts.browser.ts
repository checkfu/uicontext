import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Block, type BlockType, paragraph } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { only } from "../../src/Emit.ts"
import { caretAtEnd, find, frames, mount, until } from "./harness.ts"

// Typed Markdown, as the browser delivers it a character at a time: `[words](address)` becomes a link
// when its bracket closes, and what's typed next isn't part of it. A line's prefix makes only a block
// the editor holds: `> ` is a quote in an editor without toggles, and no key makes a toggle there.

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })

/** An editor on one empty line, holding every block type or only `blockTypes`. */
const host = (blockTypes?: ReadonlyArray<BlockType>) =>
	Html.component({ name: "TypedHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
		init: () => ({ blocks: [paragraph("b1", "")] }),
		update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
		view: (h, model) =>
			h.div.children(
				Editor(h, {
					key: "doc",
					props: { id: "doc", label: "Page", blocks: model.blocks, ...(blockTypes === undefined ? {} : { blockTypes }) },
					onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }),
				}),
				// what the app holds: each block's type and runs
				h.output.children(model.blocks.map((b) => `${b.type}:${JSON.stringify(b.content)}`).join(" | ")),
			),
	})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	dispose = async () => {}
})

const mod = /Mac|iPhone|iPad/u.test(navigator.platform) ? "Meta" : "Control"

const setup = async (blockTypes?: ReadonlyArray<BlockType>) => {
	const mounted = mount(host(blockTypes), {})
	dispose = mounted.dispose
	const editor = await find<HTMLElement>(mounted.root, '[role="textbox"][contenteditable="true"]')
	editor.focus()
	caretAtEnd(editor)
	return { editor, held: () => mounted.root.querySelector("output")!.textContent ?? "" }
}

describe("Markdown typed in the editor", () => {
	it("a link written as `[words](address)` becomes one when its bracket closes, and what's typed next isn't linked", async () => {
		const { editor, held } = await setup()
		// to the test's keyboard a single "[" opens a key descriptor: doubled, it types the bracket
		await userEvent.keyboard("See [[the docs](example.com) now")
		const words = "paragraph:" + JSON.stringify([{ text: "See " }, { text: "the docs", href: "https://example.com" }, { text: " now" }])
		await until(() => held() === words, `the link is made and the rest stays plain: ${held()}`)
		expect(editor.querySelector('a[href="https://example.com"]')?.textContent).toBe("the docs")
	})

	it("`> ` makes a quote in an editor that holds no toggles, and no key makes a toggle there", async () => {
		const { held } = await setup(["paragraph", "quote"])
		await userEvent.keyboard("> Said")
		await until(() => held() === 'quote:[{"text":"Said"}]', `the prefix makes a quote: ${held()}`)
		// Mod+Alt+7 turns a line into a toggle where the editor holds them
		await userEvent.keyboard(`{${mod}>}{Alt>}7{/Alt}{/${mod}}`)
		await frames(3)
		expect(held()).toBe('quote:[{"text":"Said"}]')
	})
})
