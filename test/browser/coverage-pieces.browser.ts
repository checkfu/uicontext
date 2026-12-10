import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { FileRows } from "../../www/src/examples/context-menu/demo.ts"
import { DeployRegions } from "../../www/src/examples/multi-select/regions.ts"
import { RepositoryFiles } from "../../www/src/examples/tree-view/demo.ts"
import { find, mount, until } from "./harness.ts"

// Multi-select, context menu and tree view by real input: keys and clicks, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const chips = (root: HTMLElement) => [...root.querySelectorAll("[role=group] [title]")].map((e) => e.textContent)

it("picks to the limit, says why one more is refused, and Escape keeps the picks", async () => {
	const m = mount(DeployRegions, {}, { width: 480 })
	mounted.push(m)
	const input = await find<HTMLInputElement>(m.root, "[role=combobox]")
	expect(chips(m.root)).toEqual(["us-east-1", "eu-central-1"])
	await userEvent.click(input)
	await userEvent.keyboard("dublin{Enter}")
	await until(() => chips(m.root).includes("eu-west-1"), "a match by description is picked")
	await userEvent.keyboard("tokyo{Enter}")
	await until(() => m.root.querySelector("[role=alert]")?.textContent === "You can pick 3 at most. Remove one first.", "the fourth is refused")
	expect(chips(m.root)).toHaveLength(3)
	// a closed list: Escape would clear the field's value; here it leaves every pick
	await userEvent.keyboard("{Escape}{Escape}")
	// Backspace lands after both Escapes, so the two picks it leaves show Escape took none
	await userEvent.keyboard("{Backspace}")
	await until(() => chips(m.root).length === 2, "Backspace removes the last pick")
	expect(chips(m.root)).toEqual(["us-east-1", "eu-central-1"])
})

it("opens on a right click with the row's entries and reports the row it was for", async () => {
	const m = mount(FileRows, {}, { width: 600 })
	mounted.push(m)
	const row = await find(m.root, "#roadmap")
	await userEvent.click(row, { button: "right" })
	const star = await find(document, "[role=menuitemcheckbox]")
	// Roadmap is starred, so its checkbox is ticked
	expect(star.getAttribute("aria-checked")).toBe("true")
	await userEvent.click(await find(document, "[data-menu-item=duplicate]"))
	await until(() => m.root.querySelector("p[role=status]")?.textContent === "Made a copy of “Roadmap 2027.key”.", "the pick names the row")
})

it("moves through the tree with the arrows and opens a folder with Right", async () => {
	const m = mount(RepositoryFiles, {}, { width: 400, height: 700 })
	mounted.push(m)
	const selected = await find(m.root, "[role=treeitem][tabindex='0']")
	expect(selected.textContent).toContain("invoice.ts")
	selected.focus()
	await userEvent.keyboard("{Home}")
	await until(() => document.activeElement?.textContent?.startsWith("src") === true, "Home goes to the first row")
	await userEvent.keyboard("{ArrowDown}")
	const app = document.activeElement as HTMLElement
	expect(app.getAttribute("aria-expanded")).toBe("false")
	await userEvent.keyboard("{ArrowRight}")
	await until(() => app.getAttribute("aria-expanded") === "true", "Right opens the folder")
	await userEvent.keyboard("{ArrowRight}")
	await until(() => document.activeElement?.textContent?.startsWith("routes.ts") === true, "Right again steps into it")
	await userEvent.keyboard("{Enter}")
	await until(() => m.root.textContent?.includes("src/app/routes.ts") === true, "Enter selects the file")
})
