import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Block } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { BlocksView } from "../../src/EditorBlocks.ts"
import { caretAtEnd, find, mount, until } from "./harness.ts"

// A table of contents in a real browser: it lists the page's headings as links, follows a heading as
// it's typed into, moves the caret to the heading it links, and in the read-only view links by anchor.

const blocks: ReadonlyArray<Block> = [
	{ id: "t", type: "toc", content: [] },
	{ id: "h", type: "heading1", content: [{ text: "Overview" }] },
	{ id: "x", type: "paragraph", content: [{ text: "Body" }] },
	{ id: "s", type: "heading2", content: [{ text: "Details" }] },
]

const Host = Html.component({ name: "TocHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: {},
	view: (h) =>
		h.div.children(
			h.section.attrs({ id: "live" }).children(
				Editor(h, {
					key: "doc",
					props: { id: "doc", label: "Page", blocks },
					onEmit: {
						RequestedChange: () => undefined,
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
			h.section.attrs({ id: "read" }).children(BlocksView(h, { blocks, label: "Read-only page" })),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const links = (root: ParentNode, where: string) =>
	Array.from(root.querySelectorAll<HTMLAnchorElement>(`${where} nav[aria-label="Table of contents"] a`)).map((a) => a.textContent)

describe("a table of contents", () => {
	it("lists the headings, follows typing, and moves the caret to a heading", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		await find(mounted.root, `#live [data-block="t"] nav a`)
		expect(links(mounted.root, "#live")).toEqual(["Overview", "Details"])
		expect(links(mounted.root, "#read")).toEqual(["Overview", "Details"])
		// the read-only view links to an anchor on the heading
		const readLink = mounted.root.querySelector<HTMLAnchorElement>(`#read nav a`)!
		const anchor = readLink.getAttribute("href")!.slice(1)
		expect(mounted.root.querySelector(`#read [data-block="h"]`)?.id).toBe(anchor)

		// typing into a heading changes its entry
		const details = await find(mounted.root, `#live [data-block="s"] [data-text]`)
		const editor = mounted.root.querySelector<HTMLElement>("#live [contenteditable=true]")!
		editor.focus()
		caretAtEnd(details)
		await userEvent.keyboard(" and more")
		await until(() => links(mounted.root, "#live").at(-1) === "Details and more", "the entry follows the heading")

		// a link puts the caret at the start of its heading
		await userEvent.click(mounted.root.querySelector<HTMLAnchorElement>(`#live nav a`)!)
		await until(() => {
			const node = window.getSelection()?.anchorNode
			const block = (node instanceof Element ? node : node?.parentElement)?.closest("[data-block]")
			return block?.getAttribute("data-block") === "h" && window.getSelection()?.anchorOffset === 0
		}, "the caret is at the heading's start")
	})
})
