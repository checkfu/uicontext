import { afterEach, describe, expect, it } from "vitest"
import type { Shape } from "../../src/canvas/Scene.ts"
import { Whiteboard } from "../../src/templates/doc-workspace/components/Whiteboard.ts"
import { mount, until } from "./harness.ts"

// A board on a wiki page is a whiteboard: in dark mode its white frames take the panel, as the
// whiteboard's do, rather than glaring white.

const shapes: ReadonlyArray<Shape> = [
	{ id: "frame", kind: "frame", name: "1. Finds it", parent: null, x: 0, y: 0, w: 300, h: 400, fills: [{ id: "f", color: "#FFFFFF" }] },
	{ id: "note", kind: "sticky", name: "Sticky note", parent: "frame", x: 20, y: 20, w: 160, h: 160, text: "Sees Share", fills: [{ id: "n", color: "#FFEC99" }] },
]

let dispose = () => {}
afterEach(() => dispose())

describe("a board on a wiki page", () => {
	it("paints white frames with the scheme's paper: the panel in dark mode", async () => {
		const mounted = mount(Whiteboard, { page: "p-journey", title: "Sharing journey", shapes }, { width: 390, height: 700 })
		dispose = mounted.dispose
		await until(() => mounted.root.querySelector('[data-shape="frame"]') !== null, "the frame")
		const frame = mounted.root.querySelector<HTMLElement>('[data-shape="frame"]')!
		// its white is the scheme's paper: white in light, the panel in dark
		expect(frame.getAttribute("style")).toMatch(/light-dark\(rgb\(255 255 255 \/ 1\), var\(--/)
	})
})
