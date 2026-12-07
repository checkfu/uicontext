import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { ShopGrid } from "../../www/src/examples/product-card/demo.ts"
import { mount, until } from "./harness.ts"

// Product card by real input: Add and Quick view from the card, and a touch-sized target.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

it("adds and opens a quick view from the card", async () => {
	const m = mount(ShopGrid, {}, { width: 900 })
	mounted.push(m)
	const text = () => m.root.textContent ?? ""
	await until(() => text().includes("Storm Shell Jacket"), "the cards")
	const add = m.root.querySelector<HTMLButtonElement>("button[aria-label='Add Stoneware Mug to cart']")!
	add.focus()
	await userEvent.keyboard("{Enter}")
	await until(() => text().includes("In your cart: 1 item"), "Enter on Add adds it")
	await userEvent.click(m.root.querySelector("button[aria-label='Quick view: Pleated Table Lamp']")!)
	await until(() => text().includes("Quick view: Pleated Table Lamp"), "Quick view opens")
	expect(m.root.querySelector("button[aria-label='Add Waxed Canvas Tote to cart']")).toBeNull()
	const box = add.getBoundingClientRect()
	expect(box.height).toBeGreaterThanOrEqual(32)
})
