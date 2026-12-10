import { afterEach, expect, it } from "vitest"
import { page } from "vitest/browser"
import { HiddenColumnsBoard } from "../../www/src/examples/board/hidden-columns.ts"
import { find, mount, until } from "./harness.ts"

// A board's columns: the ⋯ menu hides one, the rail after the last column shows it again with its
// count, and the menu's Sort by orders the cards.

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

const headings = (root: HTMLElement) => [...root.querySelectorAll("[data-board] > section h3")].map((h) => h.textContent)
const rail = () => document.querySelector<HTMLElement>("aside")

it("hides a column from its menu and shows it again from the rail", async () => {
	const mounted = mount(HiddenColumnsBoard, {}, { width: 1400, height: 520 })
	dispose = mounted.dispose
	await find(mounted.root, "[data-board]")
	expect(headings(mounted.root)).not.toContain("Done")
	expect(rail()?.textContent).toContain("Hidden columns")
	await page.getByRole("button", { name: /^Show Done, \d+ cards?$/u }).click()
	await until(() => headings(mounted.root).includes("Done") && rail() === null, "Done comes back and the rail goes")
	await page.getByRole("button", { name: "In Review options" }).click()
	await page.getByRole("menuitem", { name: "Hide column" }).click()
	await until(() => !headings(mounted.root).includes("In Review"), "the column hides")
	expect(rail()?.textContent).toContain("In Review")
})

it("folds a column and sorts the cards from the menu", async () => {
	const mounted = mount(HiddenColumnsBoard, {}, { width: 1400, height: 520 })
	dispose = mounted.dispose
	await find(mounted.root, "[data-board]")
	await page.getByRole("button", { name: "Todo options" }).click()
	await page.getByRole("menuitem", { name: "Collapse column" }).click()
	await until(() => mounted.root.querySelector("button[aria-expanded=false][aria-label^='Show Todo']") !== null, "the column folds to a strip")
	await page.getByRole("button", { name: "In Progress options" }).click()
	await page.getByRole("menuitem", { name: "Sort by" }).click()
	const before = [...mounted.root.querySelectorAll("[data-card]")].map((c) => c.getAttribute("aria-label")).join("|")
	await page.getByRole("menuitemradio", { name: "Estimate" }).click()
	await until(() => [...mounted.root.querySelectorAll("[data-card]")].map((c) => c.getAttribute("aria-label")).join("|") !== before, "the cards take the new order")
})
