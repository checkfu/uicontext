import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { afterEach, describe, expect, it } from "vitest"
import { Block } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { BlocksView } from "../../src/EditorBlocks.ts"
import { find, mount } from "./harness.ts"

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
