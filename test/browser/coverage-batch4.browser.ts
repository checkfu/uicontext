import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { JobTitle } from "../../www/src/examples/autocomplete/demo.ts"
import { WebhookRegions } from "../../www/src/examples/checkbox-group/regions.ts"
import { ProjectHeader } from "../../www/src/examples/inline-edit/demo.ts"
import { QuarterPriorities } from "../../www/src/examples/sortable-list/demo.ts"
import { find, mount, until } from "./harness.ts"

// Sortable list, inline edit, autocomplete and checkbox group by real input: keys and clicks, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const rows = (root: ParentNode) => [...root.querySelectorAll("li button[aria-label^='Move ']")].map((b) => b.getAttribute("aria-label")!.slice(5))

it("picks a row up with Space, moves it down twice and drops it", async () => {
	const m = mount(QuarterPriorities, {}, { width: 600 })
	mounted.push(m)
	const grip = await find(m.root, "button[aria-label='Move SAML single sign-on']")
	grip.focus()
	await userEvent.keyboard(" ")
	await userEvent.keyboard("{ArrowDown}")
	await userEvent.keyboard("{ArrowDown}")
	await userEvent.keyboard(" ")
	await until(() => rows(m.root)[2] === "SAML single sign-on", "it lands third")
	expect(rows(m.root).slice(0, 2)).toEqual(["Usage-based billing", "Offline mode on mobile"])
})

it("puts a row back with Escape", async () => {
	const m = mount(QuarterPriorities, {}, { width: 600 })
	mounted.push(m)
	const grip = await find(m.root, "button[aria-label='Move Audit log export']")
	grip.focus()
	await userEvent.keyboard(" ")
	await userEvent.keyboard("{ArrowUp}")
	await userEvent.keyboard("{Escape}")
	await until(() => rows(m.root)[3] === "Audit log export", "Escape puts it back")
})

it("renames with Enter, and Escape puts the old name back", async () => {
	const m = mount(ProjectHeader, {}, { width: 600 })
	mounted.push(m)
	await userEvent.click(await find(m.root, "button[aria-label$=', edit project name']"))
	const input = await find<HTMLInputElement>(m.root, "input[aria-label='Project name']")
	await until(() => document.activeElement === input && input.selectionEnd === input.value.length && input.selectionStart === 0, "the input takes focus with its text selected")
	await userEvent.keyboard("Checkout v2{Enter}")
	const text = await find(m.root, "button[aria-label='Checkout v2, edit project name']")
	await until(() => document.activeElement === text, "focus goes back to the text")
	await userEvent.keyboard("{Enter}")
	await find(m.root, "input[aria-label='Project name']")
	await userEvent.keyboard("Nope{Escape}")
	await find(m.root, "button[aria-label='Checkout v2, edit project name']")
	expect(m.root.querySelector("[role=status]:not(:empty)")?.textContent).toBe("Saved once.")
})

it("suggests as you type and fills in the one picked with the keys", async () => {
	const m = mount(JobTitle, {}, { width: 600 })
	mounted.push(m)
	const input = await find<HTMLInputElement>(m.root, "input")
	await userEvent.type(input, "data")
	const options = () => [...document.querySelectorAll("[role=option]")].map((o) => o.textContent)
	await until(() => options().length === 2, "two suggestions show")
	expect(options()).toEqual(["Data analyst", "Data scientist"])
	await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}")
	await until(() => input.value === "Data scientist", "Enter fills in the second")
	await userEvent.type(input, " lead")
	expect(input.value).toBe("Data scientist lead")
})

it("says at least one is needed after a try, and turns the rest off at three", async () => {
	const m = mount(WebhookRegions, {}, { width: 600 })
	mounted.push(m)
	await userEvent.click(await find(m.root, "button[type=submit]"))
	expect((await find(m.root, "[role=alert]")).textContent).toBe("Choose at least 1.")
	const label = (text: string) => [...m.root.querySelectorAll("label")].find((l) => l.textContent?.startsWith(text))!
	for (const region of ["us-east-1", "eu-west-1", "ap-southeast-1"]) await userEvent.click(label(region))
	await until(() => m.root.querySelector("[role=alert]") === null, "the error goes once one is on")
	await until(() => label("eu-north-1").hasAttribute("data-disabled"), "a fourth is off")
	expect(label("us-east-1").hasAttribute("data-disabled")).toBe(false)
})
