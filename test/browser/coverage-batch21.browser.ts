import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { RadarChart } from "../../src/charts/Radar.ts"
import { HomewareCart } from "../../www/src/examples/cart/demo.ts"
import { Freelance } from "../../www/src/examples/time-tracker/demo.ts"
import { find, mount, until } from "./harness.ts"

// Radar chart, cart and time tracker by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const button = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text)!

it("reads a measure by key, hides a shape from the legend, and shows the table", async () => {
	const m = mount(RadarChart, {
		label: "Plans",
		max: 5,
		axes: [{ id: "price", label: "Value" }, { id: "storage", label: "Storage" }, { id: "support", label: "Support" }],
		series: [{ id: "team", label: "Team", values: { price: 4, storage: 4, support: 3 } }, { id: "scale", label: "Scale", values: { price: 2, storage: 5, support: 5 } }],
		locale: "en-US",
	}, { width: 800 })
	mounted.push(m)
	const plot = await find<HTMLElement>(m.root, "[aria-roledescription='radar chart']")
	plot.focus()
	await userEvent.keyboard("{ArrowRight}")
	const rows = () => [...m.root.querySelectorAll("li")].filter((li) => li.closest("ul[aria-label=Shapes]") === null).map((li) => li.textContent)
	await until(() => rows().join("|") === "Team4|Scale2", "the first measure, highest first")
	await userEvent.keyboard("{ArrowLeft}")
	await until(() => rows().join("|") === "Scale5|Team3", "Left goes round to the last")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("ul[aria-label=Shapes] button")!)
	await until(() => m.root.querySelectorAll("svg polygon").length === 4 + 1, "the legend hides a shape")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("ul[aria-label=Shapes] button[aria-pressed=true]")!)
	expect(m.root.querySelectorAll("svg polygon").length).toBe(5)
	await userEvent.click(button(m.root, "Show as table"))
	await until(() => m.root.querySelectorAll("table tbody tr").length === 3, "a row a measure")
})

it("steps to stock, takes a typed quantity, removes with Undo, applies a code, and gets free shipping", async () => {
	const m = mount(HomewareCart, {}, { width: 500 })
	mounted.push(m)
	const text = () => m.root.textContent ?? ""
	await until(() => text().includes("4 items"), "the cart counts its items")
	const groups = () => [...m.root.querySelectorAll<HTMLElement>("[role=group][aria-label^='Quantity of']")]
	const more = (i: number) => groups()[i]!.querySelector<HTMLButtonElement>("button[aria-label='One more']")!
	await userEvent.click(more(1))
	await userEvent.click(more(1))
	await until(() => text().includes("Only 3 left") && more(1).disabled, "the throw stops at its stock")
	const qty = groups()[0]!.querySelector<HTMLInputElement>("input")!
	await userEvent.clear(qty)
	await userEvent.type(qty, "5")
	await userEvent.keyboard("{Tab}")
	await until(() => text().includes("9 items"), "a typed quantity counts when you leave the box")
	await until(() => text().includes("Shipping is free."), "past the line, shipping is free")
	await userEvent.click(m.root.querySelectorAll<HTMLButtonElement>("button[aria-describedby]")[2]!)
	await until(() => text().includes("Removed Cedar and fig candle."), "Remove leaves a note")
	expect(document.activeElement?.textContent).toBe("Undo")
	await userEvent.keyboard("{Enter}")
	await until(() => groups().length === 3 && !text().includes("Removed"), "Undo puts it back")
	await userEvent.click(button(m.root, "Add a promo code"))
	await until(() => document.activeElement?.getAttribute("aria-label") === "Promo code", "the box takes focus")
	await userEvent.keyboard("nope{Enter}")
	await until(() => m.root.querySelector("[role=alert]")?.textContent?.includes("NOPE isn't a code") === true, "a bad code says why")
	await userEvent.keyboard("spring15{Enter}")
	await until(() => text().includes("Discount (SPRING15)") && text().includes("Code SPRING15"), "a good code applies")
	await userEvent.click(button(m.root, "Checkout"))
	await until(() => text().includes("Going to checkout…"), "checkout waits")
})

it("stops the timer, continues an entry, renames one and deletes one", async () => {
	const m = mount(Freelance, {}, { width: 800 })
	mounted.push(m)
	const timer = await find<HTMLElement>(m.root, "[role=timer]")
	const first = timer.textContent
	await until(() => timer.textContent !== first, "the running timer ticks")
	expect(timer.textContent).toMatch(/^0:2[3-4]:\d\d$/)
	await userEvent.click(button(m.root, "Stop"))
	await until(() => button(m.root, "Start") !== undefined && m.root.querySelector<HTMLInputElement>("input[aria-label='What are you working on?']")!.value === "", "Stop logs it and clears the box")
	expect(m.root.textContent).toContain("Checkout page review")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[aria-label='Continue Standup']")!)
	await until(() => m.root.querySelector<HTMLInputElement>("input[aria-label='What are you working on?']")!.value === "Standup" && button(m.root, "Stop") !== undefined, "Continue starts the same task again")
	await userEvent.click(button(m.root, "Sign-in flow fixes"))
	const rename = await find<HTMLInputElement>(m.root, "input[aria-label='Rename entry']")
	expect(document.activeElement).toBe(rename)
	await userEvent.clear(rename)
	await userEvent.type(rename, "Sign-in flow, second pass{Enter}")
	await until(() => button(m.root, "Sign-in flow, second pass") !== undefined && document.activeElement === button(m.root, "Sign-in flow, second pass"), "Enter renames and gives focus back")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[aria-label='Delete (no description)']")!)
	await until(() => !m.root.textContent!.includes("(no description)"), "the bin deletes it")
})
