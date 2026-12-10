import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { RolePermissions } from "../../www/src/examples/transfer-list/demo.ts"
import { ReportColumns } from "../../www/src/examples/transfer-list/columns.ts"
import { mount, until } from "./harness.ts"

// Transfer list by real input: tick and move with the pointer, then the keyboard alone.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const names = (root: HTMLElement, side: string) => [...root.querySelectorAll(`#${side} [role=option] [title]`)].map((o) => o.textContent)

it("ticks with the pointer and moves across, then moves back by keyboard", async () => {
	const m = mount(RolePermissions, {}, { width: 900 })
	mounted.push(m)
	const text = () => m.root.textContent ?? ""
	await until(() => text().includes("Editors can do 2 of 12"), "the role")
	const option = (label: string) => [...m.root.querySelectorAll<HTMLElement>("[role=option]")].find((o) => o.textContent?.startsWith(label))!
	const move = m.root.querySelector<HTMLButtonElement>("button[aria-label='Move ticked to Granted to Editors']")!
	expect(move.disabled).toBe(true)
	await userEvent.click(option("Edit issues"))
	await userEvent.click(option("Audit log"))
	expect(option("Audit log").getAttribute("aria-selected")).toBe("true")
	await until(() => !move.disabled, "something to move")
	await userEvent.click(move)
	await until(() => text().includes("Editors can do 4 of 12"), "two moved")
	expect(names(m.root, "role-chosen-list")).toEqual(["View issues", "View projects", "Edit issues", "Audit log"])
	expect(text()).toContain("Moved 2 items to Granted to Editors.")

	// keyboard: Space ticks, Shift+Down ticks on, Enter moves them back
	option("View issues").focus()
	await userEvent.keyboard(" ")
	await userEvent.keyboard("{Shift>}{ArrowDown}{/Shift}")
	await until(() => m.root.querySelectorAll("#role-chosen-list [aria-selected=true]").length === 2, "two ticked")
	await userEvent.keyboard("{Enter}")
	await until(() => text().includes("Editors can do 2 of 12"), "Enter moves them back")
	expect(document.activeElement?.getAttribute("role")).toBe("option")
	expect(document.activeElement?.textContent).toContain("Edit issues")

	// the search narrows a list, and Move all moves only what it shows
	await userEvent.type(m.root.querySelector<HTMLInputElement>("input[aria-label='Search Available']")!, "billing")
	await until(() => names(m.root, "role-available-list").length === 2, "two match")
	await userEvent.click(m.root.querySelector("button[aria-label='Move all to Granted to Editors']")!)
	await until(() => text().includes("Editors can do 4 of 12"), "only the matches moved")
})

it("double-click moves one, and an item that can't move stays", async () => {
	const m = mount(ReportColumns, {}, { width: 900 })
	mounted.push(m)
	const text = () => m.root.textContent ?? ""
	await until(() => text().includes("Columns: Order · Date · Total"), "the report")
	const option = (label: string) => [...m.root.querySelectorAll<HTMLElement>("[role=option]")].find((o) => o.textContent === label)!
	await userEvent.dblClick(option("Status"))
	await until(() => text().includes("Columns: Order · Date · Total · Status"), "Status joins the end")
	// the pointer won't act on an aria-disabled item, so send the event itself
	option("Order").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))
	// Status goes back after that double-click is handled, so Order still leading shows it stayed
	await userEvent.dblClick(option("Status"))
	await until(() => text().includes("Columns: Order · Date · Total") && !text().includes("Total · Status"), "Status goes back, and Order stays")
	expect(option("Order").getAttribute("aria-disabled")).toBe("true")
})
