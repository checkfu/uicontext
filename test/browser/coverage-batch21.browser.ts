import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { RadarChart } from "../../src/charts/Radar.ts"
import { Freelance } from "../../www/src/examples/time-tracker/demo.ts"
import { find, mount, until } from "./harness.ts"

// Radar chart and time tracker by real input, asserting what the page shows.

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
