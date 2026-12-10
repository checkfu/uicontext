import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { Block, makeBlock } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { only } from "../../src/Emit.ts"
import { userEvent } from "vitest/browser"
import { caretAtEnd, find, mount, until } from "./harness.ts"

// A long page: a block drawn again (a box checked, a stored picture coming back) takes its old
// element's place. The thousands of blocks after it stay put rather than each being moved. Every
// block chosen at once lights up at once, without a fade for each. A paste of thousands of blocks
// draws a chunk at a time, and the caret lands after them.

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

	it("chooses every block with Mod+A twice, starting no fade on each", async () => {
		const mounted = mount(Host, {}, { width: 900, height: 700 })
		dispose = mounted.dispose
		const text = await find(mounted.root, '[contenteditable="true"] [data-block="b1"] [data-text]')
		const root = mounted.root.querySelector<HTMLElement>('[contenteditable="true"]')!
		root.focus()
		caretAtEnd(text)
		// a plain color for a chosen block, whatever the page's theme
		const look = document.createElement("style")
		look.textContent = "[data-block][data-selected] { background-color: rgb(28 74 205 / 0.14) }"
		document.head.append(look)
		// the fades the choosing starts, counted as the blocks are marked, before any of them ends
		let started = -1
		const watch = new MutationObserver(() => {
			if (started !== -1 || root.querySelectorAll("[data-block][data-selected]").length < 2_000) return
			started = document.getAnimations().filter((a) => a instanceof CSSTransition && a.transitionProperty === "background-color").length
		})
		watch.observe(root, { subtree: true, attributes: true, attributeFilter: ["data-selected"] })
		const mod = /Mac/u.test(navigator.platform) ? "Meta" : "Control"
		await userEvent.keyboard(`{${mod}>}a{/${mod}}`)
		await userEvent.keyboard(`{${mod}>}a{/${mod}}`)
		await until(() => started !== -1, "every block is chosen")
		watch.disconnect()
		look.remove()
		expect(started).toBe(0)
	})

	it("draws a paste of thousands of blocks a chunk at a time, and a key typed meanwhile lands after them", async () => {
		const mounted = mount(Host, {}, { width: 900, height: 700 })
		dispose = mounted.dispose
		const text = await find(mounted.root, '[contenteditable="true"] [data-block="b1999"] [data-text]')
		const root = mounted.root.querySelector<HTMLElement>('[contenteditable="true"]')!
		await until(() => root.querySelectorAll(":scope > [data-block]").length === 2_000, "the page is drawn")
		root.focus()
		caretAtEnd(text)
		const data = new DataTransfer()
		data.setData("text/plain", Array.from({ length: 3_000 }, (_, i) => `Pasted ${i}`).join("\n\n"))
		root.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }))
		// the paste's own task draws its first thousand, not all of them
		expect(root.querySelectorAll(":scope > [data-block]").length).toBeLessThanOrEqual(3_001)
		await userEvent.keyboard("!")
		await until(() => root.querySelectorAll(":scope > [data-block]").length >= 5_000, "every block is drawn")
		const last = Array.from(root.querySelectorAll<HTMLElement>(":scope > [data-block]")).find((b) => b.textContent?.includes("Pasted 2999"))
		expect(last?.textContent).toBe("Pasted 2999!")
	})
})
