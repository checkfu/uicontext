import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Block, paragraph, plainText } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { caretAtEnd, find, frames, mount, until } from "./harness.ts"

// Undo across saves. The page's own save coming back, written its own way (the same words in other
// JSON), is no step to undo, so undo goes on through what the person typed. A document that arrives
// with other words (the page put back to earlier text, someone else's saved change) empties undo and
// redo, so an undo never writes the earlier words over it.

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) }, RestoredEarlier: {} })
const Host = Html.component({ name: "HistoryHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
	init: () => ({ blocks: [paragraph("b1", "Start")] }),
	// the app's save writes each line as its words and an empty run: the same words, other JSON
	update: {
		Edited: ($, { blocks }) => $.evolve({ blocks: blocks.map((b) => ({ ...b, content: [...b.content, { text: "" }] })) }),
		RestoredEarlier: ($) => $.evolve({ blocks: [paragraph("b1", "StartA")] }),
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
			h.output.children(model.blocks.map((b) => `${b.type}:${plainText(b.content)}`).join(" | ")),
			h.button.attrs({ type: "button", id: "restore-earlier" }).on("click", HostMessage.RestoredEarlier()).children("Restore earlier text"),
		),
})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	dispose = async () => {}
})

const mod = /Mac|iPhone|iPad/u.test(navigator.platform) ? "Meta" : "Control"
const undo = `{${mod}>}z{/${mod}}`
const redo = `{${mod}>}{Shift>}z{/Shift}{/${mod}}`

const setup = async () => {
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	const editor = await find<HTMLElement>(mounted.root, '[role="textbox"][contenteditable="true"]')
	const held = () => mounted.root.querySelector("output")!.textContent ?? ""
	return { mounted, editor, held }
}

describe("undo across saves", () => {
	it("goes on through the person's own typing when the page's save comes back written another way", async () => {
		const { editor, held } = await setup()
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard("A")
		await until(() => held() === "paragraph:StartA", "the edit reaches the app")
		// the app's save (an empty run after the words) is drawn
		const runs = () => [...(editor.querySelector('[data-block="b1"] [data-text]')?.childNodes ?? [])]
		await until(() => runs().some((n) => n.nodeType === 3 && n.nodeValue === ""), "the app's own save comes back")
		await userEvent.keyboard("{Enter}")
		await until(() => held() === "paragraph:StartA | paragraph:", "the new line reaches the app")
		// the line, then the letter: two steps, none spent on the save
		await userEvent.keyboard(undo)
		await until(() => editor.textContent === "StartA", `the new line is undone: ${editor.textContent}`)
		await userEvent.keyboard(undo)
		await until(() => held() === "paragraph:Start", `the letter is undone next, with no step between: ${held()}`)
	})

	it("undoes and redoes nothing once the page's document arrived with other words", async () => {
		const { mounted, editor, held } = await setup()
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard("AB")
		await until(() => held() === "paragraph:StartAB", "the typing reaches the app")
		await userEvent.click(await find(mounted.root, "#restore-earlier"))
		await until(() => editor.textContent === "StartA", "the restored value is drawn")
		// undo would write the person's earlier words over the page's: there is nothing left to undo
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard(undo)
		await frames(3)
		expect(editor.textContent).toBe("StartA")
		await userEvent.keyboard(redo)
		await frames(3)
		expect(editor.textContent).toBe("StartA")
		// and typing goes on from the document as it is
		await userEvent.keyboard("!")
		await until(() => held() === "paragraph:StartA!", `typing goes on: ${held()}`)
	})
})
