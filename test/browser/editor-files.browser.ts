import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Block, storedFile } from "../../src/Blocks.ts"
import { Editor, type EditorUpload } from "../../src/Editor.ts"
import { caretAtEnd, find, mount, until } from "./harness.ts"
import { only } from "../../src/Emit.ts"

// A file that isn't a picture, dropped or pasted on a page, becomes a file's card: it shows how far
// its upload got, why it stopped with Retry, and Cancel; once stored it links to its address and a
// PDF opens in the page.

const STORED = "/files/q3-report.pdf"
const Message = UiSchema.TaggedEnum({
	Edited: { blocks: Schema.Array(Block) },
	Requested: { block: Schema.String, size: Schema.Number },
	Canceled: { block: Schema.String },
	Retried: { block: Schema.String },
	Failed: {},
	Stored: {},
})
const Model = Schema.Struct({ blocks: Schema.Array(Block), uploads: Schema.Array(Schema.Struct({ block: Schema.String, loaded: Schema.Number, size: Schema.Number, failed: Schema.optional(Schema.String) })), log: Schema.Array(Schema.String) })

const Host = Html.component({ name: "FilesHost", model: Model, message: Message }).make({
	init: () => ({ blocks: [{ id: "a", type: "paragraph", content: [{ text: "Notes" }] }], uploads: [], log: [] }),
	update: {
		Edited: ($, { blocks }) => $.evolve({ blocks }),
		// a quarter is on its way at once
		Requested: ($, { block, size }) => $.evolve({ uploads: (u) => [...u, { block, loaded: size / 4, size }], log: (l) => [...l, `upload ${block}`] }),
		Canceled: ($, { block }) => $.evolve({ uploads: (u) => u.filter((x) => x.block !== block), log: (l) => [...l, `cancel ${block}`] }),
		Retried: ($, { block }) => $.evolve({ uploads: (u) => u.map((x) => (x.block === block ? { block, loaded: 0, size: x.size } : x)), log: (l) => [...l, `retry ${block}`] }),
		Failed: ($) => $.evolve({ uploads: (u) => u.map((x) => ({ ...x, failed: "You're offline" })) }),
		Stored: ($) => {
			const block = $.model.uploads[0]?.block
			return block === undefined ? $.model : $.evolve({ blocks: (b) => storedFile(b, block, STORED, "application/pdf"), uploads: [] })
		},
	},
	view: (h, model) =>
		h.div.attrs({ style: "padding: 32px 96px; max-width: 760px" }).children(
			h.button.attrs({ id: "fail", type: "button" }).on("click", Message.Failed()).children("fail"),
			h.button.attrs({ id: "store", type: "button" }).on("click", Message.Stored()).children("store"),
			h.output.attrs({ id: "log" }).children(model.log.join("|")),
			Editor(h, {
				key: "doc",
				props: { id: "doc", label: "Page", blocks: model.blocks, uploads: model.uploads as ReadonlyArray<EditorUpload> },
				onEmit: only({
					RequestedChange: ({ blocks }) => Message.Edited({ blocks }),
					RequestedUpload: ({ block, size }) => Message.Requested({ block, size }),
					RequestedCancelUpload: ({ block }) => Message.Canceled({ block }),
					RequestedRetryUpload: ({ block }) => Message.Retried({ block }),
				}),
			}),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const pdf = () => new File([new Uint8Array(4 * 1024 * 1024)], "Q3 report.pdf", { type: "application/pdf" })

const drop = (target: Element, file: File) => {
	const data = new DataTransfer()
	data.items.add(file)
	target.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }))
}

describe("a file on a page", () => {
	it("dropped, shows its card with progress, fails with Retry, and once stored links there and opens in the page", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		// the live editor, not the page's first copy
		const notes = await find(mounted.root, '[contenteditable="true"] [data-block="a"]')
		drop(notes, pdf())
		const card = await find(mounted.root, '[data-block] [data-upload]')
		const block = card.closest<HTMLElement>("[data-block]")!
		expect(block.textContent).toContain("Q3 report.pdf")
		expect(block.textContent).toContain("4 MB")
		// a quarter sent: the bar and the words say so; nothing opens yet
		await until(() => block.querySelector("[data-status]")?.textContent === "1 MB of 4 MB", "progress in words")
		expect(block.querySelector<HTMLElement>("[data-fill]")?.style.transform).toBe("scaleX(0.25)")
		expect(block.querySelector("a[href], iframe")).toBeNull()
		expect(mounted.root.querySelector("#log")?.textContent).toBe(`upload ${block.dataset.block}`)
		// it stops: why, with Retry and Remove
		await userEvent.click(mounted.root.querySelector("#fail")!)
		await until(() => block.querySelector("[data-upload]")?.hasAttribute("data-failed") === true, "the card says it stopped")
		expect(block.querySelector("[data-status]")?.textContent).toBe("You're offline")
		const retry = block.querySelector<HTMLButtonElement>('[data-action="retry-upload"]')!
		expect(retry.hidden).toBe(false)
		expect(block.querySelector('[data-action="cancel-upload"]')?.textContent).toBe("Remove")
		await userEvent.click(retry)
		await until(() => mounted.root.querySelector("#log")?.textContent?.endsWith(`retry ${block.dataset.block}`) === true, "Retry asks the app")
		await until(() => block.querySelector("[data-upload]")?.hasAttribute("data-failed") === false, "on its way again")
		// stored: the card links to the file and the PDF opens in the page
		await userEvent.click(mounted.root.querySelector("#store")!)
		const frame = await find<HTMLIFrameElement>(mounted.root, "iframe")
		expect(frame.getAttribute("src")).toBe(STORED)
		expect(mounted.root.querySelector(`[data-block="${block.dataset.block}"] a[href]`)?.getAttribute("href")).toBe(STORED)
		expect(mounted.root.querySelector("[data-upload]")).toBeNull()
	})

	it("pasted, Cancel takes it off the page and stops it", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const editor = await find(mounted.root, '[contenteditable="true"]')
		editor.focus()
		caretAtEnd((await find(mounted.root, '[data-block="a"] [data-text]')) as Node)
		const data = new DataTransfer()
		data.items.add(new File(["a,b\n1,2\n"], "data.csv", { type: "text/csv" }))
		editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }))
		const card = await find(mounted.root, "[data-upload]")
		const id = card.closest<HTMLElement>("[data-block]")!.dataset.block
		await userEvent.click(card.querySelector('[data-action="cancel-upload"]')!)
		await until(() => mounted.root.querySelector(`[data-block="${id}"]`) === null, "the card goes")
		expect(mounted.root.querySelector("#log")?.textContent).toBe(`upload ${id}|cancel ${id}`)
	})
})
