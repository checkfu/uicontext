import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { Block, paragraph, plainText } from "../../src/Blocks.ts"
import { Editor, EditorChangeToken } from "../../src/Editor.ts"
import { caretAtEnd, find, mount, until } from "./harness.ts"

// K-EDITOR in a real browser: pasted HTML comes in as blocks with nothing of its markup, and undo and
// redo walk back through what was typed.

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) }, RestoredEarlier: {}, Uploaded: {} })

const Host = Html.component({
	name: "Host",
	model: Schema.Struct({ blocks: Schema.Array(Block) }),
	message: HostMessage,
}).make({
	init: () => ({ blocks: [paragraph("b1", "Start")] }),
	update: {
		Edited: ($, { blocks }) => $.evolve({ blocks }),
		RestoredEarlier: ($) => $.evolve({ blocks: [paragraph("b1", "StartA")] }),
		// an upload finished: the line it was asked from became the file's card, with a line after it
		Uploaded: ($) =>
			$.evolve({
				blocks: [
					{ id: "b1", type: "embed", content: [], embed: { kind: "file", id: "f", title: "tone.wav", href: "/f" } },
					paragraph("b2", ""),
				],
			}),
	},
	view: (h, model) =>
		h.div.children(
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
			// what the app holds: each block's type and text
			h.output.children(model.blocks.map((b) => `${b.type}:${plainText(b.content)}`).join(" | ")),
			h.button.attrs({ type: "button", id: "uploaded" }).on("click", HostMessage.Uploaded()).children("Finish upload"),
			h.button.attrs({ type: "button", id: "restore-earlier" }).on("click", HostMessage.RestoredEarlier()).children("Restore earlier text"),
		),
})

// the same host, with people to mention
const MentionHost = Html.component({
	name: "MentionHost",
	model: Schema.Struct({ blocks: Schema.Array(Block) }),
	message: HostMessage,
}).make({
	init: () => ({ blocks: [paragraph("b1", "Ask")] }),
	update: {
		Edited: ($, { blocks }) => $.evolve({ blocks }),
		RestoredEarlier: ($) => $,
		Uploaded: ($) => $,
	},
	view: (h, model) =>
		h.div.children(
			Editor(h, {
				key: "doc",
				props: { id: "doc", label: "Page", blocks: model.blocks, mentions: true, mentionOptions: [{ kind: "person", id: "p1", label: "Freya" }] },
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
			h.output.children(model.blocks.map((b) => JSON.stringify(b.content.map((i) => i.text))).join(" | ")),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const setup = async () => {
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	const editor = await find(mounted.root, '[role="textbox"][contenteditable="true"]')
	const held = () => mounted.root.querySelector("output")!.textContent ?? ""
	return { root: mounted.root, editor, held }
}

const RevisionsMessage = UiSchema.TaggedEnum({
	Edited: { blocks: Schema.Array(Block), change: Schema.optional(EditorChangeToken) },
	DeliveredEarlierSave: {},
	Normalized: {},
	ReplacedSameContent: {},
	Remounted: {},
})

const RevisionsHost = Html.component({
	name: "RevisionedEditorHost",
	model: Schema.Struct({
		blocks: Schema.Array(Block),
		revision: Schema.Int,
		mount: Schema.Int,
		latest: Schema.NullOr(EditorChangeToken),
		earlier: Schema.NullOr(EditorChangeToken),
		injectEarlier: Schema.Boolean,
	}),
	message: RevisionsMessage,
}).make({
	init: () => ({
		blocks: [paragraph("b1", "Start")],
		revision: 0,
		mount: 0,
		latest: null,
		earlier: null,
		injectEarlier: false,
	}),
	update: {
		Edited: ($, { blocks, change }) =>
			$.evolve({
				blocks,
				latest: change ?? null,
				revision: change === undefined ? $.model.revision + 1 : $.model.revision,
				earlier: $.model.latest ?? $.model.earlier,
				injectEarlier: false,
			}),
		DeliveredEarlierSave: ($) => $.evolve({ injectEarlier: true }),
		Normalized: ($) => $.evolve({ blocks: [paragraph("b1", "Normalized")], injectEarlier: false }),
		ReplacedSameContent: ($) => $.evolve({ revision: (n) => n + 1, latest: null, injectEarlier: false }),
		Remounted: ($) =>
			$.evolve({
				mount: (n) => n + 1,
				revision: (n) => n + 1,
				latest: null,
				injectEarlier: false,
				blocks: [paragraph("b1", "Fresh mount")],
			}),
	},
	view: (h, model) => {
		const earlier = model.injectEarlier ? model.earlier : null
		return h.div.children(
			Editor(h, {
				key: String(model.mount),
				props: {
					id: `revisioned-${model.mount}`,
					label: "Revisioned page",
					blocks: earlier === null ? model.blocks : [paragraph("b1", "Obsolete response")],
					sync: {
						revision: earlier?.revision ?? model.revision,
						acknowledged: earlier ?? model.latest ?? undefined,
					},
				},
				onEmit: {
					RequestedChange: ({ blocks, change }) => RevisionsMessage.Edited({ blocks, change }),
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
			h.output.attrs({
				"data-revision": String(model.revision),
				"data-sequence": String(model.latest?.sequence ?? 0),
				"data-injected": String(model.injectEarlier),
				"data-session": model.latest?.session ?? "",
			}).children(model.blocks.map((block) => plainText(block.content)).join("\n")),
			h.button.attr("id", "older-save").on("click", RevisionsMessage.DeliveredEarlierSave()).children("Deliver earlier save"),
			h.button.attr("id", "normalize").on("click", RevisionsMessage.Normalized()).children("Normalize latest save"),
			h.button.attr("id", "new-revision").on("click", RevisionsMessage.ReplacedSameContent()).children("Replace with same text"),
			h.button.attr("id", "remount").on("click", RevisionsMessage.Remounted()).children("Remount editor"),
		)
	},
})

const waitForMount = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

const compose = (editor: HTMLElement, text: string) => {
	editor.focus()
	caretAtEnd(editor)
	editor.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }))
	editor.querySelector("[data-text]")!.textContent = text
	caretAtEnd(editor)
	return () => editor.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: text }))
}

/** Pastes as the clipboard would: the same ClipboardEvent the browser fires, with its DataTransfer. */
const paste = (target: HTMLElement, data: Readonly<Record<string, string>>) => {
	const transfer = new DataTransfer()
	for (const [type, value] of Object.entries(data)) transfer.setData(type, value)
	target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }))
}

describe("K-EDITOR in the browser", () => {
	it("renders an intentional restore of previously edited content", async () => {
		const { editor, held, root } = await setup()
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard("A")
		await until(() => held() === "paragraph:StartA", "the first edit reaches the app")
		await userEvent.keyboard("B")
		await until(() => held() === "paragraph:StartAB", "the second edit reaches the app")
		const restore = await find(root, "#restore-earlier")
		await userEvent.click(restore)
		await until(() => held() === "paragraph:StartA", "the app restores the earlier value")
		await until(() => editor.textContent === "StartA", "the editor renders the restored value")
		expect(document.activeElement).toBe(restore)
	})

	it("keeps typing on the line after a file card that replaced the caret's line", async () => {
		const { editor, held, root } = await setup()
		editor.focus()
		caretAtEnd(editor)
		const uploaded = await find<HTMLButtonElement>(root, "#uploaded")
		uploaded.click()
		await until(() => editor.querySelector("[data-embed]") !== null, "the file card is drawn")
		await userEvent.keyboard("Next")
		await until(() => held() === "embed: | paragraph:Next", "typing lands on the line after the card")
	})

	it("chooses a card with Backspace from the line after it, and takes it away with the next", async () => {
		const { editor, held, root } = await setup()
		editor.focus()
		caretAtEnd(editor)
		;(await find<HTMLButtonElement>(root, "#uploaded")).click()
		await until(() => editor.querySelector("[data-embed]") !== null, "the file card is drawn")
		await userEvent.keyboard("Next")
		// the line holds its text before the caret goes back to its start
		await until(() => held() === "embed: | paragraph:Next", "typing lands on the line after the card")
		await userEvent.keyboard("{Home}{Backspace}")
		await until(() => editor.querySelector("[data-selected]") !== null, "the card is chosen")
		expect(held()).toBe("embed: | paragraph:Next")
		expect((editor.querySelector("[data-selected]") as HTMLElement).dataset.type).toBe("embed")
		await userEvent.keyboard("{Backspace}")
		await until(() => held() === "paragraph:Next", "the second Backspace takes the card away")
	})

	it("renders an external replacement that arrives during composition without emitting the unfinished text", async () => {
		const { editor, held, root } = await setup()
		const endComposition = compose(editor, "Unfinished text")
		const restore = await find<HTMLButtonElement>(root, "#restore-earlier")
		restore.click()
		await until(() => held() === "paragraph:StartA", "the app installs the new text")
		await waitForMount()
		expect(editor.textContent).toBe("Unfinished text")
		endComposition()
		await until(() => editor.textContent === "StartA", "the deferred replacement reaches the editor")
		expect(held()).toBe("paragraph:StartA")
	})

	it("rejects earlier save responses and acknowledges only the current native edit across remounts", async () => {
		const { root, dispose: unmount } = mount(RevisionsHost, {})
		dispose = unmount
		const editor = await find(root, '[data-editor="revisioned-0"]')
		const output = await find(root, "output")
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard("ABCDEFGHIJK")
		await until(() => output.textContent === "StartABCDEFGHIJK", "the app owns every native edit")
		const session = output.dataset.session
		expect(Number(output.dataset.sequence)).toBeGreaterThan(8)
		const older = await find(root, "#older-save")
		await userEvent.click(older)
		await until(() => output.dataset.injected === "true", "the older response reaches the controlled props")
		await waitForMount()
		expect(editor.textContent).toBe("StartABCDEFGHIJK")
		await userEvent.click(await find(root, "#normalize"))
		await until(() => editor.textContent === "Normalized", "the current acknowledgement can normalize the text")
		await userEvent.click(await find(root, "#remount"))
		const next = await find(root, '[data-editor="revisioned-1"]')
		await until(() => next.textContent === "Fresh mount", "the new mount renders its initial content")
		await userEvent.click(older)
		await waitForMount()
		expect(next.textContent).toBe("Fresh mount")
		next.focus()
		caretAtEnd(next)
		await userEvent.keyboard("!")
		await until(() => output.textContent === "Fresh mount!", "the new session can edit")
		expect(output.dataset.session).not.toBe(session)
		expect(output.dataset.revision).toBe("1")
	})

	it("treats a higher revision with the same text as a replacement during composition", async () => {
		const { root, dispose: unmount } = mount(RevisionsHost, {})
		dispose = unmount
		const editor = await find(root, '[data-editor="revisioned-0"]')
		const output = await find(root, "output")
		const endComposition = compose(editor, "Keep this out of the saved document")
		const replace = await find<HTMLButtonElement>(root, "#new-revision")
		replace.click()
		await until(() => output.dataset.revision === "1", "the replacement revision reaches the parent")
		await waitForMount()
		endComposition()
		await until(() => editor.textContent === "Start", "the new revision redraws the unchanged text")
		expect(output.textContent).toBe("Start")
		expect(output.dataset.sequence).toBe("0")
	})

	it("keeps composed text when an earlier save response arrives during composition", async () => {
		const { root, dispose: unmount } = mount(RevisionsHost, {})
		dispose = unmount
		const editor = await find(root, '[data-editor="revisioned-0"]')
		const output = await find(root, "output")
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard("AB")
		await until(() => output.textContent === "StartAB", "the parent receives both native edits")
		const endComposition = compose(editor, "StartAB続")
		const earlier = await find<HTMLButtonElement>(root, "#older-save")
		earlier.click()
		await until(() => output.dataset.injected === "true", "the stale response is published during composition")
		await waitForMount()
		endComposition()
		await until(() => output.textContent === "StartAB続", "the parent keeps the completed composition")
		expect(editor.textContent).toBe("StartAB続")
	})

	it("pastes HTML as blocks, keeping text, marks and safe links, and none of its markup", async () => {
		const { editor, held, root } = await setup()
		editor.focus()
		caretAtEnd(editor)
		paste(editor, {
			"text/plain": "ignored when there is HTML",
			"text/html": [
				"<style>p{color:red}</style>",
				"<p>Hello <b>bold</b> <a href='javascript:alert(1)'>bad link</a> <a href='https://example.com/'>good link</a></p>",
				"<script>window.__pasted = true</script>",
				"<img src=x onerror='window.__pasted = true'>",
				"<h2 onclick='window.__pasted = true'>A heading</h2>",
				"<iframe src='https://example.com/'></iframe>",
			].join(""),
		})
		await until(() => held().includes("A heading"), "the pasted heading reaches the app")
		expect(held()).toContain("Hello bold bad link good link")
		expect(held()).toContain("heading2:A heading")
		expect(held()).not.toContain("color:red")
		// nothing ran, and nothing of the markup is in the page
		expect((window as { __pasted?: boolean }).__pasted).toBeUndefined()
		for (const tag of ["script", "img", "iframe", "style"]) expect(editor.querySelector(tag)).toBeNull()
		expect(root.querySelector('[onclick], [onerror], a[href^="javascript:"]')).toBeNull()
		expect(editor.querySelector('a[href="https://example.com/"]')?.textContent).toBe("good link")
		expect(editor.querySelector("strong, b")?.textContent).toBe("bold")
	})

	it("pastes plain text as paragraphs, one per line", async () => {
		const { editor, held } = await setup()
		editor.focus()
		caretAtEnd(editor)
		paste(editor, { "text/plain": " one\ntwo\nthree" })
		await until(() => held().includes("three"), "the pasted lines reach the app")
		expect(held()).toBe("paragraph:Start one | paragraph:two | paragraph:three")
	})

	it("pastes a web address as a link, and what's typed after it isn't linked", async () => {
		const { editor, held } = await setup()
		editor.focus()
		caretAtEnd(editor)
		paste(editor, { "text/plain": " https://example.com/plan" })
		await until(() => held() === "paragraph:Start https://example.com/plan", "the address reaches the app")
		await until(() => editor.querySelector("a[href]") !== null, "the address is a link")
		expect(editor.querySelector("a[href]")!.getAttribute("href")).toBe("https://example.com/plan")
		await userEvent.keyboard(" next")
		await until(() => held() === "paragraph:Start https://example.com/plan next", "typing goes on")
		expect(editor.querySelector("a[href]")!.textContent).toBe("https://example.com/plan")
	})

	it("copies blocks out as HTML another app can read, and that HTML pastes back as the same blocks", async () => {
		const { editor, held } = await setup()
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard("{Enter}## Head{Enter}- **bold** item")
		await until(() => held() === "paragraph:Start | heading2:Head | bulleted:bold item", "the blocks are typed")
		const range = document.createRange()
		range.selectNodeContents(editor)
		document.getSelection()!.removeAllRanges()
		document.getSelection()!.addRange(range)
		await new Promise((done) => requestAnimationFrame(done))
		const transfer = new DataTransfer()
		editor.dispatchEvent(new ClipboardEvent("copy", { clipboardData: transfer, bubbles: true, cancelable: true }))
		const html = transfer.getData("text/html")
		expect(html).toBe("<p>Start</p><h2>Head</h2><ul><li><strong>bold</strong> item</li></ul>")
		// paste it at the end as another app would hand it over: HTML and text, none of the editor's own
		caretAtEnd(editor)
		await new Promise((done) => requestAnimationFrame(done))
		paste(editor, { "text/html": html, "text/plain": transfer.getData("text/plain") })
		await until(() => held().includes("itemStart"), "the copy pastes back")
		expect(held()).toBe("paragraph:Start | heading2:Head | bulleted:bold itemStart | heading2:Head | bulleted:bold item")
	})

	it("puts one space after a picked mention, however the person types on", async () => {
		const mounted = mount(MentionHost, {})
		dispose = mounted.dispose
		const editor = await find(mounted.root, '[role="textbox"][contenteditable="true"]')
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard(" @Fre")
		await until(() => document.querySelector('[role="option"]') !== null, "the mention menu opens")
		await userEvent.keyboard("{Enter} and")
		await until(() => held().includes('and'), "typing goes on after the mention: " + held())
		expect(held()).toBe('["Ask ","Freya"," and"]')
		// and when the space comes after the mention has landed
		await userEvent.keyboard(" @Fre")
		await until(() => document.querySelector('[role="option"]') !== null, "the mention menu opens again")
		await userEvent.keyboard("{Enter}")
		await until(() => held() === '["Ask ","Freya"," and ","Freya"," "]', "the second mention lands")
		await userEvent.keyboard(" too")
		await until(() => held().endsWith('too"]'), "typing goes on")
		expect(held()).toBe('["Ask ","Freya"," and ","Freya"," too"]')
	})

	it("keeps the caret in view when Enter carries it past the bottom of the window", async () => {
		const { editor } = await setup()
		editor.focus()
		caretAtEnd(editor)
		const lines = Math.ceil(innerHeight / 20)
		for (let i = 0; i < lines; i++) await userEvent.keyboard("{Enter}")
		await until(() => editor.querySelectorAll("[data-text]").length > lines, "every line is drawn")
		const caret = editor.querySelectorAll("[data-text]")[lines]!.getBoundingClientRect()
		expect(caret.bottom).toBeLessThanOrEqual(innerHeight)
		expect(caret.top).toBeGreaterThanOrEqual(0)
	})

	it("leaves a page that ends in code by ArrowDown, or by a press below it", async () => {
		const { editor, held } = await setup()
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard("{Enter}```npm i")
		await until(() => held() === "paragraph:Start | code:npm i", "the last block is code")
		await userEvent.keyboard("{ArrowDown}after")
		await until(() => held() === "paragraph:Start | code:npm i | paragraph:after", "ArrowDown leaves the code for a new line")
		// the new line goes again, and a press on the page below the code writes after it
		await userEvent.keyboard("{Backspace}".repeat(6))
		await until(() => held() === "paragraph:Start | code:npm i", "the page ends in code again")
		// just under the text, on the host's own box (the app's output beside it is inline)
		await commands.pointTo('[role="textbox"][contenteditable="true"]', 1, 0, editor.getBoundingClientRect().height / 2 + 8, true)
		await userEvent.keyboard("end")
		await until(() => held() === "paragraph:Start | code:npm i | paragraph:end", "a press below the code writes on a new line after it")
	})

	it("turns `> ` into a toggle and `\" ` into a quote as it's typed, and Enter on an empty line in the toggle leaves it", async () => {
		const { editor, held } = await setup()
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard('{Enter}> Folded{Enter}{Enter}" Said')
		await until(() => held().endsWith("| quote:Said"), "both lines are typed")
		// Enter on the toggle's empty first line stepped out of it, so the quote took that line
		expect(held()).toBe("paragraph:Start | toggle:Folded | quote:Said")
	})

	it("undoes and redoes what was typed, as the app sees it", async () => {
		const { editor, held } = await setup()
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard(" more")
		await until(() => held() === "paragraph:Start more", "the typing reaches the app")
		const mod = /Mac|iPhone|iPad/u.test(navigator.platform) ? "Meta" : "Control"
		// a pause in the typing starts a new undo step, and keys reach a busy page with pauses in them,
		// so undo and redo step by step until each lands; each step must reach the app
		const step = async (keys: string, goal: string, what: string) => {
			for (let i = 0; i < " more".length && held() !== goal; i++) {
				const before = held()
				await userEvent.keyboard(keys)
				await until(() => held() !== before, what)
			}
			await until(() => held() === goal, what)
		}
		await step(`{${mod}>}z{/${mod}}`, "paragraph:Start", "undo reaches the app")
		await until(() => editor.textContent === "Start", "the editor shows the undone text")
		await step(`{${mod}>}{Shift>}z{/Shift}{/${mod}}`, "paragraph:Start more", "redo reaches the app")
		await until(() => editor.textContent === "Start more", "the editor shows the redone text")
	})

	it("links a bare domain from Mod+K, says when an address can't be linked, and edits the link the caret is in", async () => {
		const { editor, held, root } = await setup()
		editor.focus()
		caretAtEnd(editor)
		const mod = /Mac|iPhone|iPad/u.test(navigator.platform) ? "Meta" : "Control"
		await userEvent.keyboard("{Shift>}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{/Shift}")
		await userEvent.keyboard(`{${mod}>}k{/${mod}}`)
		const input = await find<HTMLInputElement>(root, 'input[name="href"]')
		await until(() => document.activeElement === input, "focus moves to the link form")
		await userEvent.keyboard("javascript:alert(1){Enter}")
		await find(root, '[role="alert"]')
		expect(input.getAttribute("aria-invalid")).toBe("true")
		await userEvent.clear(input)
		await userEvent.keyboard("example.com/spec{Enter}")
		await until(() => editor.querySelector("a")?.getAttribute("href") === "https://example.com/spec", "the bare domain is linked over https")
		expect(held()).toBe("paragraph:Start")
		// a caret inside the link shows its card: open, edit and remove
		await userEvent.keyboard("{ArrowLeft}{ArrowRight}")
		await until(
			() => [...root.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')].some((b) => b.textContent === "Remove" && b.checkVisibility()),
			"the link card shows",
		)
		const remove = [...root.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')].find((b) => b.textContent === "Remove")!
		await userEvent.click(remove)
		await until(() => editor.querySelector("a") === null, "the link is removed")
	})

	it("takes a pasted picture as an image block with a local preview, and asks the app to upload it", async () => {
		const { editor, held } = await setup()
		editor.focus()
		caretAtEnd(editor)
		const transfer = new DataTransfer()
		transfer.items.add(new File([new Uint8Array([137, 80, 78, 71])], "chart.png", { type: "image/png" }))
		editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }))
		await until(() => held() === "paragraph:Start | image: | paragraph:", "the image block reaches the app")
		const img = editor.querySelector<HTMLImageElement>("[data-type=image] img")
		expect(img?.src.startsWith("blob:")).toBe(true)
		expect(editor.textContent).toContain("Uploading")
		// the caret went on below the picture: what's typed next is a new line, not its caption
		await userEvent.keyboard("Next")
		await until(() => held() === "paragraph:Start | image: | paragraph:Next", "typing lands below the picture")
	})
})
