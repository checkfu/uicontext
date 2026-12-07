import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { TeamBudgets } from "../../www/src/examples/tree-table/demo.ts"
import { DriveFiles } from "../../www/src/examples/tree-table/files.ts"
import { TreeTableWorstCase } from "../../www/src/examples/tree-table/worst-case.ts"
import { mount, until } from "./harness.ts"

// Tree table by real input: arrow through rows and cells, open and close, select, tick folders, and
// scroll focus through 5,000 rows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const focused = () => document.activeElement as HTMLElement | null
const rowOf = (el: Element | null) => el?.closest("[role=row]")

it("moves, opens, closes and selects from the keyboard", async () => {
	const m = mount(TeamBudgets, {}, { width: 800 })
	mounted.push(m)
	const text = () => m.root.textContent ?? ""
	await until(() => text().includes("Infrastructure"), "the open rows")
	await userEvent.click(m.root.querySelector("[role=rowheader]")!)
	await until(() => rowOf(focused())?.textContent?.includes("Engineering") === true, "a click focuses the row")
	await userEvent.keyboard("{ArrowLeft}")
	await until(() => !text().includes("Infrastructure"), "Left closes it")
	await userEvent.keyboard("{ArrowRight}")
	await until(() => text().includes("Infrastructure"), "Right opens it")
	await userEvent.keyboard("{ArrowDown}{ArrowDown}")
	await until(() => rowOf(focused())?.textContent?.includes("Infrastructure") === true, "Down moves")
	await userEvent.keyboard(" ")
	await until(() => text().includes("Infrastructure, run by Ana Souza"), "Space selects")
	await userEvent.keyboard("{ArrowRight}{ArrowRight}")
	await until(() => focused()?.getAttribute("role") === "gridcell" && focused()?.textContent === "$1,240,000", "Right steps along the cells")
	await userEvent.keyboard("{Home}{ArrowLeft}{ArrowLeft}")
	await until(() => focused()?.getAttribute("role") === "row" && focused()?.textContent?.startsWith("Platform") === true, "Left goes back to the row, then its parent")
	await userEvent.keyboard("s")
	await until(() => rowOf(focused())?.textContent?.startsWith("Security") === true, "typing jumps")
})

it("ticks a folder and what's in it, and loads a folder as it opens", async () => {
	const m = mount(DriveFiles, {}, { width: 800 })
	mounted.push(m)
	const text = () => m.root.textContent ?? ""
	await until(() => text().includes("Design"), "the folders")
	await userEvent.click(m.root.querySelector("[role=row][aria-expanded] [aria-hidden=true][class]")!)
	await until(() => text().includes("Loading…"), "a folder loads")
	await until(() => text().includes("Icons.fig"), "its files come")
	await userEvent.click(m.root.querySelector("[aria-label='Select Design']")!)
	await until(() => m.root.querySelector("[aria-label='Select Icons.fig']")?.getAttribute("aria-checked") === "true", "ticking a folder ticks its files")
	expect(text()).toContain("4 selected")
	await userEvent.click(m.root.querySelector("[aria-label='Select Icons.fig']")!)
	await until(() => m.root.querySelector("[aria-label='Select Design']")?.getAttribute("aria-checked") === "mixed", "a folder with some ticked is mixed")
})

it("keeps focus on the row through thousands, and reads right to left", async () => {
	const m = mount(TreeTableWorstCase, {}, { width: 360, height: 900 })
	mounted.push(m)
	await until(() => (m.root.textContent ?? "").includes("Fasteners"), "the rows")
	expect(m.root.querySelectorAll("[role=treegrid] tbody tr").length).toBeLessThan(200)
	const fasteners = [...m.root.querySelectorAll("[role=rowheader]")].find((c) => c.textContent === "Fasteners")!
	await userEvent.click(fasteners)
	await userEvent.keyboard("{End}")
	await until(() => rowOf(focused())?.textContent?.includes("#5000") === true, "End reaches the last of 5,000")
	const ar = m.root.querySelector("[dir=rtl] [role=row][aria-expanded=true]") as HTMLElement
	ar.focus()
	await userEvent.keyboard("{ArrowRight}")
	await until(() => m.root.querySelector("[dir=rtl] [role=row][aria-expanded]")?.getAttribute("aria-expanded") === "false", "in Arabic, Right closes")
})
