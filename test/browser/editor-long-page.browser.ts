import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { Block, makeBlock } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { only } from "../../src/Emit.ts"
import { find, mount, until } from "./harness.ts"

// A long page: a block drawn again (a box checked, a stored picture coming back) takes its old
// element's place. The thousands of blocks after it stay put rather than each being moved.

const blocks: ReadonlyArray<Block> = Array.from({ length: 2_000 }, (_, i) =>
	i === 5 ? makeBlock(`b${i}`, "todo", [{ text: "Ship it" }], { checked: false }) : makeBlock(`b${i}`, "paragraph", [{ text: `Line ${i} of a long page.` }]))

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
const Host = Html.component({ name: "LongPageHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
	init: () => ({ blocks }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) => Editor(h, { key: "doc", props: { id: "doc", label: "Page", blocks: model.blocks }, onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }) }),
})

let dispose = async () => {}
afterEach(() => dispose())

describe("a long page", () => {
	it("draws a changed block again in its place, moving no other block", async () => {
		const mounted = mount(Host, {}, { width: 900, height: 700 })
		dispose = mounted.dispose
		// the live editor, not the page drawn before it
		await find(mounted.root, '[contenteditable="true"] [data-block="b5"] input[type="checkbox"]')
		await new Promise((settle) => setTimeout(settle, 300))
		const root = mounted.root.querySelector<HTMLElement>('[contenteditable="true"]')!
		const box = root.querySelector<HTMLInputElement>('[data-block="b5"] input[type="checkbox"]')!
		const added: Array<Node> = []
		const watch = new MutationObserver((records) => { for (const r of records) added.push(...r.addedNodes) })
		watch.observe(root, { childList: true })
		box.click()
		await until(() => mounted.root.querySelector<HTMLInputElement>('[data-block="b5"] input[type="checkbox"]')?.checked === true, "the box is checked")
		await new Promise((settle) => setTimeout(settle, 100))
		watch.disconnect()
		expect(root.children).toHaveLength(2_000)
		expect(added.length).toBeLessThan(5)
	})
})
