import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { WorkspaceName } from "../../www/src/examples/inline-notice/demo.ts"
import { RecentOrders } from "../../www/src/examples/show-more/demo.ts"
import { Runs } from "../../www/src/examples/split-view/narrow.ts"
import { find, mount, until } from "./harness.ts"

// Split view, show more and inline notice by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const visible = (el: Element | null) => el !== null && getComputedStyle(el).display !== "none"

it("narrow, opens a row in place of the list and goes back with Back", async () => {
	const m = mount(Runs, {}, { width: 600 })
	mounted.push(m)
	const list = await find(m.root, "section[aria-label='Runs']")
	const detail = await find(m.root, "section[aria-label='Run log']")
	expect(visible(list)).toBe(true)
	expect(visible(detail)).toBe(false)
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Nightly invoice sync") === true)!)
	await until(() => visible(detail) && !visible(list), "the run's log replaces the list")
	const back = await find<HTMLButtonElement>(detail, "button")
	expect(back.textContent).toBe("Back to Runs")
	// the detail takes focus as it opens, so press Back itself rather than a key that could land elsewhere
	await userEvent.click(back)
	await until(() => visible(list) && !visible(detail), "Back shows the list again")
})

it("loads the next page once, however often it's pressed", async () => {
	const m = mount(RecentOrders, {}, { width: 600 })
	mounted.push(m)
	const button = await find<HTMLButtonElement>(m.root, "button")
	expect(button.textContent).toBe("Show 8 more")
	await userEvent.click(button)
	await until(() => button.getAttribute("aria-disabled") === "true", "the button waits")
	// a synchronous click, so it lands inside the 700ms the page takes
	button.click()
	await until(() => m.root.querySelectorAll("li").length === 16, "one page arrives")
	// once the button is ready again, the second click has had its chance to fetch
	await until(() => button.getAttribute("aria-disabled") !== "true", "the button is ready again")
	expect(m.root.querySelectorAll("li")).toHaveLength(16)
	expect(m.root.textContent).toContain("Showing 16 of 23 orders")
})

it("says how a save went in the field's live region", async () => {
	const m = mount(WorkspaceName, {}, { width: 600 })
	mounted.push(m)
	const notice = await find(m.root, "#workspace-name-notice")
	expect(notice.textContent).toBe("")
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => b.textContent === "Save while offline")!)
	await until(() => notice.getAttribute("role") === "alert" && notice.textContent?.includes("Couldn't save") === true, "the error is an alert")
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => b.textContent === "Save")!)
	await until(() => notice.getAttribute("role") === "status" && notice.textContent?.includes("Saved") === true, "success is a status")
})
