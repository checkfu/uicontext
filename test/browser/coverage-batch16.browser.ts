import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { PayingCustomers } from "../../www/src/examples/cohort-table/demo.ts"
import { Company } from "../../www/src/examples/org-chart/demo.ts"
import { MyWeek } from "../../www/src/examples/timesheet/demo.ts"
import { find, mount, until } from "./harness.ts"

// Timesheet, org chart and cohort table by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const button = (root: HTMLElement, text: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text)!

it("reads typed hours, moves down with Enter, and submits the week", async () => {
	const m = mount(MyWeek, {}, { width: 1200 })
	mounted.push(m)
	const sat = await find<HTMLInputElement>(m.root, "input[aria-label='Website rebuild, Saturday 7 March']")
	const total = () => m.root.querySelector("tfoot")!.textContent ?? ""
	expect(total()).toContain("34:15")
	await userEvent.click(sat)
	await userEvent.keyboard("1h 30m{Enter}")
	const next = m.root.querySelector<HTMLInputElement>("input[aria-label='Accessibility audit, Saturday 7 March']")!
	await until(() => total().includes("35:45") && document.activeElement === next, "1h 30m counts, and Enter moves down a row")
	await until(() => sat.value === "1:30", "the field shows it as a clock once left")
	await userEvent.keyboard("lunch")
	await until(() => next.getAttribute("aria-invalid") === "true" && button(m.root, "Submit week").disabled, "text that isn't hours is marked and holds Submit")
	await userEvent.keyboard("{Escape}")
	await until(() => next.value === "" && !button(m.root, "Submit week").disabled, "Escape puts it back")
	await userEvent.click(button(m.root, "Copy last week"))
	await until(() => m.root.querySelector("input[aria-label='Hiring, Monday 2 March']") !== null && button(m.root, "Copy last week").disabled, "last week's missing project is added, once")
	await userEvent.selectOptions(m.root.querySelector<HTMLSelectElement>("select[aria-label='Add a project']")!, "app")
	const app = await find<HTMLInputElement>(m.root, "input[aria-label='Ordering app, Monday 2 March']")
	await until(() => document.activeElement === app, "a new project's first day takes the focus")
	await userEvent.click(button(m.root, "Submit week"))
	await until(() => m.root.textContent?.includes("Submitted 35:45 for approval.") === true, "Submit week asks the app")
})

it("walks the chart as a tree and finds people", async () => {
	const m = mount(Company, {}, { width: 1200 })
	mounted.push(m)
	const top = await find<HTMLElement>(m.root, "[role=treeitem][aria-level='1']")
	const focused = () => document.activeElement?.querySelector("[id$=-name]")?.textContent ?? ""
	top.focus()
	await userEvent.keyboard("{ArrowDown}")
	await until(() => focused() === "Tomasz Wieczorek", "Down goes to the next card shown")
	expect(document.activeElement?.getAttribute("aria-expanded")).toBe("false")
	await userEvent.keyboard("{ArrowRight}")
	await until(() => document.activeElement?.getAttribute("aria-expanded") === "true" && m.root.textContent?.includes("Kenji Arai") === true, "Right opens the card")
	await userEvent.keyboard("{ArrowRight}")
	await until(() => focused() === "Kenji Arai", "Right again goes to the first report")
	await userEvent.keyboard("{ArrowLeft}")
	await until(() => focused() === "Tomasz Wieczorek", "Left goes to the manager")
	await userEvent.keyboard("l")
	await until(() => focused() === "Lucía Ferrer", "a letter jumps to the next name")
	await userEvent.keyboard("{Enter}")
	await until(() => m.root.textContent?.includes("Opened Lucía Ferrer.") === true, "Enter opens the person")
	const search = m.root.querySelector<HTMLInputElement>("input[type=search]")!
	await userEvent.click(search)
	await userEvent.keyboard("engineer")
	await until(() => m.root.textContent?.includes("Jonas Brandt") === true && m.root.textContent.includes("1 of 8 matches"), "search opens the way to every match")
	await userEvent.keyboard("{Enter}")
	await until(() => m.root.textContent?.includes("2 of 8 matches") === true, "Enter steps to the next match")
	await userEvent.click(button(m.root, "Close all"))
	await until(() => m.root.querySelectorAll("[role=treeitem]").length === 1, "Close all leaves the top")
})

it("moves through the grid and reads each cell", async () => {
	const m = mount(PayingCustomers, {}, { width: 1100 })
	mounted.push(m)
	const first = await find<HTMLElement>(m.root, "[role=gridcell][tabindex='0']")
	const detail = () => m.root.querySelector("[aria-live=polite]")?.textContent ?? ""
	first.focus()
	await userEvent.keyboard("{ArrowRight}{ArrowDown}")
	await until(() => detail() === "Nov 2025, month 1: 707 of 1,105 customers (64%)", "arrows move and the line reads the cell")
	await userEvent.keyboard("{Control>}{End}{/Control}")
	await until(() => detail().startsWith("Average, month 6: 40%"), "Ctrl+End goes to the last average")
	await userEvent.click(button(m.root, "Customers"))
	await until(() => m.root.querySelector("tbody tr")!.textContent!.includes("818"), "Customers shows people, not shares")
	m.root.querySelector<HTMLElement>("[role=gridcell][tabindex='0']")!.focus()
	await userEvent.keyboard("{Control>}{Home}{/Control}{ArrowDown}{Enter}")
	await until(() => m.root.textContent?.includes("Opening the Nov 2025 customers still paying in month 0.") === true, "Enter opens the cell")
})
