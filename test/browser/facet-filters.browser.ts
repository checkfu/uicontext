import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { ShopShelf } from "../../www/src/examples/facet-filters/demo.ts"
import { mount, until } from "./harness.ts"

// Facet filters by real input: tick, search, Show more, fold, and remove chips.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

it("ticks, searches, shows more, folds and clears", async () => {
	const m = mount(ShopShelf, {}, { width: 900 })
	mounted.push(m)
	const text = () => m.root.textContent ?? ""
	const box = (label: string) => [...m.root.querySelectorAll<HTMLLabelElement>("label")].find((l) => l.textContent === label)?.querySelector("button")
	await until(() => text().includes("Showing 8 of 22"), "the shelf starts on Kitchen")
	await userEvent.click(box("Living")!)
	await until(() => text().includes("Showing 15 of 22"), "ticking Living adds its products")
	const search = m.root.querySelector<HTMLInputElement>("input[type=search]")!
	await userEvent.type(search, "co")
	await until(() => box("Copper") !== undefined && box("Charcoal") !== undefined && box("Oat") === undefined, "search narrows the colors")
	await userEvent.clear(search)
	await userEvent.type(search, "zz")
	await until(() => text().includes("No matches"), "nothing matches")
	await userEvent.clear(search)
	const more = [...m.root.querySelectorAll<HTMLButtonElement>("button")].find((b) => /^Show \d+ more$/u.test(b.textContent ?? ""))!
	await userEvent.click(more)
	await until(() => box("Walnut") !== undefined, "Show more reveals the rest")
	const category = [...m.root.querySelectorAll<HTMLButtonElement>("button[aria-expanded]")].find((b) => b.getAttribute("aria-label") === "Category, 2 selected")!
	await userEvent.click(category)
	await until(() => category.getAttribute("aria-expanded") === "false" && box("Living")?.checkVisibility() !== true, "the heading folds its facet")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[aria-label='Remove filter: Kitchen']")!)
	await until(() => text().includes("Showing 7 of 22"), "a chip removes its filter")
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => b.textContent === "Clear all")!)
	await until(() => text().includes("Showing 22 of 22"), "Clear all shows everything")
	expect(m.root.querySelector("[aria-label='Active filters']")).toBeNull()
})
