import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Block, paragraph } from "../../src/Blocks.ts"
import { CommandMenu } from "../../src/CommandMenu.ts"
import { Editor } from "../../src/Editor.ts"
import { PageTitle } from "../../src/PageTitle.ts"
import { caretAtEnd, find, mount, until } from "./harness.ts"

// An editor on a page that also has a global Mod+K command menu, written in by real typing: the
// editor's Mod+K links the selection and the palette stays shut; the rest is a page being written.

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })

const Host = Html.component({
	name: "JourneyHost",
	model: Schema.Struct({ blocks: Schema.Array(Block) }),
	message: HostMessage,
}).make({
	init: () => ({ blocks: [paragraph("b1", "Start")] }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		h.div.children(
			CommandMenu(h, {
				props: { label: "Commands", commands: [{ id: "new", label: "New page" }] },
				onEmit: { RequestedCommand: () => undefined, RequestedSearch: () => undefined, RequestedOpen: () => undefined, RequestedClose: () => undefined },
			}),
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
			// what the app holds: each block's type, text, and its marks and links
			h.output.children(
				model.blocks
					.map((b) => `${b.type}:${b.content.map((i) => `${i.text}${i.marks === undefined ? "" : `{${i.marks.join(",")}}`}${i.href === undefined ? "" : `<${i.href}>`}`).join("")}`)
					.join(" | "),
			),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const mod = () => (/Mac|iPhone|iPad/u.test(navigator.platform) ? "Meta" : "Control")
const paletteOpen = () => document.querySelector('[role="dialog"]:popover-open, dialog[open], [role="combobox"][aria-expanded="true"]') !== null

describe("writing a page on a page with a command menu", () => {
	it("Mod+K in the editor links the selection and leaves the command menu shut", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const editor = await find(mounted.root, '[role="textbox"][contenteditable="true"]')
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard(" the spec")
		await until(() => held() === "paragraph:Start the spec", "the typing reaches the app")
		await userEvent.keyboard("{Shift>}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{/Shift}")
		await until(() => window.getSelection()?.toString() === "spec", "the selection covers the word")
		// selectionchange is delivered after the key; let it reach the editor before Mod+K
		await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
		await userEvent.keyboard(`{${mod()}>}k{/${mod()}}`)
		const input = await find<HTMLInputElement>(mounted.root, 'input[name="href"]')
		await until(() => document.activeElement === input, "focus is in the link form")
		expect(paletteOpen()).toBe(false)
		await userEvent.keyboard("example.com/spec{Enter}")
		await until(() => held() === "paragraph:Start the spec<https://example.com/spec>", "the link reaches the app")
		expect(paletteOpen()).toBe(false)

		// away from a selection or a link, Mod+K is the page's: the command menu opens
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard("{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}")
		await userEvent.keyboard(`{${mod()}>}k{/${mod()}}`)
		await until(() => paletteOpen(), "the command menu opens outside a selection")
		await userEvent.keyboard("{Escape}")
		await until(() => !paletteOpen(), "the command menu closes")

		// a code block from a backtick fence, and out of it again
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard("{Enter}```let total = 0{Enter}{Enter}{Enter}after code")
		await until(() => held().endsWith("code:let total = 0 | paragraph:after code"), "the code block and the line after it")

		// `/head` turns a new line into a heading
		await userEvent.keyboard("{Enter}/head")
		await until(() => document.querySelector('[role="listbox"][aria-label="Blocks"] [role="option"][aria-selected="true"]')?.textContent?.includes("Heading") === true, "the block menu offers headings")
		await userEvent.keyboard("{Enter}Plan")
		await until(() => held().endsWith("heading1:Plan"), `the heading: ${held()}`)

		// rich HTML from a doc app, wrapped in a bold tag that isn't bold
		const transfer = new DataTransfer()
		transfer.setData("text/html", '<b style="font-weight:normal"><p>Owner: <span style="font-weight:700">Maya</span></p></b>')
		transfer.setData("text/plain", "Owner: Maya")
		await userEvent.keyboard("{Enter}")
		document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }))
		await until(() => held().endsWith("paragraph:Owner: Maya{bold}"), "the paste keeps only real bold")

		// undo walks back through the paste
		await userEvent.keyboard(`{${mod()}>}z{/${mod()}}`)
		await until(() => !held().includes("Owner"), "undo takes the paste out")
		expect(held()).toContain("paragraph:Start the spec<https://example.com/spec>")
		expect(held()).toContain("heading1:Plan")
	})
})

const TitledHost = Html.component({
	name: "TitledHost",
	model: Schema.Struct({ blocks: Schema.Array(Block) }),
	message: HostMessage,
}).make({
	init: () => ({ blocks: [paragraph("b1", "First line of the body"), paragraph("b2", "Second")] }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		h.div.children(
			PageTitle(h, {
				props: { id: "plan", title: "Launch plan", icon: null, cover: null, body: "plan-body" },
				onEmit: { RequestedTitle: () => undefined, RequestedIcon: () => undefined, RequestedCover: () => undefined },
			}),
			Editor(h, {
				key: "body",
				props: { id: "plan-body", label: "Page", blocks: model.blocks, pageTitle: "plan" },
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
})

describe("moving between the title and the body", () => {
	it("ArrowUp on the body's first line goes into the title, and Enter at the title's end comes back", async () => {
		const mounted = mount(TitledHost, {})
		dispose = mounted.dispose
		const editor = await find(mounted.root, '[role="textbox"][contenteditable="true"]')
		const title = await find<HTMLTextAreaElement>(mounted.root, 'textarea[data-page-title="plan"]')
		const second = editor.querySelector('[data-block="b2"] [data-text]')!
		editor.focus()
		caretAtEnd(second)
		// from the second block, ArrowUp only moves up a line
		await userEvent.keyboard("{ArrowUp}")
		expect(document.activeElement).toBe(editor)
		await userEvent.keyboard("{ArrowUp}")
		await until(() => document.activeElement === title, "focus moves into the title")
		expect(title.selectionStart).toBe(title.value.length)
		await userEvent.keyboard("{Enter}")
		await until(() => document.activeElement === editor, "Enter at the title's end goes back into the body")
	})
})

describe("block shortcuts at the start of an empty list item", () => {
	it("turn the item into code, a heading, a quote, a to-do or a rule, and switch the list's kind", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const editor = await find(mounted.root, '[role="textbox"][contenteditable="true"]')
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		const last = () => held().split(" | ").at(-1) ?? ""
		editor.focus()
		caretAtEnd(editor)
		// each case starts from an empty bullet under the list
		const bullet = async () => {
			await userEvent.keyboard("{Enter}- item{Enter}")
			await until(() => last() === "bulleted:", "an empty bullet")
		}
		await bullet()
		await userEvent.keyboard("```{Enter}const x = 1")
		await until(() => last() === "code:const x = 1", `a fence makes code, not another bullet: ${held()}`)
		await userEvent.keyboard("{Enter}{Enter}{Enter}")
		await until(() => last() === "paragraph:", "out of the code")
		await bullet()
		await userEvent.keyboard("# Heading")
		await until(() => last() === "heading1:Heading", "# makes a heading")
		await bullet()
		await userEvent.keyboard('" Quoted')
		await until(() => last() === "quote:Quoted", '" makes a quote')
		await userEvent.keyboard("{Enter}")
		await bullet()
		await userEvent.keyboard("[[] Task")
		await until(() => last() === "todo:Task", "[] makes a to-do")
		await userEvent.keyboard("{Enter}{Enter}")
		await bullet()
		await userEvent.keyboard("1. First")
		await until(() => last() === "numbered:First", "1. switches to a numbered list")
		await userEvent.keyboard("{Enter}- Back")
		await until(() => last() === "bulleted:Back", "- switches back to bullets")
		await userEvent.keyboard("{Enter}---")
		await until(() => held().endsWith("divider: | paragraph:"), `--- makes a rule: ${held()}`)
	})
})
