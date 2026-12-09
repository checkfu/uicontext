import { afterEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { ScreensCanvas } from "../../www/src/examples/canvas/demo.ts"
import { find, mount, until } from "./harness.ts"

// Arranging by hand: the align keys, and a modifier pressed mid-drag that changes the drag at once.

let dispose = async () => {}
afterEach(() => dispose())

const rect = (root: HTMLElement, id: string) => root.querySelector(`[data-shape="${id}"]`)!.getBoundingClientRect()
const status = (root: HTMLElement) => root.querySelector("[data-canvas] [role=status]")?.textContent ?? ""
/** the selection's size, from the pill under it */
const size = (root: HTMLElement) => {
	const pill = [...root.querySelectorAll("div")].find((d) => /^\d+ × \d+$/u.test(d.textContent ?? ""))
	return /(\d+) × (\d+)/u.exec(pill?.textContent ?? "")?.slice(1).map(Number) ?? []
}

describe("arranging on the canvas", () => {
	it("aligns a layer to its frame's right edge with Alt+D and back with undo", async () => {
		const mounted = mount(ScreensCanvas, {}, { width: 1100, height: 700 })
		dispose = mounted.dispose
		const root = mounted.root
		await userEvent.click(await find(root, '[data-shape="welcome-art"]'))
		await until(() => status(root) === "Sun selected", "the sun is selected")
		const before = rect(root, "welcome-art").left
		await userEvent.keyboard("{Alt>}d{/Alt}")
		await until(() => Math.abs(rect(root, "welcome-art").right - rect(root, "welcome").right) < 1, "the sun meets the frame's right edge")
		await userEvent.keyboard("{Alt>}h{/Alt}")
		const frame = rect(root, "welcome")
		await until(() => Math.abs(rect(root, "welcome-art").left + rect(root, "welcome-art").width / 2 - (frame.left + frame.width / 2)) < 1, "the sun is centred")
		await userEvent.keyboard("{Meta>}z{/Meta}{Meta>}z{/Meta}")
		await until(() => Math.abs(rect(root, "welcome-art").left - before) < 1, "undo puts it back")
	})

	it("keeps the aspect the moment Shift goes down mid-resize, without another move", async () => {
		const mounted = mount(ScreensCanvas, {}, { width: 1100, height: 700 })
		dispose = mounted.dispose
		const root = mounted.root
		await userEvent.click(await find(root, '[data-shape="welcome-art"]'))
		await until(() => status(root) === "Sun selected", "the sun is selected")
		await commands.pointTo('[data-handle="se"]', 2)
		await commands.press(true)
		await commands.pointTo('[data-handle="se"]', 4, 40, 0)
		await until(() => size(root)[0] !== 200, "the width follows the pointer")
		expect(size(root)[1]).toBe(200)
		await userEvent.keyboard("{Shift>}")
		await until(() => size(root)[0] === size(root)[1], "Shift squares it at once")
		await userEvent.keyboard("{/Shift}")
		await until(() => size(root)[1] === 200, "letting go of Shift frees the height again")
		await commands.press(false)
	})

	it("turns several layers together about their middle, and undoes it in one step", async () => {
		const mounted = mount(ScreensCanvas, {}, { width: 1100, height: 700 })
		dispose = mounted.dispose
		const root = mounted.root
		await userEvent.click(await find(root, '[data-shape="welcome-art"]'))
		await userEvent.click(await find(root, '[data-shape="welcome-title"]'), { modifiers: ["Shift"] })
		await until(() => status(root).startsWith("2 "), "two layers are selected")
		const sun = rect(root, "welcome-art")
		await commands.dragBy('[data-handle="rotate"] >> nth=0', 0, 120)
		await until(() => Math.abs(rect(root, "welcome-art").left - sun.left) > 4, "the sun swings round the pair's middle")
		expect(root.querySelector('[data-shape="welcome-title"]')!.getAttribute("style")).toMatch(/rotate/u)
		await userEvent.keyboard("{Meta>}z{/Meta}")
		await until(() => Math.abs(rect(root, "welcome-art").left - sun.left) < 1, "one undo puts both back")
	})

	it("takes the keys on a press without showing the keyboard's focus ring", async () => {
		const mounted = mount(ScreensCanvas, {}, { width: 1100, height: 700 })
		dispose = mounted.dispose
		const root = mounted.root
		await userEvent.click(await find(root, '[data-shape="welcome-art"]'))
		await until(() => status(root) === "Sun selected", "the sun is selected")
		const canvas = root.querySelector("[data-canvas]")!
		expect(canvas.contains(document.activeElement)).toBe(true)
		expect(document.activeElement!.matches(":focus-visible")).toBe(false)
	})
})
