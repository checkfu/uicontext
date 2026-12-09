import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { makeBlock } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { find, mount } from "./harness.ts"

// An empty page's hint on a phone: it stays on one line inside the page and ends in "…".

const Host = Html.component({ name: "PlaceholderHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => h.div.attrs({ style: "width: 240px" }).children(Editor(h, {
		key: "doc",
		props: { id: "doc", label: "Page", blocks: [makeBlock("b1", "paragraph", [])], emptyPlaceholder: "Write something, press ‘/’ for blocks, or ‘@’ to mention…" },
		onEmit: () => undefined,
	})),
})

let dispose = async () => {}
afterEach(() => dispose())

describe("an empty page's hint", () => {
	it("stays inside a narrow page", async () => {
		const mounted = mount(Host, {}, { width: 390, height: 600 })
		dispose = mounted.dispose
		const editable = await find(mounted.root, '[contenteditable="true"]')
		editable.focus()
		const block = await find(mounted.root, "[data-placeholder]")
		const hint = getComputedStyle(block, "::before")
		expect(hint.content).toContain("Write something")
		const box = block.getBoundingClientRect()
		expect(box.width).toBeLessThanOrEqual(240)
		expect(parseFloat(hint.width)).toBeLessThanOrEqual(box.width + 1)
		expect(hint.textOverflow).toBe("ellipsis")
	})
})
