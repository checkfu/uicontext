import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { JacketReviews } from "../../www/src/examples/review-summary/demo.ts"
import { mount, until } from "./harness.ts"

// Review summary by real input: filter by a bar, page with Show more, and clear the filter.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

it("filters by a bar, shows more, and shows all again", async () => {
	const m = mount(JacketReviews, {}, { width: 900 })
	mounted.push(m)
	const items = () => m.root.querySelectorAll("li").length
	const text = () => m.root.textContent ?? ""
	await until(() => items() === 4, "a page of reviews")
	await userEvent.click(m.root.querySelector("button[aria-label^='Show more'], button[aria-controls]:not([aria-pressed])")!)
	await until(() => items() === 8, "Show more adds a page")
	const five = m.root.querySelector<HTMLButtonElement>("button[aria-label='5 stars: 4 reviews']")!
	await userEvent.click(five)
	await until(() => five.getAttribute("aria-pressed") === "true" && text().includes("4 reviews with 5 stars"), "a bar filters")
	expect([...m.root.querySelectorAll("li")].every((li) => li.textContent?.includes("5 of 5 stars"))).toBe(true)
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => b.textContent === "Show all")!)
	await until(() => five.getAttribute("aria-pressed") === "false" && items() === 4, "Show all clears it")
	five.focus()
	await userEvent.keyboard("{Enter}")
	await until(() => five.getAttribute("aria-pressed") === "true", "the keyboard presses a bar")
})
