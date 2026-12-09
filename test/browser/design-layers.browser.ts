import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { DesignTool } from "../../src/templates/design-tool/App.ts"
import { DesignRoute } from "../../src/templates/design-tool/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { find, mount, until } from "./harness.ts"

// The layers panel beside the design canvas: picking a layer there leaves the camera alone when the
// layer is in view, and the canvas's keys keep working with a row focused.

let dispose = async () => {}
afterEach(() => dispose())

const open = async () => {
	const mounted = mount(DesignTool, { route: DesignRoute.Page({ params: { file: "habit-app", page: "flows" } }) }, { width: 1440, height: 900, layer: Layer.succeed(SampleLatency, 0) })
	dispose = mounted.dispose
	await find(mounted.root, '[data-shape="welcome-sun"]')
	await userEvent.click(page.getByRole("button", { name: "Open Onboarding / 1 Welcome" }))
	return mounted.root
}
const zoom = (root: HTMLElement) => /\d+%/u.exec(root.querySelector("[data-canvas]")?.textContent ?? "")?.[0]
const rows = (root: HTMLElement) => root.querySelectorAll("[role=treeitem]").length

describe("design tool layers panel", () => {
	it("selects a layer in view without moving the camera", async () => {
		const root = await open()
		const before = zoom(root)
		const sun = root.querySelector('[data-shape="welcome-sun"]')!.getBoundingClientRect()
		await userEvent.click(page.getByRole("treeitem", { name: /Sun/u }).first())
		await until(() => root.querySelector("[data-canvas] [role=status]")?.textContent === "Sun selected", "the sun is selected")
		await new Promise((resolve) => setTimeout(resolve, 300))
		expect(zoom(root)).toBe(before)
		expect(root.querySelector('[data-shape="welcome-sun"]')!.getBoundingClientRect().left).toBeCloseTo(sun.left, 0)
	})

	it("takes the canvas's keys with a row focused: duplicate, then undo", async () => {
		const root = await open()
		await userEvent.click(page.getByRole("treeitem", { name: /Sun/u }).first())
		const before = rows(root)
		await userEvent.keyboard("{Meta>}d{/Meta}")
		await until(() => rows(root) === before + 1, "the copy shows in the list")
		await userEvent.keyboard("{Meta>}z{/Meta}")
		await until(() => rows(root) === before, "undo takes it away")
	})

	it("opens the layers on a phone, where the file is view only", async () => {
		const mounted = mount(DesignTool, { route: DesignRoute.Page({ params: { file: "habit-app", page: "flows" } }) }, { width: 390, height: 780, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		await find(mounted.root, '[data-shape="welcome-sun"]')
		await userEvent.click(page.getByRole("button", { name: "Layers", exact: true }))
		await userEvent.click(page.getByRole("button", { name: "Open Onboarding / 1 Welcome" }))
		await userEvent.click(page.getByRole("treeitem", { name: /Sun/u }).first())
		await until(() => mounted.root.querySelector("[data-canvas] [role=status]")?.textContent === "Sun selected", "the sun is selected")
	})

	it("pastes its own copy, not older text, when the system clipboard refused the copy", async () => {
		const clipboard = navigator.clipboard as unknown as Record<string, unknown>
		const saved = { write: clipboard["write"], writeText: clipboard["writeText"] }
		const refuse = () => Promise.reject(new Error("refused"))
		Object.defineProperty(clipboard, "write", { value: refuse, configurable: true })
		Object.defineProperty(clipboard, "writeText", { value: refuse, configurable: true })
		try {
			const root = await open()
			await userEvent.click(page.getByRole("treeitem", { name: /Sun/u }).first())
			const before = rows(root)
			await userEvent.keyboard("{Meta>}c{/Meta}")
			await userEvent.keyboard("{Meta>}v{/Meta}")
			const data = new DataTransfer()
			data.setData("text/plain", "older text")
			document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }))
			await until(() => rows(root) === before + 1, "the copy shows in the list")
			expect(root.textContent).not.toContain("older text")
			expect(page.getByRole("treeitem", { name: /Sun/u }).all()).toHaveLength(2)
		} finally {
			Object.defineProperty(clipboard, "write", { value: saved.write, configurable: true })
			Object.defineProperty(clipboard, "writeText", { value: saved.writeText, configurable: true })
		}
	})

	it("names a new text layer by what it says, until it's renamed", async () => {
		const root = await open()
		await userEvent.keyboard("t")
		await userEvent.click(root.querySelector('[data-shape="welcome-sun"]')!)
		await userEvent.keyboard("Hello habits{Escape}")
		await until(() => [...root.querySelectorAll("[role=treeitem]")].some((r) => r.textContent?.includes("Hello habits")), "the layer is named by its text")
	})

	it("keeps the rows a selection opened open after it's cleared", async () => {
		const mounted = mount(DesignTool, { route: DesignRoute.Page({ params: { file: "habit-app", page: "flows" } }) }, { width: 1440, height: 900, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		await userEvent.click(await find(root, '[data-shape="welcome-sun"]'))
		await until(() => root.querySelector("[data-canvas] [role=status]")?.textContent === "Sun selected", "the sun is selected")
		const sunRow = () => [...root.querySelectorAll("[role=treeitem]")].some((r) => /Sun/u.test(r.textContent ?? ""))
		await until(sunRow, "the sun's row shows")
		await userEvent.keyboard("{Escape}")
		await until(() => root.querySelector("[data-canvas] [role=status]")?.textContent !== "Sun selected", "the selection clears")
		await new Promise((resolve) => setTimeout(resolve, 200))
		expect(sunRow()).toBe(true)
	})
})
