import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Block, plainText } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { only } from "../../src/Emit.ts"
import { caretAtEnd, find, mount, until } from "./harness.ts"

// A button block from end to end: `/button` puts one in and opens its steps; a step that inserts
// blocks and one that adds a row are set up there; pressing the button puts the blocks under it and
// asks the app for the row, with the field it sets.

const tasks = {
	id: "tasks",
	title: "Tasks",
	fields: [{ key: "status", label: "Status", kind: "select" as const, options: [{ value: "todo", label: "To do" }, { value: "doing", label: "Doing" }] }],
}
const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) }, Pressed: { rows: Schema.String } })
const Host = Html.component({ name: "ButtonHost", model: Schema.Struct({ blocks: Schema.Array(Block), rows: Schema.String }), message: HostMessage }).make({
	init: () => ({ blocks: [{ id: "a", type: "paragraph", content: [{ text: "Standup" }] }], rows: "" }),
	update: {
		Edited: ($, { blocks }) => $.evolve({ blocks }),
		Pressed: ($, { rows }) => $.evolve({ rows }),
	},
	view: (h, model) =>
		h.div.attrs({ style: "padding: 32px 96px; max-width: 760px" }).children(
			Editor(h, {
				key: "doc",
				props: { id: "doc", label: "Page", blocks: model.blocks, buttonTargets: [tasks] },
				onEmit: only({
					RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }),
					RequestedPressButton: ({ steps }) => HostMessage.Pressed({ rows: JSON.stringify(steps) }),
				}),
			}),
			h.output.attrs({ id: "blocks" }).children(model.blocks.map((b) => `${b.type}:${plainText(b.content)}`).join(" | ")),
			h.output.attrs({ id: "rows" }).children(model.rows),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

describe("button block", () => {
	it("is put in from /, set up in its steps, and pressed", async () => {
		const mounted = mount(Host, {}, { width: 1000, height: 700 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("#blocks")!.textContent ?? ""
		const editor = await find(mounted.root, '[contenteditable="true"]')
		editor.focus()
		caretAtEnd((await find(mounted.root, '[data-block="a"] [data-text]')) as Node)
		await userEvent.keyboard("{Enter}/button")
		await find(document, '[role="option"]')
		await userEvent.keyboard("{Enter}")
		await until(() => held().startsWith("paragraph:Standup | button:"), "a button is in")

		// its steps open at once
		const dialog = await find(document, '[role="dialog"]')
		await until(() => dialog.checkVisibility(), "the step editor shows")
		const label = dialog.querySelector<HTMLInputElement>("input")!
		await userEvent.fill(label, "Start standup")
		await until(() => held().includes("button:Start standup"), "the label is the button's text")
		await userEvent.click([...dialog.querySelectorAll("button")].find((b) => b.textContent === "+ Insert blocks")!)
		const markdown = await find<HTMLTextAreaElement>(dialog, "textarea")
		await userEvent.fill(markdown, "## Yesterday\n- [ ] Blockers")
		await userEvent.click([...dialog.querySelectorAll("button")].find((b) => b.textContent === "+ Add a row")!)
		await userEvent.click(await until(() => [...dialog.querySelectorAll("button")].some((b) => b.textContent === "+ Set a field"), "a row can set a field").then(() => [...dialog.querySelectorAll("button")].find((b) => b.textContent === "+ Set a field")!))
		const value = await find<HTMLSelectElement>(dialog, 'select[aria-label="Value"]')
		await userEvent.selectOptions(value, "Doing")
		await userEvent.click([...dialog.querySelectorAll("button")].find((b) => b.textContent === "Done")!)
		await until(() => !dialog.checkVisibility(), "the step editor closes")

		// pressed: the blocks go under it, and the app is asked for the row
		const face = await find(mounted.root, '[data-action="press-button"]')
		expect(face.textContent).toBe("Start standup")
		await userEvent.click(face)
		await until(() => held().includes("button:Start standup | heading2:Yesterday | todo:Blockers"), "its blocks are under it")
		const rows = JSON.parse(mounted.root.querySelector("#rows")!.textContent!)
		expect(rows).toEqual([{ kind: "add", collection: "tasks", set: [{ key: "status", to: { kind: "value", value: "doing" } }] }])
	})
})
