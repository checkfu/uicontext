import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { Block, plainText } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { BlocksView } from "../../src/EditorBlocks.ts"
import { caretAtEnd, find, mount, until } from "./harness.ts"

// Columns in a real browser: a run of blocks with a column sits side by side, in the editor and
// read-only; Enter stays in its column, a drag moves a block into another column, and the `/` menu
// puts columns in.

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
const start: ReadonlyArray<Block> = [
	{ id: "t", type: "paragraph", content: [{ text: "Above" }] },
	{ id: "l1", type: "paragraph", content: [{ text: "Left one" }], column: 0 },
	{ id: "l2", type: "paragraph", content: [{ text: "Left two" }], column: 0 },
	{ id: "r1", type: "paragraph", content: [{ text: "Right one" }], column: 1 },
	{ id: "z", type: "paragraph", content: [{ text: "Below" }] },
]
const Host = Html.component({ name: "ColumnsHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
	init: () => ({ blocks: start }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		h.div.attrs({ style: "padding-left: 64px" }).children(
			h.section.attrs({ id: "live" }).children(
				Editor(h, {
					key: "doc",
					props: { id: "doc", label: "Page", blocks: model.blocks },
					onEmit: {
						RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }),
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
			),
			h.section.attrs({ id: "read" }).children(BlocksView(h, { blocks: start, label: "Read-only page" })),
			// what the app holds: each block's text and column
			h.output.children(model.blocks.map((b) => `${plainText(b.content)}${b.column === undefined ? "" : `@${b.column}`}`).join(" | ")),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const left = (root: ParentNode, sel: string) => root.querySelector(sel)!.getBoundingClientRect()

describe("columns", () => {
	it("read down: ArrowDown leaves a column for the line below, ArrowUp comes back to the nearest column", async () => {
		const mounted = mount(Host, {}, { width: 900 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		const text = (id: string) => mounted.root.querySelector(`#live [data-block="${id}"] [data-text]`)!
		await find(mounted.root, `#live [data-block="r1"] [data-text]`)
		;(mounted.root.querySelector('#live [contenteditable="true"]') as HTMLElement).focus()
		// from the end of the right column's only line, down to the line below the columns
		caretAtEnd(text("r1"))
		await userEvent.keyboard("{ArrowDown}1")
		await until(() => /\| Below1?[^|]*$/u.test(held()) && held().includes("1"), "the line below the columns")
		expect(held()).toContain("Right one@1 |")
		expect(held()).not.toContain("Left one1")
		// from the start of the line below, up into the left column's last line
		caretAtEnd(text("z"))
		await userEvent.keyboard("{Home}{ArrowUp}2")
		await until(() => held().includes("2"), "typed above")
		expect(held().split(" | ").find((part) => part.includes("2"))).toMatch(/^2Left two@0$/u)
		// and down again from the left column's last line: below the columns, not into the right one
		caretAtEnd(text("l2"))
		await userEvent.keyboard("{ArrowDown}3")
		await until(() => held().includes("3"), "typed below")
		expect(held().split(" | ").find((part) => part.includes("3"))).not.toMatch(/@/u)
	})

	it("sit side by side, keep Enter in a column, and take a dragged block", async () => {
		const mounted = mount(Host, {}, { width: 900 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		await find(mounted.root, `#live [data-block="r1"]`)
		for (const where of ["#live", "#read"]) {
			const l1 = left(mounted.root, `${where} [data-block="l1"]`)
			const l2 = left(mounted.root, `${where} [data-block="l2"]`)
			const r1 = left(mounted.root, `${where} [data-block="r1"]`)
			const below = left(mounted.root, `${where} [data-block="z"]`)
			expect(r1.left).toBeGreaterThan(l1.right - 1)
			expect(Math.abs(r1.top - l1.top)).toBeLessThan(4)
			expect(l2.top).toBeGreaterThan(l1.top)
			expect(below.top).toBeGreaterThanOrEqual(l2.bottom)
		}

		// Enter at the end of the right column's line makes a new line in that column
		const editor = mounted.root.querySelector<HTMLElement>("#live [contenteditable=true]")!
		editor.focus()
		caretAtEnd((await find(mounted.root, `#live [data-block="r1"] [data-text]`)) as Node)
		await userEvent.keyboard("{Enter}Right two")
		await until(() => held() === "Above | Left one@0 | Left two@0 | Right one@1 | Right two@1 | Below", "the new line is in the right column")
		const two = Array.from(mounted.root.querySelectorAll<HTMLElement>("#live [data-block]")).find((e) => e.textContent === "Right two")!
		expect(two.getBoundingClientRect().left).toBeGreaterThan(left(mounted.root, `#live [data-block="l1"]`).right - 1)

		// Backspace at the start of the right column doesn't pull it into the left one
		caretAtEnd(mounted.root.querySelector(`#live [data-block="r1"] [data-text]`)!)
		await userEvent.keyboard("{Home}{Backspace}")
		await new Promise((r) => setTimeout(r, 100))
		expect(held()).toBe("Above | Left one@0 | Left two@0 | Right one@1 | Right two@1 | Below")

		// drag "Left two" by its handle into the right column, above "Right one"
		await userEvent.hover(mounted.root.querySelector(`#live [data-block="l2"] [data-text]`)!)
		const handle = await find(document, "[data-block-handle] button")
		const from = handle.getBoundingClientRect()
		const target = left(mounted.root, `#live [data-block="r1"]`)
		handle.setAttribute("data-test-handle", "")
		await commands.dragBy("[data-test-handle]", target.left + 20 - (from.left + from.width / 2), target.top + 3 - (from.top + from.height / 2), 50)
		await until(() => held() === "Above | Left one@0 | Left two@1 | Right one@1 | Right two@1 | Below", "the block moved into the right column")
	})

	it("puts in 2 columns from the / menu", async () => {
		const mounted = mount(Host, {}, { width: 900 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		const editor = mounted.root.querySelector<HTMLElement>("#live [contenteditable=true]") ?? (await find(mounted.root, "#live [contenteditable=true]"))
		editor.focus()
		caretAtEnd((await find(mounted.root, `#live [data-block="z"] [data-text]`)) as Node)
		await userEvent.keyboard("{Enter}/2 col")
		await find(document, '[role="option"]')
		await userEvent.keyboard("{Enter}")
		await userEvent.keyboard("First")
		await until(() => held().endsWith("Below | First@0 | @1 | "), "two columns with a line below")
	})

	it("makes columns from a drop on a block's right or left edge, and drops the column its last block leaves", async () => {
		const mounted = mount(Host, {}, { width: 900 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		await find(mounted.root, `#live [data-block="z"]`)
		const line = () => document.querySelector<HTMLElement>("[id$='-drop']")!
		let pointer = { x: 0, y: 0, down: 0 }
		// what happened to the pointer, the gutter and the blocks, in order, while a drag starts
		let story: Array<string> = []
		const tell = (what: string) => story.push(`${Math.round(performance.now())} ${what}`)
		const inGutter = (el: EventTarget | null) => el instanceof Element && el.closest("[id$='-gutter']") !== null
		const track = (event: PointerEvent) => {
			pointer = { x: event.clientX, y: event.clientY, down: event.buttons }
			tell(`move ${event.clientX},${event.clientY}${inGutter(event.target) ? " gutter" : ""}`)
		}
		const leftPage = () => tell("pointer left the page")
		// what the press landed on, and whether any block was ever lifted
		let pressed: unknown = null
		let lifted: Array<string | undefined> = []
		const name = (el: Element | null) => (el === null ? null : `${el.tagName.toLowerCase()}${el.id === "" ? "" : `#${el.id}`}${[...el.attributes].filter((a) => a.name.startsWith("data-") || a.name === "aria-label").map((a) => `[${a.name}=${a.value}]`).join("")}`)
		const gutterSeen = () => {
			const g = document.querySelector<HTMLElement>("[id$='-gutter']")
			if (g === null) return null
			const { left, top, width, height } = g.getBoundingClientRect()
			return { visible: g.hasAttribute("data-visible"), events: getComputedStyle(g).pointerEvents, box: { left, top, width, height } }
		}
		const note = (event: PointerEvent) => {
			const target = event.target as Element
			tell(`press on ${name(target)}`)
			pressed = { x: event.clientX, y: event.clientY, target: name(target), parent: name(target.parentElement), handle: target.closest("[data-block-handle]") !== null, inGutter: target.closest("[id$='-gutter']")?.id ?? null, gutter: gutterSeen(), at: performance.now(), primary: event.isPrimary, button: event.button, type: event.pointerType }
		}
		const watch = new MutationObserver((records) => {
			for (const r of records) {
				const el = r.target as HTMLElement
				if (r.type === "attributes" && r.attributeName === "data-visible") tell(`gutter ${el.hasAttribute("data-visible") ? "shown" : "hidden"} at ${JSON.stringify(gutterSeen()?.box)}`)
				if (r.type === "childList") {
					const blocks = (nodes: NodeList) => [...nodes].filter((n): n is HTMLElement => n instanceof HTMLElement).flatMap((n) => [n, ...n.querySelectorAll<HTMLElement>("[data-block], [id$='-gutter']")]).filter((n) => n.dataset["block"] !== undefined || n.id.endsWith("-gutter")).map((n) => n.dataset["block"] ?? "gutter")
					const added = blocks(r.addedNodes)
					const removed = blocks(r.removedNodes)
					if (added.length + removed.length > 0) tell(`dom +${added.join(",")} -${removed.join(",")}`)
				}
			}
			const now = [...mounted.root.querySelectorAll<HTMLElement>("[data-dragging]")].map((el) => el.dataset["block"])
			if (now.length > 0) lifted = now
		})
		watch.observe(mounted.root, { subtree: true, attributes: true, childList: true, attributeFilter: ["data-dragging", "data-visible"] })
		document.addEventListener("pointermove", track)
		document.addEventListener("pointerdown", note, { capture: true })
		document.documentElement.addEventListener("pointerleave", leftPage)
		const stop = dispose
		dispose = async () => {
			document.removeEventListener("pointermove", track)
			document.removeEventListener("pointerdown", note, { capture: true })
			document.documentElement.removeEventListener("pointerleave", leftPage)
			watch.disconnect()
			await stop()
		}
		const drag = async (id: string, to: string, dx: number, check: () => boolean, what: string) => {
			pressed = null
			lifted = []
			story = []
			await commands.pointTo(`#live [data-block="${id}"] [data-text]`, 3)
			await commands.pointTo("[data-block-handle] button", 3)
			await commands.press(true)
			await commands.pointTo(`#live [data-block="${to}"]`, 12, dx, 0)
			// the line runs down the block's edge while the pointer waits there; if it doesn't, say what the page saw
			await until(() => line().hasAttribute("data-shown") && line().getBoundingClientRect().height > 10, "the drop line runs down the edge").catch((error: unknown) => {
				const box = (el: Element | null) => (el === null ? null : (({ left, top, width, height }) => ({ left, top, width, height }))(el.getBoundingClientRect()))
				const seen = {
					drag: `${id} to ${to}`,
					pointer,
					pressed,
					lifted,
					hit: name(document.elementFromPoint(pointer.x, pointer.y)),
					carried: [...mounted.root.querySelectorAll<HTMLElement>("[data-dragging]")].map((el) => el.dataset["block"]),
					line: { shown: line().hasAttribute("data-shown"), style: line().getAttribute("style"), box: box(line()) },
					target: box(mounted.root.querySelector(`#live [data-block="${to}"]`)),
					gutter: box(document.querySelector("[id$='-gutter']")),
					scroll: [scrollX, scrollY, innerWidth, innerHeight],
					// up to just after the press: what led to it
					story: story.slice(0, story.findIndex((line) => line.includes(" press on ")) + 2 || undefined).slice(-40),
				}
				throw new Error(`${String(error)} ${JSON.stringify(seen)}`)
			})
			await commands.press(false)
			await until(check, what)
		}
		const width = left(mounted.root, `#live [data-block="t"]`).width

		// Below, onto Above's right edge: the two sit side by side
		await drag("z", "t", width / 2 - 20, () => held() === "Above@0 | Below@1 | Left one@0 | Left two@0 | Right one@1", "Below sits right of Above")
		await until(() => {
			const above = left(mounted.root, `#live [data-block="t"]`)
			const below = left(mounted.root, `#live [data-block="z"]`)
			return below.left > above.right - 1 && Math.abs(below.top - above.top) < 4
		}, "the page draws them side by side")
		// the handles wait beside Below where it came to rest, not where it slid from
		await until(() => {
			const g = document.querySelector("[id$='-gutter']")!.getBoundingClientRect()
			const z = left(mounted.root, `#live [data-block="z"]`)
			return g.right <= z.left + 1 && g.right >= z.left - 12 && Math.abs(g.top + g.height / 2 - (z.top + Math.min(z.height, 28) / 2)) < 6
		}, "the gutter is beside Below")

		// Right one, into the margin left of Left one: a new first column
		await drag("r1", "l1", -(left(mounted.root, `#live [data-block="l1"]`).width / 2) - 56, () => held() === "Above@0 | Below@1 | Right one@0 | Left one@1 | Left two@1", "Right one is the first column")

		// Below dragged out under the page: its column goes, and Above stacks again
		await commands.pointTo(`#live [data-block="z"] [data-text]`, 3)
		await commands.pointTo("[data-block-handle] button", 3)
		await commands.press(true)
		await commands.pointTo(`#live [data-block="l2"]`, 12, 0, 40)
		await commands.press(false)
		await until(() => held() === "Above | Right one@0 | Left one@1 | Left two@1 | Below", "Above's column is gone")
	})

	it("leaves the next page's handles alone after it's put away mid-slide", async () => {
		const first = mount(Host, {}, { width: 900 })
		dispose = first.dispose
		await find(first.root, `#live [data-block="r1"]`)
		await userEvent.hover(first.root.querySelector(`#live [data-block="l2"] [data-text]`)!)
		const handle = await find(document, "[data-block-handle] button")
		const from = handle.getBoundingClientRect()
		const target = left(first.root, `#live [data-block="r1"]`)
		handle.setAttribute("data-test-handle", "")
		await commands.dragBy("[data-test-handle]", target.left + 20 - (from.left + from.width / 2), target.top + 3 - (from.top + from.height / 2), 50)
		await until(() => (first.root.querySelector("output")!.textContent ?? "").includes("Left two@1"), "the block moved")
		// put away while the blocks still slide; a page with the same editor id comes up under the pointer
		await first.dispose()
		const second = mount(Host, {}, { width: 900 })
		dispose = second.dispose
		await find(second.root, `#live [data-block="z"]`)
		await commands.pointTo(`#live [data-block="z"] [data-text]`, 3)
		await commands.pointTo("[data-block-handle] button", 1)
		await new Promise((r) => setTimeout(r, 300))
		expect(document.querySelector("[id$='-gutter']")!.hasAttribute("data-visible")).toBe(true)
	})
})
