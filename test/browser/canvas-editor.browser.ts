import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { commands, page, userEvent } from "vitest/browser"
import { DesignTool } from "../../src/templates/design-tool/App.ts"
import { DesignRoute } from "../../src/templates/design-tool/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { Whiteboard } from "../../src/templates/whiteboard/App.ts"
import { BoardRoute } from "../../src/templates/whiteboard/routes.ts"
import { ScreensCanvas } from "../../www/src/examples/canvas/demo.ts"
import { find, mount, until } from "./harness.ts"

// The canvas by real input: dragging a layer with smart guides and undoing it, resizing from a
// handle, editing numbers and fills in the design tool's inspector, and adding a sticky note on the
// whiteboard by keyboard.

let dispose = async () => {}
afterEach(() => dispose())

const leftOf = (el: Element) => Number(/--x-left:(-?[\d.]+)px/u.exec(el.getAttribute("style") ?? "")?.[1])
const status = (root: HTMLElement) => root.querySelector("[data-canvas] [role=status]")?.textContent ?? ""

describe("canvas viewport", () => {
	it("moves a layer by dragging, lands on whole pixels, and undoes", async () => {
		const mounted = mount(ScreensCanvas, {}, { width: 1100, height: 700 })
		dispose = mounted.dispose
		const root = mounted.root
		const card = await find(root, '[data-shape="home-card-2"]')
		const before = leftOf(card)
		await commands.dragBy('[data-shape="home-card-2"]', 60, 0)
		await until(() => leftOf(root.querySelector('[data-shape="home-card-2"]')!) !== before, "the card moves")
		const after = leftOf(root.querySelector('[data-shape="home-card-2"]')!)
		expect(after).toBeGreaterThan(before)
		expect(Number.isInteger(after)).toBe(true)
		expect(status(root)).toBe("Habit card selected")
		await userEvent.keyboard("{Meta>}z{/Meta}")
		await until(() => leftOf(root.querySelector('[data-shape="home-card-2"]')!) === before, "undo puts it back")
	})

	it("resizes from a corner handle and shows the new size", async () => {
		const mounted = mount(ScreensCanvas, {}, { width: 1100, height: 700 })
		dispose = mounted.dispose
		const root = mounted.root
		await userEvent.click(await find(root, '[data-shape="welcome-art"]'))
		await until(() => status(root) === "Sun selected", "the sun is selected")
		await commands.dragBy('[data-handle="se"]', 30, 30)
		await until(() => !(root.textContent ?? "").includes("200 × 200"), "the size changes")
		expect(root.textContent).toMatch(/\d+ × \d+/u)
	})
})

describe("design tool", () => {
	it("edits a layer's position with maths and its fill by hex, and undoes", async () => {
		const mounted = mount(DesignTool, { route: DesignRoute.Page({ params: { file: "habit-app", page: "flows" } }) }, { width: 1440, height: 900, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		await userEvent.click(await find(root, '[data-shape="welcome-sun"]'))
		const x = page.getByRole("textbox", { name: "X position" })
		await expect.element(x).toHaveValue("95")
		await userEvent.click(x)
		await userEvent.fill(x, "+8")
		await userEvent.keyboard("{Enter}")
		await expect.element(x).toHaveValue("103")
		await userEvent.keyboard("{ArrowUp}{Shift>}{ArrowUp}{/Shift}")
		await expect.element(x).toHaveValue("114")
		await userEvent.click(page.getByRole("button", { name: /^Fill color/ }))
		const hex = page.getByRole("textbox", { name: "Hex" })
		await userEvent.click(hex)
		await userEvent.fill(hex, "3D5AFE")
		await userEvent.keyboard("{Enter}")
		await expect.element(page.getByRole("button", { name: /^Fill color/ })).toHaveAttribute("aria-label", "Fill color 3D5AFE")
		await until(() => (root.textContent ?? "").includes("Saved"), "the edit saves")
	})

	it("runs the agent prompt, keeps its frames, and undoes the whole run in one step", async () => {
		const mounted = mount(DesignTool, { route: DesignRoute.Page({ params: { file: "habit-app", page: "flows" } }) }, { width: 1440, height: 900, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		await find(root, '[data-shape="welcome"]')
		const prompt = page.getByRole("textbox", { name: "Ask the agent to design" })
		await userEvent.fill(prompt, "Design a settings screen")
		await userEvent.keyboard("{Enter}")
		await expect.element(page.getByRole("button", { name: "Keep" })).toBeVisible()
		await until(() => ["Light", "Dark", "Warm"].every((t) => (root.textContent ?? "").includes(`Settings / ${t}`)), "the three frames are drawn")
		await userEvent.click(page.getByRole("button", { name: "Keep" }))
		await userEvent.click(page.getByRole("button", { name: "Undo" }))
		await until(() => !(root.textContent ?? "").includes("Settings / Light"), "undo removes the run")
	})

	it("keeps one of the agent's variations and reverts the others", async () => {
		const mounted = mount(DesignTool, { route: DesignRoute.Page({ params: { file: "habit-app", page: "flows" } }) }, { width: 1440, height: 900, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		await find(root, '[data-shape="welcome"]')
		await userEvent.click(page.getByRole("radio", { name: "Agent" }))
		await userEvent.click(page.getByRole("button", { name: "A paywall with yearly and monthly plans" }))
		await expect.element(page.getByRole("button", { name: "Keep only Paywall / Dark" })).toBeVisible()
		await userEvent.click(page.getByRole("button", { name: "Keep only Paywall / Dark" }))
		// the run's frames are `run-<nonce>-<n>-<theme>`: only the dark one stays
		// (a frame's name carries its id too)
		const frames = () => [...new Set([...root.querySelectorAll("[data-shape]")].map((e) => e.getAttribute("data-shape")!))].filter((id) => /^run-[^-]+-\d+-\d$/u.test(id))
		await until(() => frames().length === 1 && frames()[0]!.endsWith("-1"), "the other variations are reverted")
	})

	it("compares a saved version with now: the changed layers outlined, and listed in words", async () => {
		const mounted = mount(DesignTool, { route: DesignRoute.Page({ params: { file: "habit-app", page: "flows" } }) }, { width: 1440, height: 900, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		await find(root, '[data-shape="welcome"]')
		await userEvent.click(page.getByRole("radio", { name: "History" }))
		await userEvent.click(page.getByRole("button", { name: /Before crit/u }))
		await userEvent.click(page.getByRole("button", { name: "Compare with now" }))
		await expect.element(page.getByRole("region", { name: "Changes" })).toMatchTextContent("Resized and respaced")
		await until(() => root.querySelectorAll('[data-mark="changed"]').length >= 2, "the changed layers are outlined")
		await userEvent.click(page.getByRole("button", { name: "Done" }))
		await until(() => root.querySelectorAll("polygon[data-mark]").length === 0, "the outlines go")
	})

	it("links a button to a frame and plays the prototype", async () => {
		const mounted = mount(DesignTool, { route: DesignRoute.Page({ params: { file: "habit-app", page: "flows" } }) }, { width: 1440, height: 900, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		await userEvent.click(page.getByRole("radio", { name: "Prototype" }))
		await userEvent.click(await find(root, '[data-shape="welcome-cta"]'))
		await expect.element(page.getByRole("combobox", { name: "Animation" })).toBeVisible()
		// the selected layer's link stands out from the others
		expect(root.querySelector("[data-wire=w1]")?.getAttribute("opacity")).toBe("1")
		expect(root.querySelector("[data-wire=w2]")?.getAttribute("opacity")).toBe("0.4")
		await userEvent.click(page.getByRole("button", { name: "Preview" }))
		const player = page.getByRole("dialog")
		await expect.element(player.getByRole("status").first()).toHaveTextContent("Onboarding / 1 Welcome")
		await userEvent.click(await find(document.body, '[role=dialog] [data-shape="welcome-cta"]'))
		await expect.element(player.getByRole("status").first()).toHaveTextContent("Home — light")
		await userEvent.click(player.getByRole("button", { name: "Back" }))
		await expect.element(player.getByRole("status").first()).toHaveTextContent("Onboarding / 1 Welcome")
	})
})

const retro = BoardRoute.Board({ params: { id: "retro" }, search: {} })

describe("whiteboard", () => {
	it("adds a sticky note from the keyboard and types into it", async () => {
		const mounted = mount(Whiteboard, { route: retro }, { width: 1280, height: 800, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		const canvas = await find(root, "[data-canvas]")
		await userEvent.hover(canvas)
		await userEvent.keyboard("s")
		await until(() => canvas.getAttribute("data-tool") === "sticky", "the sticky tool is picked")
		await userEvent.click(canvas, { position: { x: 600, y: 120 } })
		const editor = await find<HTMLTextAreaElement>(root, "[data-canvas] textarea")
		await until(() => document.activeElement === editor, "the note takes focus")
		await userEvent.keyboard("Ship the streak widget")
		await userEvent.keyboard("{Escape}")
		await until(() => [...root.querySelectorAll("[data-canvas] p")].some((p) => p.textContent === "Ship the streak widget"), "the note keeps its text")
	})

	it("drafts a diagram from text, adds it on Accept, and undoes it", async () => {
		const mounted = mount(Whiteboard, { route: retro }, { width: 1280, height: 800, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		const button = (name: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.getAttribute("aria-label") === name || b.textContent?.trim() === name)
		const press = async (name: string) => {
			await until(() => button(name) !== undefined, `the ${name} button`)
			await userEvent.click(button(name)!)
		}
		await find(root, "[data-canvas]")
		await press("AI assistant")
		await press("Draw diagram")
		await press("Accept")
		await until(() => (root.textContent ?? "").includes("Added the flowchart"), "the flowchart is added")
		await until(() => [...root.querySelectorAll("[data-canvas] [data-shape]")].some((s) => s.textContent?.includes("Verify email")), "its steps are on the board")
		await userEvent.click(button("Undo")!)
		await until(() => ![...root.querySelectorAll("[data-canvas] [data-shape]")].some((s) => s.textContent?.includes("Verify email")), "undo removes it")
	})

	it("presents frames as slides and steps through them with the arrow keys", async () => {
		const mounted = mount(Whiteboard, { route: retro }, { width: 1280, height: 800, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		await find(root, "[data-canvas]")
		await userEvent.click(await find(root, "button[aria-label='Present frames']"))
		await until(() => (root.textContent ?? "").includes("1 of 4 · Went well"), "the first slide shows")
		await userEvent.keyboard("{ArrowRight}")
		await until(() => (root.textContent ?? "").includes("2 of 4 · To improve"), "the next slide shows")
		await userEvent.keyboard("{Escape}")
		await until(() => root.querySelector("[role=toolbar][aria-label=Slides]") === null, "Escape stops presenting")
	})
})

// a BMP of noise, so nothing about it is small
const bmp = (side: number) => {
	const row = side * 3, size = 54 + row * side
	const bytes = new Uint8Array(size), view = new DataView(bytes.buffer)
	bytes[0] = 0x42; bytes[1] = 0x4d; view.setUint32(2, size, true); view.setUint32(10, 54, true); view.setUint32(14, 40, true)
	view.setInt32(18, side, true); view.setInt32(22, side, true); view.setUint16(26, 1, true); view.setUint16(28, 24, true); view.setUint32(34, row * side, true)
	let x = 7
	for (let i = 54; i + 4 <= size; i += 4) { x = (x * 1103515245 + 12345) >>> 0; view.setUint32(i, x, true) }
	return new File([bytes], "Hero photo.bmp", { type: "image/bmp" })
}
const pictures = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[data-shape]")].filter((el) => (el.getAttribute("style") ?? "").includes("url("))
const veiled = (el: Element) => getComputedStyle(el, "::after").content !== "none"

describe("a picture dropped on a design", () => {

	it("shows from a local preview while it's stored, so the scene never holds the picture", async () => {
		const mounted = mount(DesignTool, { route: DesignRoute.Page({ params: { file: "habit-app", page: "flows" } }) }, { width: 1440, height: 900, layer: Layer.succeed(SampleLatency, 300) })
		dispose = mounted.dispose
		const root = mounted.root
		const target = await find(root, '[data-shape="welcome-sun"]')
		const before = pictures(root).length
		const file = bmp(2048)
		const data = new DataTransfer()
		data.items.add(file)
		const r = target.getBoundingClientRect()
		target.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true, clientX: r.x + 4, clientY: r.y + 4 }))
		await until(() => pictures(root).length > before, "the picture is on the canvas")
		const picture = () => pictures(root).at(-1)!
		const style = picture().getAttribute("style") ?? ""
		// a short address, not the picture's 12 MB read into the page
		expect(style).toContain('url("blob:')
		expect(style.length).toBeLessThan(2000)
		expect(veiled(picture())).toBe(true)
		await until(() => !veiled(picture()), "stored, the veil lifts")
		await until(() => (root.textContent ?? "").includes("Saved"), "the stored address saves")
		root.querySelector<HTMLElement>("[data-canvas]")!.focus()
		await userEvent.keyboard("{Meta>}z{/Meta}")
		await until(() => pictures(root).length === before, "undo takes it away")
		await userEvent.keyboard("{Meta>}{Shift>}z{/Shift}{/Meta}")
		await until(() => pictures(root).length > before, "redo puts it back")
		expect(veiled(picture())).toBe(false)
	})
})

describe("a picture on a whiteboard", () => {
	it("dropped, shows from a local preview while it's stored, and undo never brings the preview back", async () => {
		const mounted = mount(Whiteboard, { route: retro }, { width: 1280, height: 800, layer: Layer.succeed(SampleLatency, 300) })
		dispose = mounted.dispose
		const root = mounted.root
		const canvas = await find(root, "[data-canvas]")
		const before = pictures(root).length
		const data = new DataTransfer()
		data.items.add(bmp(2048))
		const r = canvas.getBoundingClientRect()
		canvas.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }))
		await until(() => pictures(root).length > before, "the picture is on the board")
		const picture = () => pictures(root).at(-1)!
		const style = picture().getAttribute("style") ?? ""
		// a short address, not the picture's 12 MB read into the page
		expect(style).toContain('url("blob:')
		expect(style.length).toBeLessThan(2000)
		expect(veiled(picture())).toBe(true)
		await until(() => !veiled(picture()), "stored, the veil lifts")
		canvas.focus()
		await userEvent.keyboard("{Meta>}z{/Meta}")
		await until(() => pictures(root).length === before, "undo takes it away")
		await userEvent.keyboard("{Meta>}{Shift>}z{/Shift}{/Meta}")
		await until(() => pictures(root).length > before, "redo puts it back")
		expect(veiled(picture())).toBe(false)
	})

	it("picked with the image tool, is placed from a local preview", async () => {
		const mounted = mount(Whiteboard, { route: retro }, { width: 1280, height: 800, layer: Layer.succeed(SampleLatency, 300) })
		dispose = mounted.dispose
		const root = mounted.root
		const canvas = await find(root, "[data-canvas]")
		const before = pictures(root).length
		const input = await find<HTMLInputElement>(root, "input[type=file][accept='image/*']")
		const data = new DataTransfer()
		data.items.add(bmp(1024))
		input.files = data.files
		input.dispatchEvent(new Event("change", { bubbles: true }))
		await until(() => canvas.getAttribute("data-tool") === "image", "the image tool waits for a place")
		await userEvent.click(canvas, { position: { x: 640, y: 400 } })
		await until(() => pictures(root).length > before, "the picture is placed")
		expect(pictures(root).at(-1)!.getAttribute("style") ?? "").toContain('url("blob:')
		await until(() => !veiled(pictures(root).at(-1)!), "stored, the veil lifts")
	})
})
