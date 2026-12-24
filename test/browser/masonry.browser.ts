import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { Masonry } from "../../src/Masonry.ts"
import { find, mount } from "./harness.ts"

// Each width of a wall has its own places and sizes. Where two widths' container queries matched at
// once, an item took its place from one and its size from another, and lay over the next.

let dispose = async () => {}
afterEach(() => dispose())

const items = Array.from({ length: 12 }, (_, n) => ({ key: `i${n}`, ratio: [1.3, 0.6, 1, 1.5][n % 4]!, extra: 40 }))
const Wall = Html.component({ name: "Wall", model: Schema.Null, message: Schema.Never }).make({
	init: () => null,
	update: {},
	view: (h) => Masonry(h, { label: "Photos", items, item: (item) => h.div.children(item.key) }),
})

it.each([[260, 1], [400, 2], [700, 3], [1000, 4]])("packs a %ipx wall into %i columns with nothing over anything", async (width, columns) => {
	const mounted = mount(Wall, {}, { width })
	dispose = mounted.dispose
	await find(mounted.root, "li")
	const boxes = [...mounted.root.querySelectorAll("li")].map((li) => li.getBoundingClientRect())
	expect(new Set(boxes.map((b) => Math.round(b.left))).size).toBe(columns)
	const over = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1))
	expect(over).toEqual([])
})
