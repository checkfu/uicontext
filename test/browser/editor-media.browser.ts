import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Block, storedImage } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { BlocksView } from "../../src/EditorBlocks.ts"
import { caretAtEnd, find, mount, until } from "./harness.ts"
import { only } from "../../src/Emit.ts"

// Media embeds in a real browser: a video, a recording and a PDF show in the page above their card,
// in the editor and in the read-only view, and an address that could run never loads.

const blocks: ReadonlyArray<Block> = [
	{ id: "v", type: "embed", content: [], embed: { kind: "file", id: "f-v", title: "Demo.mp4", href: "/files/demo.mp4", media: "video" } },
	{ id: "a", type: "embed", content: [], embed: { kind: "file", id: "f-a", title: "Call.mp3", href: "/files/call.mp3", media: "audio" } },
	{ id: "p", type: "embed", content: [], embed: { kind: "file", id: "f-p", title: "Spec.pdf", href: "/files/spec.pdf", media: "pdf" } },
	{ id: "x", type: "embed", content: [], embed: { kind: "file", id: "f-x", title: "Bad", href: "javascript:alert(1)", media: "video" } },
	{ id: "b", type: "embed", content: [], embed: { kind: "bookmark", id: "u", title: "Example", detail: "example.com", href: "https://example.com" } },
	{ id: "t", type: "paragraph", content: [{ text: "After" }] },
]

const Host = Html.component({ name: "MediaHost", model: Schema.Struct({}), message: Schema.Never }).make({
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

describe("media embeds", () => {
	it("play a video and a recording and show a PDF, in the editor and read-only, and nothing that runs", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		for (const where of ["#live", "#read"]) {
			const video = await find<HTMLVideoElement>(mounted.root, `${where} video`)
			expect(video.getAttribute("src")).toBe("/files/demo.mp4")
			expect(video.controls).toBe(true)
			expect(video.getAttribute("aria-label")).toBe("Demo.mp4")
			const audio = mounted.root.querySelector<HTMLAudioElement>(`${where} audio`)
			expect(audio?.getAttribute("src")).toBe("/files/call.mp3")
			const pdf = mounted.root.querySelector<HTMLIFrameElement>(`${where} iframe`)
			expect(pdf?.getAttribute("src")).toBe("/files/spec.pdf")
			expect(pdf?.title).toBe("Spec.pdf")
			// one of each: the javascript: address shows only its card, with no player and no link
			expect(mounted.root.querySelectorAll(`${where} video`).length).toBe(1)
			const bad = mounted.root.querySelector(`${where} [data-block="x"]`)
			expect(bad?.querySelector("video, a")).toBeNull()
			expect(bad?.textContent).toContain("Bad")
			// a bookmark is a card that links to its page
			expect(mounted.root.querySelector(`${where} [data-block="b"] a`)?.getAttribute("href")).toBe("https://example.com")
		}
	})
})

// A pasted picture shows from a local preview until the app stores it; undo and redo after that
// never bring the preview back.
const STORED = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
const PictureMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) }, Stored: { block: Schema.String } })
const PictureHost = Html.component({ name: "PictureHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: PictureMessage }).make({
	init: () => ({ blocks: [{ id: "a", type: "paragraph", content: [{ text: "Chart" }] }] }),
	update: {
		Edited: ($, { blocks }) => $.evolve({ blocks }),
		Stored: ($, { block }) => $.evolve({ blocks: (blocks) => storedImage(blocks, block, STORED) }),
	},
	view: (h, model) =>
		h.div.attrs({ style: "padding: 32px 96px; max-width: 760px" }).children(
			Editor(h, {
				key: "doc",
				props: { id: "doc", label: "Page", blocks: model.blocks },
				onEmit: only({
					RequestedChange: ({ blocks }) => PictureMessage.Edited({ blocks }),
					RequestedUpload: ({ block }) => PictureMessage.Stored({ block }),
				}),
			}),
		),
})

describe("a stored picture", () => {
	it("never brings its preview back on undo or redo", async () => {
		const mounted = mount(PictureHost, {})
		dispose = mounted.dispose
		const editor = await find(mounted.root, '[contenteditable="true"]')
		editor.focus()
		caretAtEnd((await find(mounted.root, '[data-block="a"] [data-text]')) as Node)
		const png = await (await fetch(STORED)).blob()
		const data = new DataTransfer()
		data.items.add(new File([png], "chart.gif", { type: "image/gif" }))
		editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }))
		const srcs = () => [...mounted.root.querySelectorAll("img")].map((img) => img.getAttribute("src") ?? "")
		await until(() => srcs().length === 1 && srcs()[0] === STORED, "the stored picture replaces the preview")
		const mod = /Mac|iPhone|iPad/u.test(navigator.platform) ? "Meta" : "Control"
		const seen: Array<string> = []
		const watch = new MutationObserver(() => seen.push(...srcs(), mounted.root.textContent?.includes("Uploading") === true ? "Uploading" : ""))
		watch.observe(mounted.root, { subtree: true, childList: true, attributes: true })
		await userEvent.keyboard(`{${mod}>}z{/${mod}}`)
		await until(() => srcs().length === 0, "undo takes the picture away")
		await userEvent.keyboard(`{${mod}>}{Shift>}z{/Shift}{/${mod}}`)
		await until(() => srcs().length === 1, "redo puts it back")
		watch.disconnect()
		expect(srcs()).toEqual([STORED])
		expect(seen.filter((s) => s.startsWith("blob:") || s === "Uploading")).toEqual([])
	})
})
