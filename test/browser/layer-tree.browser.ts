import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { UiSchema } from "effect/ui"
import { afterEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { LayerTree } from "../../src/canvas/LayerTree.ts"
import type { Shape } from "../../src/canvas/Scene.ts"
import { find, mount, until } from "./harness.ts"

// The layers panel of a file with thousands of layers: only the rows in view are drawn, and the
// keyboard, the canvas's selection and a drag still reach every row.

let dispose = async () => {}
afterEach(() => dispose())

const shapes: ReadonlyArray<Shape> = Array.from({ length: 2000 }, (_, i) => ({ id: `l-${i}`, kind: "rect", name: `Layer ${i}`, parent: null, x: i, y: 0, w: 10, h: 10 }))

const Message = UiSchema.TaggedEnum({ Selected: { ids: Schema.Array(Schema.String) }, Changed: {}, PickedFar: {} })
const Panel = Html.component({
	name: "LayerPanel",
	model: Schema.Struct({ selection: Schema.Array(Schema.String), changes: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ selection: [], changes: 0 }),
	update: ($, message) => {
		switch (message._tag) {
			case "Selected": return { ...$.model, selection: message.ids }
			case "Changed": return { ...$.model, changes: $.model.changes + 1 }
			case "PickedFar": return { ...$.model, selection: ["l-500"] }
		}
	},
	view: (h, model) => h.div.attrs({ style: "display: grid; grid-template-rows: auto 1fr; width: 280px; height: 480px" }).children(
		h.button.attrs({ type: "button", "data-changes": String(model.changes) }).on("click", Message.PickedFar()).children("Pick far"),
		LayerTree(h, {
			props: { label: "Layers", shapes, selection: model.selection },
			onEmit: { RequestedSelect: (e) => Message.Selected({ ids: e.ids }), RequestedChange: () => Message.Changed() },
		}),
	),
})

const scroller = (root: HTMLElement) => {
	let el: HTMLElement | null = root.querySelector("[role=tree]")
	while (el !== null && getComputedStyle(el).overflowY !== "auto") el = el.parentElement
	return el!
}
const inView = (root: HTMLElement, id: string) => {
	const row = root.querySelector(`[data-layer="${id}"]`)
	if (row === null) return false
	const r = row.getBoundingClientRect(), box = scroller(root).getBoundingClientRect()
	return r.top >= box.top - 1 && r.bottom <= box.bottom + 1
}

describe("a layers panel of 2,000 layers", () => {
	it("draws only the rows in view, and the keyboard and the canvas still reach every row", async () => {
		const mounted = mount(Panel, {}, { width: 400, height: 600 })
		dispose = mounted.dispose
		const root = mounted.root
		await find(root, '[data-layer="l-1999"]')
		expect(root.querySelectorAll("[data-layer]").length).toBeLessThan(100)
		// front-most first: the last layer drawn is the first row
		await userEvent.click(root.querySelector('[data-layer="l-1999"]')!)
		await userEvent.keyboard("{End}")
		await until(() => document.activeElement?.getAttribute("data-layer") === "l-0" && inView(root, "l-0"), "End reaches the last row")
		await userEvent.keyboard("{Home}")
		await until(() => document.activeElement?.getAttribute("data-layer") === "l-1999" && inView(root, "l-1999"), "Home comes back")
		expect(root.querySelector('[data-layer="l-1999"]')!.getAttribute("aria-posinset")).toBe("1")
		expect(root.querySelector('[data-layer="l-1999"]')!.getAttribute("aria-setsize")).toBe("2000")
		// a layer picked on the canvas, far down the tree
		await userEvent.click(root.querySelector("button")!)
		await until(() => inView(root, "l-500"), "the canvas's pick scrolls into view")
	})

	it("scrolls while a row is dragged near the bottom, and drops there", async () => {
		const mounted = mount(Panel, {}, { width: 400, height: 600 })
		dispose = mounted.dispose
		const root = mounted.root
		await find(root, '[data-layer="l-1998"]')
		const tree = scroller(root)
		const row = root.querySelector('[data-layer="l-1998"]')!.getBoundingClientRect()
		await commands.dragBy('[data-layer="l-1998"]', 0, tree.getBoundingClientRect().bottom - 6 - (row.top + row.height / 2), 800)
		expect(tree.scrollTop).toBeGreaterThan(200)
		await until(() => root.querySelector("button")!.getAttribute("data-changes") === "1", "the drop moves the layer")
	})

	it("says where a nested layer sits among its own siblings", async () => {
		const nested: ReadonlyArray<Shape> = [
			{ id: "a", kind: "rect", name: "A", parent: null, x: 0, y: 0, w: 10, h: 10 },
			{ id: "f", kind: "frame", name: "Frame", parent: null, x: 0, y: 0, w: 100, h: 100 },
			...[0, 1, 2].map((i) => ({ id: `c-${i}`, kind: "rect" as const, name: `Child ${i}`, parent: "f", x: i, y: 0, w: 10, h: 10 })),
		]
		const mounted = mount(LayerTree, { label: "Layers", shapes: nested, selection: ["c-1"] }, { width: 300, height: 400 })
		dispose = mounted.dispose
		const child = await find(mounted.root, '[data-layer="c-1"]')
		expect([child.getAttribute("aria-level"), child.getAttribute("aria-posinset"), child.getAttribute("aria-setsize")]).toEqual(["2", "2", "3"])
		const frame = mounted.root.querySelector('[data-layer="f"]')!
		expect([frame.getAttribute("aria-posinset"), frame.getAttribute("aria-setsize")]).toEqual(["1", "2"])
	})
})
