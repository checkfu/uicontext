import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { Block, paragraph } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { mount, until } from "./harness.ts"

// A long page shows once the blocks near the top are drawn, and the rest follow. Anything the
// person does first (a key, a press, a copy, the browser's find) meets the whole page in the DOM.

const COUNT = 3000
const Message = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
const Long = Html.component({
	name: "LongOpen",
	model: Schema.Struct({ blocks: Schema.Array(Block) }),
	message: Message,
}).make({
	init: () => ({ blocks: Array.from({ length: COUNT }, (_, i) => paragraph(`b${i}`, `Line ${i}`)) }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		Editor(h, {
			props: { id: "long", label: "Page", blocks: model.blocks },
			onEmit: {
				RequestedChange: ({ blocks }) => Message.Edited({ blocks }),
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
})

let dispose = async () => {}
afterEach(() => dispose())

const live = () => document.querySelector<HTMLElement>('[role="textbox"][contenteditable="true"]')
const drawn = (editor: HTMLElement) => editor.querySelectorAll(":scope > [data-block]").length

/** The editor on the first frame it shows, and what `read` finds in it in that same frame. */
const firstFrame = <A>(read: (editor: HTMLElement) => A) =>
	new Promise<{ readonly shown: number; readonly after: A }>((done) => {
		const look = () => {
			const editor = live()
			if (editor !== null && drawn(editor) > 0 && editor.offsetParent !== null) done({ shown: drawn(editor), after: read(editor) })
			else requestAnimationFrame(look)
		}
		requestAnimationFrame(look)
	})

it("shows a long page with its first blocks drawn, then draws the rest on its own", async () => {
	const first = firstFrame(() => null)
	const mounted = mount(Long, {})
	dispose = mounted.dispose
	const { shown } = await first
	expect(shown).toBeGreaterThan(50)
	expect(shown).toBeLessThan(COUNT / 4)
	await until(() => drawn(live()!) === COUNT, "the rest are drawn without any input")
	expect(live()!.querySelector(`[data-block="b${COUNT - 1}"]`)?.textContent).toBe(`Line ${COUNT - 1}`)
})

it("draws the whole page before a key, a press or a copy is handled", async () => {
	for (const event of [() => new KeyboardEvent("keydown", { key: "f", metaKey: true, bubbles: true }), () => new PointerEvent("pointerdown", { bubbles: true }), () => new ClipboardEvent("copy", { bubbles: true, clipboardData: new DataTransfer() })]) {
		const first = firstFrame((editor) => {
			editor.dispatchEvent(event())
			return drawn(editor)
		})
		const mounted = mount(Long, {})
		const { shown, after } = await first
		expect(shown).toBeLessThan(COUNT)
		expect(after).toBe(COUNT)
		await mounted.dispose()
	}
})
