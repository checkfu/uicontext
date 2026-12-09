import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Block, plainText } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { catchEarlyInput, EARLY_INPUT } from "../../src/EditorEarly.ts"
import { only } from "../../src/Emit.ts"
import { find, mount, until } from "./harness.ts"

// A server-rendered page shows an editor's blocks before its code runs. A press there and the keys
// typed after it are held, and the editor, once live, puts the caret in the same place and writes
// them: nothing typed in that time is lost or lands elsewhere.

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
const Host = Html.component({ name: "EarlyHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
	init: () => ({ blocks: [{ id: "a", type: "paragraph", content: [{ text: "Welcome" }] }, { id: "b", type: "paragraph", content: [{ text: "Policies" }] }] }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		h.div.children(
			Editor(h, { key: "doc", props: { id: "doc", label: "Page", blocks: model.blocks }, onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }) }),
			h.output.attrs({ id: "blocks" }).children(model.blocks.map((b) => plainText(b.content)).join(" | ")),
		),
})

let dispose = async () => {}
let page: HTMLElement | undefined
afterEach(async () => {
	await dispose()
	page?.remove()
	delete (globalThis as Record<string, unknown>)[EARLY_INPUT]
})

it("keeps a press and the typing in a page's first copy, and hands them to the editor", async () => {
	catchEarlyInput()
	// the first copy, as the server sent it
	page = document.createElement("div")
	page.innerHTML = '<div data-editor-static="doc"><p data-block="a">Welcome</p><p data-block="b">Policies</p></div>'
	document.body.append(page)
	const first = page.querySelector<HTMLElement>('[data-block="a"]')!
	const box = first.getBoundingClientRect()
	await userEvent.click(first, { position: { x: box.width - 1, y: box.height / 2 } })
	await userEvent.keyboard(" home{Enter}Next")
	// held, not written into the copy
	expect(first.textContent).toBe("Welcome")
	const held = (globalThis as unknown as Record<string, { edits: ReadonlyArray<unknown> }>)[EARLY_INPUT]!
	expect(held.edits.length).toBe(10)
	page.remove()

	const mounted = mount(Host, {})
	dispose = mounted.dispose
	const text = () => mounted.root.querySelector("#blocks")!.textContent
	await until(() => text() === "Welcome home | Next | Policies", `written where it was typed: ${text()}`)
	const editor = await find(mounted.root, '[contenteditable="true"]')
	expect(document.activeElement).toBe(editor)
	// the caret is where the typing left it
	await userEvent.keyboard("!")
	await until(() => text() === "Welcome home | Next! | Policies", "the caret went on after it")
})
