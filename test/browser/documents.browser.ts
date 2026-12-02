import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Block, paragraph, plainText } from "../../src/kit/Blocks.ts"
import { Editor } from "../../src/kit/Editor.ts"
import { movePage, PageSection, PageTree, TreePage } from "../../src/kit/PageTree.ts"
import { caretAtEnd, find, mount, until } from "./harness.ts"

// Documents in a real browser: whole blocks from the keyboard (Escape, Alt+Shift+arrows, the
// handle's menu), the `/` menu's matching and recent items, and the page tree's keys and rename.

const DocMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })

const Doc = Html.component({
	name: "DocHost",
	model: Schema.Struct({ blocks: Schema.Array(Block) }),
	message: DocMessage,
}).make({
	init: () => ({ blocks: [paragraph("one", "One"), paragraph("two", "Two"), paragraph("three", "Three")] }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		h.div.attrs({ style: "padding: 40px 80px" }).children(
			Editor(h, {
				props: { id: "doc", label: "Page", blocks: model.blocks },
				onEmit: {
					Changed: ({ blocks }) => DocMessage.Edited({ blocks }),
					ChoseCommand: () => undefined,
					QueriedMention: () => undefined,
					RequestedAction: () => undefined,
					OpenedLink: () => undefined,
					OpenedMention: () => undefined,
					OpenedComment: () => undefined,
					Blurred: () => undefined,
					RequestedUpload: () => undefined,
				},
			}),
			h.output.children(model.blocks.map((b) => `${b.type}:${plainText(b.content)}`).join(" | ")),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const setupDoc = async () => {
	const mounted = mount(Doc, {})
	dispose = mounted.dispose
	const editor = await find(mounted.root, '[role="textbox"][contenteditable="true"]')
	const held = () => mounted.root.querySelector("output")!.textContent ?? ""
	const caretIn = (id: string) => {
		const text = editor.querySelector(`[data-block="${id}"] [data-text]`)!
		editor.focus()
		caretAtEnd(text)
	}
	return { root: mounted.root, editor, held, caretIn }
}

describe("block handles from the keyboard", () => {
	it("chooses a block with Escape, moves it with Alt+Shift+Up, and goes back to the text with Enter", async () => {
		const { editor, held, caretIn } = await setupDoc()
		caretIn("two")
		await userEvent.keyboard("{Escape}")
		await until(() => editor.querySelector('[data-block="two"]')?.hasAttribute("data-selected") === true, "the block is chosen")
		await userEvent.keyboard("{Alt>}{Shift>}{ArrowUp}{/Shift}{/Alt}")
		await until(() => held() === "paragraph:Two | paragraph:One | paragraph:Three", "the block moved up")
		// Shift+Down extends the choice; Alt+Shift+Down moves both
		await userEvent.keyboard("{Shift>}{ArrowDown}{/Shift}")
		await until(() => editor.querySelectorAll("[data-selected]").length === 2, "two blocks are chosen")
		await userEvent.keyboard("{Alt>}{Shift>}{ArrowDown}{/Shift}{/Alt}")
		await until(() => held() === "paragraph:Three | paragraph:Two | paragraph:One", "both moved down")
		await userEvent.keyboard("{Enter}")
		await until(() => editor.querySelectorAll("[data-selected]").length === 0, "back to the text")
		await userEvent.keyboard("!")
		await until(() => held().includes("paragraph:One!"), "typing goes on at the end of the last block")
	})

	it("reaches the handle with Escape and Tab, and its menu duplicates the block", async () => {
		const { root, held, caretIn } = await setupDoc()
		caretIn("one")
		await userEvent.keyboard("{Escape}")
		await userEvent.keyboard("{Tab}")
		expect(document.activeElement?.getAttribute("aria-label")).toBe("Add a block below")
		await userEvent.keyboard("{Tab}")
		expect(document.activeElement?.closest("[data-block-handle]")).not.toBeNull()
		await userEvent.keyboard("{Enter}")
		const menu = await find(document, '[role="menu"]')
		expect(menu.textContent).toContain("Turn into")
		await userEvent.keyboard("du{Enter}")
		await until(() => held() === "paragraph:One | paragraph:One | paragraph:Two | paragraph:Three", "the block is duplicated")
		expect(root.querySelector('[role="textbox"]')).not.toBeNull()
	})

	it("opens the block menu with Mod+/ and turns the block into a heading", async () => {
		const { held, caretIn } = await setupDoc()
		caretIn("three")
		// the other platform's Mod+/ first: a shortcut never counts as typing
		const mac = /Mac|iPhone|iPad/u.test(navigator.platform)
		await userEvent.keyboard(mac ? "{Control>}/{/Control}" : "{Meta>}/{/Meta}")
		await userEvent.keyboard(mac ? "{Meta>}/{/Meta}" : "{Control>}/{/Control}")
		const active = () => document.activeElement
		await until(() => active()?.closest('[role="menu"]') !== null, "the menu has focus")
		// Turn into, then Heading 1 in its submenu
		await userEvent.keyboard("{Home}{Enter}")
		await until(() => active()?.getAttribute("role") === "menuitemradio", "the submenu has focus")
		// let the submenu finish opening before typing to it
		await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
		await userEvent.keyboard("h")
		await until(() => active()?.textContent === "Heading 1", "Heading 1 is highlighted")
		await userEvent.keyboard("{Enter}")
		await until(() => held().endsWith("heading1:Three"), "the block is a heading")
	})
})

describe("the slash menu", () => {
	it("groups items, matches loosely, and remembers what was picked", async () => {
		const { root, editor, held, caretIn } = await setupDoc()
		caretIn("three")
		await userEvent.keyboard("{Enter}/")
		const list = await find(root, '[role="listbox"]')
		await until(() => list.querySelectorAll('[role="option"]').length > 5, "the menu lists the blocks")
		expect(list.textContent).toContain("Basic blocks")
		await userEvent.keyboard("bl")
		await until(() => list.querySelector('[role="option"]')?.textContent?.includes("Bulleted list") === true, "the best match is first")
		expect(editor.getAttribute("aria-activedescendant")).toBe(list.querySelector('[role="option"]')!.id)
		await userEvent.keyboard("{Enter}")
		await until(() => held().endsWith("bulleted:"), "the line is a bulleted list")
		await userEvent.keyboard("Ship{Enter}{Enter}/")
		await until(() => list.textContent?.includes("Recent") === true, "the menu shows what was picked lately")
		expect(list.querySelector('[role="option"]')?.textContent).toContain("Bulleted list")
		await userEvent.keyboard("{Escape}")
	})
})

const TreeMessage = UiSchema.TaggedEnum({
	Moved: { page: Schema.String, parent: Schema.NullOr(Schema.String), section: PageSection, before: Schema.NullOr(Schema.String) },
	Renamed: { page: Schema.String, title: Schema.String },
	Opened: { page: Schema.String },
})

const Tree = Html.component({
	name: "TreeHost",
	model: Schema.Struct({ pages: Schema.Array(TreePage), opened: Schema.String }),
	message: TreeMessage,
}).make({
	init: () => ({
		opened: "",
		pages: [
			{ id: "product", title: "Product", section: "workspace" },
			{ id: "spec", title: "Spec", parent: "product" },
			{ id: "research", title: "Research", parent: "product" },
			{ id: "design", title: "Design", section: "workspace" },
			{ id: "notes", title: "Notes", section: "private" },
		],
	}),
	update: {
		Moved: ($, move) => $.evolve({ pages: (pages) => movePage(pages, move) }),
		Renamed: ($, { page, title }) => $.evolve({ pages: (pages) => pages.map((p) => (p.id === page ? { ...p, title } : p)) }),
		Opened: ($, { page }) => $.evolve({ opened: page }),
	},
	view: (h, model) =>
		h.div.attrs({ style: "width: 280px" }).children(
			PageTree(h, {
				props: { label: "Pages", pages: model.pages },
				onEmit: {
					RequestedOpen: ({ page }) => TreeMessage.Opened({ page }),
					RequestedCreate: () => undefined,
					RequestedRename: ({ page, title }) => TreeMessage.Renamed({ page, title }),
					RequestedMove: (move) => TreeMessage.Moved(move),
					RequestedFavorite: () => undefined,
					RequestedDuplicate: () => undefined,
					RequestedDelete: () => undefined,
					RequestedCopyLink: () => undefined,
					Expanded: () => undefined,
				},
			}),
			h.output.children(`${model.opened}|${model.pages.map((p) => `${p.title}@${p.parent ?? p.section}`).join(",")}`),
		),
})

describe("the page tree", () => {
	it("moves through the tree with the arrow keys, renames with F2 and moves a page with Alt+arrows", async () => {
		const mounted = mount(Tree, {})
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		const first = await find<HTMLElement>(mounted.root, '[role="treeitem"][data-page="product"]')
		const focused = () => document.activeElement?.getAttribute("data-page")
		first.focus()
		await userEvent.keyboard("{ArrowRight}")
		await until(() => first.getAttribute("aria-expanded") === "true", "Product opens")
		await userEvent.keyboard("{ArrowRight}")
		await until(() => focused() === "spec", "Right moves into the first subpage")
		await userEvent.keyboard("{ArrowDown}")
		await until(() => focused() === "research", "Down moves to the next row")
		await userEvent.keyboard("{ArrowLeft}")
		await until(() => focused() === "product", "Left moves to the parent")
		await userEvent.keyboard("{End}")
		await until(() => focused() === "design", "End goes to the last row of the section")
		await userEvent.keyboard("{Enter}")
		await until(() => held().startsWith("design|"), "Enter opens the page")
		await userEvent.keyboard("{F2}")
		const input = await find<HTMLInputElement>(mounted.root, 'input[aria-label="Page title"]')
		expect(document.activeElement).toBe(input)
		await userEvent.keyboard("Design system{Enter}")
		await until(() => held().includes("Design system@workspace"), "the page is renamed")
		await until(() => focused() === "design", "focus is back on the row")
		await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}")
		await until(() => held().endsWith("|Design system@workspace,Product@workspace,Spec@product,Research@product,Notes@private") || held().includes("Design system@workspace,Product"), "Alt+Up moves it above Product")
		await until(() => focused() === "design", "focus follows the moved page")
		await userEvent.keyboard("{Escape}")
	})
})
