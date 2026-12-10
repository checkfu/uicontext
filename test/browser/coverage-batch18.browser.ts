import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { TicketTool } from "../../www/src/examples/schema-editor/demo.ts"
import { MoveAndShare } from "../../www/src/examples/tree-select/demo.ts"
import { find, mount, until } from "./harness.ts"

// Tree select and schema editor by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const button = (root: HTMLElement, text: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text)!

it("picks a folder from the tree, and ticks a branch of teams", async () => {
	const m = mount(MoveAndShare, {}, { width: 900 })
	mounted.push(m)
	const trigger = (label: string) => [...m.root.querySelectorAll<HTMLButtonElement>("button[popovertarget]")].find((b) => b.getAttribute("aria-labelledby")?.startsWith(label))!
	const folder = await find<HTMLButtonElement>(m.root, "button[popovertarget='folder-pop']")
	expect(folder.textContent).toContain("Design › Product › Checkout")
	await userEvent.click(trigger("folder"))
	const search = await find<HTMLInputElement>(m.root, "#folder-pop input[type=search]")
	await until(() => document.activeElement === search, "opening puts the cursor in the search")
	await userEvent.keyboard("pay")
	await until(() => m.root.querySelectorAll("#folder-pop [role=treeitem]").length === 3, "a search shows the match and the way to it")
	await userEvent.keyboard("{ArrowDown}")
	await userEvent.keyboard("{End}{Enter}")
	await until(() => folder.textContent?.includes("Engineering › Runbooks › Payments") === true, "Enter picks the row and the field shows its path")
	await until(() => !m.root.querySelector("#folder-pop")!.matches(":popover-open"), "picking one closes it")

	trigger("teams").click()
	await find<HTMLInputElement>(m.root, "#teams-pop input[type=search]")
	const row = (id: string) => m.root.querySelector<HTMLElement>(`#teams-${id}`)!
	await until(() => row("t-eng")?.getAttribute("aria-checked") === "mixed", "a parent with some ticked is mixed")
	await userEvent.click(row("t-sales"))
	await until(() => row("t-sales").getAttribute("aria-checked") === "true", "ticking a parent ticks it")
	await userEvent.click(row("t-sales").querySelector("span[aria-hidden]")!)
	await until(() => row("t-emea")?.getAttribute("aria-checked") === "true", "and everything under it")
	row("t-emea").focus()
	await userEvent.keyboard(" ")
	await until(() => row("t-sales").getAttribute("aria-checked") === "mixed", "unticking a child leaves its parent mixed")
	await userEvent.keyboard("{ArrowLeft}")
	await until(() => document.activeElement === row("t-sales"), "Left goes up to the parent")
	await userEvent.keyboard("{Escape}")
	await until(() => trigger("teams").textContent?.includes("Platform, Web") === true && trigger("teams").textContent?.includes("+1") === true, "the field names the fewest that cover the choice")
})

it("adds fields with Enter, nests them, moves them, and checks names", async () => {
	const m = mount(TicketTool, {}, { width: 1000 })
	mounted.push(m)
	const name = (n: string) => [...m.root.querySelectorAll<HTMLInputElement>("input[placeholder=name]")].find((i) => i.value === n)!
	await find(m.root, "input[placeholder=name]")
	await userEvent.click(name("title"))
	await userEvent.keyboard("{End}{Enter}")
	const names = () => [...m.root.querySelectorAll<HTMLInputElement>("input[placeholder=name]")].map((i) => i.value)
	await until(() => names()[1] === "" && document.activeElement === m.root.querySelectorAll("input[placeholder=name]")[1], "Enter adds the next field and moves to it")
	await userEvent.keyboard("due date")
	await until(() => m.root.textContent?.includes("Use letters, digits and _") === true && m.root.textContent?.includes("Not saved") === true, "a name code can't use is marked")
	await userEvent.keyboard("{Backspace}{Backspace}{Backspace}{Backspace}{Backspace}_at")
	await until(() => names()[1] === "due_at" && m.root.textContent?.includes("Saved 8 fields.") === true, "a good name clears it")
	await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}")
	await until(() => names()[0] === "due_at" && document.activeElement === name("due_at"), "Alt Up moves it up and keeps the focus")
	await userEvent.click(button(m.root, "Add a field to customer"))
	await userEvent.keyboard("email")
	await until(() => m.root.textContent?.includes("Another field here is called email.") === true, "a name used twice beside it is marked")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[aria-label='Remove email']")!)
	await userEvent.click(button(m.root, "JSON Schema"))
	await until(() => m.root.querySelector("pre")?.textContent?.includes("\"due_at\"") === true, "JSON Schema shows the fields as JSON")
})
