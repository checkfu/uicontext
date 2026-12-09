import { afterEach, describe, expect, it } from "vitest"
import type { Shape } from "../../src/canvas/Scene.ts"
import { Whiteboard } from "../../src/templates/doc-workspace/components/Whiteboard.ts"
import { mount, until } from "./harness.ts"

// A board on a wiki page is a whiteboard: in dark mode its white frames take the panel, as the
// whiteboard's do, rather than glaring white; on a phone its toolbar scrolls with faded ends.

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

	// the toolbar is the canvas's own, so this holds for every canvas
	it("fades each end of a toolbar too wide for a phone while more lies past it", async () => {
		const mounted = mount(Whiteboard, { page: "p-journey", title: "Sharing journey", shapes }, { width: 390, height: 700 })
		dispose = mounted.dispose
		await until(() => mounted.root.querySelector("[data-toolbar-row]") !== null, "the toolbar")
		const row = mounted.root.querySelector<HTMLElement>("[data-toolbar-row]")!
		// the box that scrolls, and how much lies past each of its ends (what the fades follow)
		const scroller = row.parentElement!.parentElement!
		const past = (side: "start" | "end") => Number.parseFloat(scroller.style.getPropertyValue(`--scroll-area-overflow-x-${side}`) || "0")
		expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth)
		expect(getComputedStyle(scroller).maskImage).toContain("linear-gradient")
		// at the start only the end fades; at the end only the start
		await until(() => past("start") === 0 && past("end") > 0, "the end fades")
		scroller.scrollLeft = scroller.scrollWidth
		await until(() => past("start") > 0 && past("end") === 0, "the start fades")
		// every control can still be reached: the last one is in view once scrolled there
		const last = [...row.querySelectorAll("button")].at(-1)!
		expect(last.getBoundingClientRect().right).toBeLessThanOrEqual(scroller.getBoundingClientRect().right + 0.5)
		// a toolbar that fits fades neither end
		mounted.root.style.width = "1000px"
		await until(() => scroller.scrollWidth <= scroller.clientWidth, "the toolbar fits")
		await until(() => past("start") === 0 && past("end") === 0, "neither end fades")
	})
})
