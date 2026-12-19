import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { commands, page, userEvent } from "vitest/browser"
import { Block, plainText } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { only } from "../../src/Emit.ts"
import { find, mount, until } from "./harness.ts"

// The gutter's "+" and handle belong to the block level with the pointer, across the editor's whole
// width: a real pointer moving from a block's text onto either, slowly or in one flick, finds it
// there and can click it.

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
const start: ReadonlyArray<Block> = [
	{ id: "h", type: "heading1", content: [{ text: "Launch plan" }] },
	{ id: "a", type: "paragraph", content: [{ text: "Alpha line of text" }] },
	{ id: "b", type: "paragraph", content: [{ text: "Bravo line of text" }] },
]
const Host = Html.component({ name: "HandlesHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
	init: () => ({ blocks: start }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		// a page's column: the text in the middle, the gutter in its left margin
		h.div.attrs({ style: "padding: 32px 120px; max-width: 760px" }).children(
			Editor(h, {
				key: "doc",
				props: { id: "doc", label: "Page", blocks: model.blocks },
				onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }),
			}),
			h.output.children(model.blocks.map((b) => plainText(b.content) || "·").join(" | ")),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const gutterShown = () => {
	const g = document.querySelector<HTMLElement>("[id$='-gutter']")
	return g !== null && g.hasAttribute("data-visible") && getComputedStyle(g).pointerEvents !== "none"
}
const menuOpen = () => document.querySelector('[data-block-handle] button[aria-expanded="true"]') !== null
describe("the gutter's handles", () => {
	for (const [speed, steps] of [["slowly", 120], ["in one flick", 1]] as const) {
		it(`stay while the pointer moves ${speed} from the text onto + and the handle`, async () => {
			const mounted = mount(Host, {}, { width: 1000 })
			dispose = mounted.dispose
			const held = () => mounted.root.querySelector("output")!.textContent ?? ""
			await find(mounted.root, `[data-block="b"] [data-text]`)

			// over Bravo's text, then left onto its handle: the menu opens for Bravo
			await commands.pointTo(`[data-block="b"] [data-text]`, 4)
			await until(gutterShown, "the gutter shows beside Bravo")
			await commands.pointTo("[data-block-handle] button", steps)
			expect(gutterShown()).toBe(true)
			await commands.pointTo("[data-block-handle] button", 1, 0, 0, true)
			await until(menuOpen, "the block menu opens")
			await until(() => mounted.root.querySelector('[data-block="b"][data-selected]') !== null, "Bravo is chosen")
			await userEvent.keyboard("{Escape}")
			await until(() => !menuOpen(), "the menu closes")

			// over the heading's text, then left onto +: a line goes in below the heading
			await commands.pointTo(`[data-block="h"] [data-text]`, 4)
			await until(gutterShown, "the gutter shows beside the heading")
			await commands.pointTo("[data-block-add]", steps)
			expect(gutterShown()).toBe(true)
			await commands.pointTo("[data-block-add]", 1, 0, 0, true)
			await until(() => held().startsWith("Launch plan | · |") || held().startsWith("Launch plan | / |"), "a new line is under the heading")
		})
	}

	it("go away while typing, come back on the next move, and add a line above with Alt", async () => {
		const mounted = mount(Host, {}, { width: 1000 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		await find(mounted.root, `[data-block="a"] [data-text]`)
		await commands.pointTo(`[data-block="a"] [data-text]`, 4, 40, 0, true)
		await until(gutterShown, "the gutter shows beside Alpha")
		await userEvent.keyboard("x")
		await until(() => !gutterShown(), "typing puts the gutter away")
		await commands.pointTo(`[data-block="a"] [data-text]`, 3, 20, 0)
		await until(gutterShown, "a move brings it back")
		await commands.pointTo("[data-block-add]", 6)
		await userEvent.keyboard("{Alt>}")
		await commands.pointTo("[data-block-add]", 1, 0, 0, true)
		await userEvent.keyboard("{/Alt}")
		await until(() => /^Launch plan \| \/ \| Alpha/u.test(held()), "a line goes in above Alpha")
	})

	it("sit on a heading's first line, not the middle of its box", async () => {
		const mounted = mount(Host, {}, { width: 1000 })
		dispose = mounted.dispose
		await find(mounted.root, `[data-block="h"] [data-text]`)
		await commands.pointTo(`[data-block="h"] [data-text]`, 4)
		await until(gutterShown, "the gutter shows")
		const g = document.querySelector<HTMLElement>("[id$='-gutter']")!.getBoundingClientRect()
		const line = document.querySelector(`[data-block="h"] [data-text]`)!.getBoundingClientRect()
		expect(Math.abs(g.top + g.height / 2 - (line.top + Math.min(line.height, parseFloat(getComputedStyle(document.querySelector(`[data-block="h"] [data-text]`)!).lineHeight)) / 2))).toBeLessThan(4)
	})

	it("line up with each other and with the first line of every kind of block", async () => {
		const kinds: ReadonlyArray<Block> = [
			{ id: "p", type: "paragraph", content: [{ text: "Paragraph text" }] },
			{ id: "h1", type: "heading1", content: [{ text: "Heading one" }] },
			{ id: "h2", type: "heading2", content: [{ text: "Heading two" }] },
			{ id: "h3", type: "heading3", content: [{ text: "Heading three" }] },
			{ id: "td", type: "todo", checked: false, content: [{ text: "A thing to do" }] },
			{ id: "bu", type: "bulleted", content: [{ text: "A bullet" }] },
			{ id: "nu", type: "numbered", content: [{ text: "A number" }] },
			{ id: "tg", type: "toggle", content: [{ text: "A toggle" }] },
			{ id: "qu", type: "quote", content: [{ text: "A quote that runs on long enough to wrap onto a second line in this narrow column of text" }] },
			{ id: "ca", type: "callout", content: [{ text: "A callout" }] },
			{ id: "co", type: "code", content: [{ text: "const a = 1\nconst b = 2" }] },
			{ id: "em", type: "paragraph", content: [] },
		]
		const Kinds = Html.component({ name: "KindsHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
			init: () => ({ blocks: kinds }),
			update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
			view: (h, model) =>
				h.div.attrs({ style: "padding: 32px 120px; max-width: 760px" }).children(
					Editor(h, { key: "doc", props: { id: "doc", label: "Page", blocks: model.blocks }, onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }) }),
				),
		})
		const mounted = mount(Kinds, {}, { width: 1000 })
		dispose = mounted.dispose
		await find(mounted.root, `[data-block="em"]`)
		const middle = (r: DOMRect) => r.top + r.height / 2
		const off: Array<string> = []
		for (const block of kinds) {
			await commands.pointTo(`[data-block="${block.id}"]`, 2, 0, 0)
			await commands.pointTo(`[data-block="${block.id}"] [data-text]`, 2, 0, 0)
			await until(() => gutterShown(), `the gutter shows beside ${block.type}`)
			await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
			const plus = middle(document.querySelector("[data-block-add]")!.getBoundingClientRect())
			const grip = middle(document.querySelector("[data-block-handle] button")!.getBoundingClientRect())
			const text = document.querySelector<HTMLElement>(`[data-block="${block.id}"] [data-text]`)!
			const node = document.createTreeWalker(text, NodeFilter.SHOW_TEXT).nextNode()
			let line: number
			const label = document.querySelector(`[data-block="${block.id}"] [data-action="language"]`)
			// a code block's first line is its language label
			if (label !== null) line = middle(label.getBoundingClientRect())
			else if (node === null) {
				const style = getComputedStyle(text)
				line = text.getBoundingClientRect().top + parseFloat(style.paddingTop) + (parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2) / 2
			} else {
				const range = document.createRange()
				range.setStart(node, 0)
				range.setEnd(node, 1)
				line = middle(range.getClientRects()[0]!)
			}
			// each kind with its handles showing, to look at (left out of the repository)
			await page.screenshot({ path: `../../.vitest/handles/${block.id}.png`, element: mounted.root.firstElementChild as HTMLElement })
			if (Math.abs(plus - grip) > 1 || Math.abs(plus - line) > 1) off.push(`${block.type}: + ${plus.toFixed(1)}, grip ${grip.toFixed(1)}, line ${line.toFixed(1)}`)
		}
		expect(off).toEqual([])
	})

	it("match each other in size and weight, with a clear gap before the text", async () => {
		const mounted = mount(Host, {}, { width: 1000 })
		dispose = mounted.dispose
		await find(mounted.root, `[data-block="h"] [data-text]`)
		await commands.pointTo(`[data-block="h"] [data-text]`, 4)
		await until(gutterShown, "the gutter shows beside the heading")
		const add = document.querySelector<HTMLElement>("[data-block-add]")!
		const grip = document.querySelector<HTMLElement>("[data-block-handle] button")!
		const a = add.getBoundingClientRect()
		const b = grip.getBoundingClientRect()
		// the same box, on the same line
		expect([b.width, b.height, b.top]).toEqual([a.width, a.height, a.top])
		// the drawn icons reach as far up and down as each other, within a pixel
		const ink = (el: HTMLElement) =>
			[...el.querySelectorAll<SVGGraphicsElement>("path, circle")].reduce(
			(r, s) => {
				const box = s.getBoundingClientRect()
				return { top: Math.min(r.top, box.top), bottom: Math.max(r.bottom, box.bottom) }
			},
			{ top: Infinity, bottom: -Infinity },
		)
		const plusInk = ink(add)
		const gripInk = ink(grip)
		// a stroked plus's box leaves out its stroke: its line is about 1.4px wide
		expect(Math.abs(gripInk.bottom - gripInk.top - (plusInk.bottom - plusInk.top + 1.4))).toBeLessThan(1)
		// and the handle's hover stops a clear gap short of the heading's first letter: the whole
		// gutter fits a page's 56px margin
		const text = document.querySelector(`[data-block="h"] [data-text]`)!.getBoundingClientRect()
		expect(text.left - b.right).toBeGreaterThanOrEqual(3)
		expect(text.left - b.right).toBeLessThan(6)
	})

	it("sit right beside a nested line or a page link, not out in the page's margin", async () => {
		const link = (id: string, label: string, indent?: number): Block => ({ id, type: "bulleted", indent, content: [{ text: label, mention: { kind: "page", id, label, icon: "📘" } }] })
		const lines: ReadonlyArray<Block> = [
			{ id: "p", type: "paragraph", content: [{ text: "Policies" }] },
			link("l1", "Handbook"),
			link("l2", "Time off", 1),
			{ id: "n", type: "paragraph", indent: 1, content: [{ text: "A nested line" }] },
		]
		const Nested = Html.component({ name: "NestedHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
			init: () => ({ blocks: lines }),
			update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
			view: (h, model) =>
				h.div.attrs({ style: "padding: 32px 120px; max-width: 760px" }).children(
					Editor(h, { key: "doc", props: { id: "doc", label: "Page", blocks: model.blocks }, onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }) }),
				),
		})
		const mounted = mount(Nested, {}, { width: 1000 })
		dispose = mounted.dispose
		await find(mounted.root, `[data-block="n"] [data-text]`)
		const far: Array<string> = []
		for (const { id } of lines) {
			await commands.pointTo(`[data-block="${id}"] [data-text]`, 3)
			await until(gutterShown, `the gutter shows beside ${id}`)
			await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
			const handle = document.querySelector("[data-block-handle] button")!.getBoundingClientRect()
			// where the line's first thing shows: a page link's icon, or the first letter
			const text = mounted.root.querySelector(`[data-block="${id}"] [data-text]`)!
			const first = text.querySelector("[data-mention]") ?? text
			const gap = first.getBoundingClientRect().left - handle.right
			if (gap < 2 || gap > 8) far.push(`${id}: ${gap.toFixed(1)}px`)
		}
		expect(far).toEqual([])
	})

	it("go to the block under a still pointer after a drop, an undo and a redo", async () => {
		const mounted = mount(Host, {}, { width: 1000 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		const mod = /Mac|iPhone|iPad/u.test(navigator.platform) ? "Meta" : "Control"
		await find(mounted.root, `[data-block="b"] [data-text]`)
		// whichever block the gutter's handle is level with
		const beside = () => {
			const g = document.querySelector("[data-block-handle] button")!.getBoundingClientRect()
			const middle = g.top + g.height / 2
			return ["h", "a", "b"].find((id) => {
				const r = mounted.root.querySelector(`[data-block="${id}"]`)!.getBoundingClientRect()
				return middle >= r.top && middle <= r.bottom
			})
		}
		// Bravo dragged up above Alpha, let go over the top half of Alpha's old place
		await commands.pointTo(`[data-block="b"] [data-text]`, 3)
		await until(gutterShown, "the gutter shows beside Bravo")
		await commands.pointTo("[data-block-handle] button", 3)
		await commands.press(true)
		await commands.pointTo(`[data-block="a"]`, 12, 0, -6)
		await commands.press(false)
		await until(() => held().startsWith("Launch plan | Bravo line of text | Alpha"), "Bravo is above Alpha")
		await until(() => beside() === "b", "the handles are beside Bravo, under the pointer")
		// undo puts Alpha back under the pointer: the handles go with the pointer, and Bravo is let go
		await userEvent.keyboard(`{${mod}>}z{/${mod}}`)
		await until(() => held().startsWith("Launch plan | Alpha line of text | Bravo"), "the move is undone")
		await until(() => beside() === "a", "the handles are beside Alpha, under the pointer")
		expect(mounted.root.querySelector("[data-block][data-selected]")).toBeNull()
		// and redo brings Bravo back under it
		await userEvent.keyboard(`{${mod}>}{Shift>}z{/Shift}{/${mod}}`)
		await until(() => held().startsWith("Launch plan | Bravo line of text | Alpha"), "the move is redone")
		await until(() => beside() === "b", "the handles are beside Bravo again")
	})

	it("open the block menu left of the handle, level with it, over neither the block's line nor the page above", async () => {
		const Wide = Html.component({ name: "WideHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
			init: () => ({ blocks: start }),
			update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
			view: (h, model) =>
				// a page with a wide margin, its title close above the first block
				h.div.attrs({ style: "padding: 300px 40px 40px 320px; max-width: 1100px" }).children(
					Editor(h, { key: "doc", props: { id: "doc", label: "Page", blocks: model.blocks }, onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }) }),
				),
		})
		const mounted = mount(Wide, {}, { width: 1100, height: 700 })
		dispose = mounted.dispose
		await find(mounted.root, `[data-block="b"] [data-text]`)
		await commands.pointTo(`[data-block="h"] [data-text]`, 4)
		await until(gutterShown, "the gutter shows beside the heading")
		await commands.pointTo("[data-block-handle] button", 4, 0, 0, true)
		await until(menuOpen, "the block menu opens")
		const popup = () => document.querySelector<HTMLElement>("[data-block-handle] [data-menu-popup], [data-block-handle] [role='menu']")!
		await until(() => popup() !== null && popup().getBoundingClientRect().width > 0, "the menu shows")
		// measured where it rests, after its entrance
		await until(() => popup().getAnimations({ subtree: true }).every((a) => a.playState !== "running"), "the menu settles")
		const menu = popup().getBoundingClientRect()
		const handle = document.querySelector("[data-block-handle] button")!.getBoundingClientRect()
		const line = mounted.root.querySelector(`[data-block="h"]`)!.getBoundingClientRect()
		// left of the handle, so the heading's line stays in view
		expect(menu.right).toBeLessThanOrEqual(handle.left)
		expect(menu.left).toBeGreaterThanOrEqual(0)
		// its top level with the handle's, not up over what's above the block
		expect(Math.abs(menu.top - handle.top)).toBeLessThan(8)
		expect(menu.right).toBeLessThan(line.left)
	})

	it("give the keys back to the editor when Escape closes the block menu", async () => {
		const mounted = mount(Host, {}, { width: 1000 })
		dispose = mounted.dispose
		await find(mounted.root, `[data-block="b"] [data-text]`)
		await commands.pointTo(`[data-block="b"] [data-text]`, 4)
		await until(gutterShown, "the gutter shows beside Bravo")
		await commands.pointTo("[data-block-handle] button", 4, 0, 0, true)
		await until(menuOpen, "the block menu opens")
		await userEvent.keyboard("{Escape}")
		await until(() => !menuOpen(), "the menu closes")
		// no ring left on the handle: the editor has the keys, with Bravo still chosen
		await until(() => document.activeElement?.getAttribute("contenteditable") === "true", "the editor has focus")
		expect(mounted.root.querySelector('[data-block="b"][data-selected]')).not.toBeNull()
		await userEvent.keyboard("{ArrowUp}")
		await until(() => mounted.root.querySelector('[data-block="a"][data-selected]') !== null, "ArrowUp chooses Alpha")
	})

	it("bring a line added at the foot of the view into it", async () => {
		const many: ReadonlyArray<Block> = Array.from({ length: 30 }, (_, i) => ({ id: `l${i}`, type: "paragraph" as const, content: [{ text: `Line ${i}` }] }))
		const Tall = Html.component({ name: "TallHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
			init: () => ({ blocks: many }),
			update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
			view: (h, model) =>
				h.div.attrs({ "data-scroller": "", style: "height: 320px; overflow: auto; padding: 0 120px" }).children(
					Editor(h, { key: "doc", props: { id: "doc", label: "Page", blocks: model.blocks }, onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }) }),
				),
		})
		const mounted = mount(Tall, {}, { width: 1000 })
		dispose = mounted.dispose
		await find(mounted.root, `[data-block="l29"]`)
		const view = mounted.root.querySelector<HTMLElement>("[data-scroller]")!.getBoundingClientRect()
		// the last line whole in view, with the next one below the fold
		const last = many.map((b) => b.id).findLast((id) => mounted.root.querySelector(`[data-block="${id}"]`)!.getBoundingClientRect().bottom <= view.bottom)!
		await commands.pointTo(`[data-block="${last}"] [data-text]`, 4)
		await until(gutterShown, "the gutter shows")
		await commands.pointTo("[data-block-add]", 4, 0, 0, true)
		const added = () => [...mounted.root.querySelectorAll<HTMLElement>("[data-block]")].find((el) => el.textContent === "/")
		await until(() => added() !== undefined, "a line goes in")
		await until(() => added()!.getBoundingClientRect().bottom <= view.bottom + 1, "the new line is in view")
	})

	it("search the block menu: Enter runs what it finds, Comment included", async () => {
		const Asked = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) }, Asked: { action: Schema.String, text: Schema.String } })
		const Commenting = Html.component({ name: "CommentHost", model: Schema.Struct({ blocks: Schema.Array(Block), asked: Schema.String }), message: Asked }).make({
			init: () => ({ blocks: start, asked: "" }),
			update: { Edited: ($, { blocks }) => $.evolve({ blocks }), Asked: ($, { action, text }) => $.evolve({ asked: `${action}: ${text}` }) },
			view: (h, model) =>
				h.div.attrs({ style: "padding: 32px 120px; max-width: 760px" }).children(
					Editor(h, {
						key: "doc",
						props: { id: "doc", label: "Page", blocks: model.blocks, actions: [{ id: "comment", label: "Comment" }] },
						onEmit: only({ RequestedChange: ({ blocks }) => Asked.Edited({ blocks }), RequestedAction: ({ action, text }) => Asked.Asked({ action, text }) }),
					}),
					h.output.children(`${model.blocks.map((b) => b.type).join(" ")} | ${model.asked}`),
				),
		})
		const mounted = mount(Commenting, {}, { width: 1000 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		const search = () => document.querySelector<HTMLInputElement>("[data-block-handle] input")
		const open = async (id: string) => {
			await commands.pointTo(`[data-block="${id}"] [data-text]`, 4)
			await until(gutterShown, "the gutter shows")
			await commands.pointTo("[data-block-handle] button", 4, 0, 0, true)
			await until(() => search() !== null && document.activeElement === search(), "the search field has focus")
		}
		await find(mounted.root, `[data-block="b"] [data-text]`)

		// "head" finds Turn into's headings; Enter turns Bravo into the first
		await open("b")
		// every item's words show: the menu takes nothing from the gutter it opens from
		const labels = [...document.querySelectorAll<HTMLElement>("[data-block-handle] [role^='menuitem'] > span:first-child")]
		expect(labels.length).toBeGreaterThan(3)
		expect(labels.filter((l) => l.getBoundingClientRect().height < 10).map((l) => l.textContent)).toEqual([])
		await userEvent.keyboard("head")
		await until(() => document.querySelectorAll("[data-block-handle] [role='menuitemradio']").length === 3, "three headings found")
		await userEvent.keyboard("{Enter}")
		await until(() => held().startsWith("heading1 paragraph heading1"), "Bravo is a heading")
		await until(() => !menuOpen(), "the menu closes")

		// "comm" finds Comment, which asks the app about Alpha's whole text
		await open("a")
		await userEvent.keyboard("comm")
		await userEvent.keyboard("{Enter}")
		await until(() => held().endsWith("comment: Alpha line of text"), "the app is asked to comment on Alpha")

		// nothing found says so
		await open("a")
		await userEvent.keyboard("zzz")
		await until(() => document.querySelector("[data-block-handle] [role='menu'], [data-block-handle] [data-menu-popup]")?.textContent?.includes("No results") === true, "No results shows")
	})

	it("sit on the block's right end when a narrow page leaves no margin for them", async () => {
		const Narrow = Html.component({ name: "NarrowHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
			init: () => ({ blocks: start }),
			update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
			view: (h, model) =>
				h.div.attrs({ "data-page": "", style: "width: 390px; overflow: auto; padding: 0 16px" }).children(
					Editor(h, { key: "doc", props: { id: "doc", label: "Page", blocks: model.blocks }, onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }) }),
				),
		})
		const mounted = mount(Narrow, {}, { width: 390 })
		dispose = mounted.dispose
		await find(mounted.root, `[data-block="a"]`)
		await commands.pointTo(`[data-block="a"] [data-text]`, 4)
		await until(gutterShown, "the gutter shows")
		const page = mounted.root.querySelector<HTMLElement>("[data-page]")!.getBoundingClientRect()
		const block = mounted.root.querySelector<HTMLElement>(`[data-block="a"]`)!.getBoundingClientRect()
		const g = document.querySelector<HTMLElement>("[id$='-gutter']")!.getBoundingClientRect()
		expect(g.left).toBeGreaterThanOrEqual(page.left)
		expect(Math.abs(g.right - block.right)).toBeLessThan(2)
		// and the handle still opens the block's menu
		await commands.pointTo("[data-block-handle] button", 4, 0, 0, true)
		await until(menuOpen, "the block menu opens")
	})
})
