import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Shipping } from "../../www/src/examples/address-input/demo.ts"
import { Notifications } from "../../www/src/examples/notification-matrix/demo.ts"
import { KeyboardSettings } from "../../www/src/examples/shortcut-editor/demo.ts"
import { find, mount, until } from "./harness.ts"

// Address input, notification matrix and shortcut editor by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const button = (root: HTMLElement, text: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text)!

it("looks an address up, fills every field, and checks the postcode by country", async () => {
	const m = mount(Shipping, {}, { width: 900 })
	mounted.push(m)
	const line1 = await find<HTMLInputElement>(m.root, "input[role=combobox]")
	await userEvent.click(line1)
	await userEvent.keyboard("harbor")
	const option = await find<HTMLElement>(document.body, "[role=option]")
	expect(option.textContent).toContain("Harbor Street")
	await userEvent.click(option)
	const city = m.root.querySelector<HTMLInputElement>("#address-city")!
	await until(() => city.value === "Portland" && m.root.querySelector<HTMLSelectElement>("#address-region")!.value === "OR", "picking an address fills the city and the state")
	await until(() => m.root.textContent?.includes("Ready to ship.") === true, "a filled address is complete")
	await userEvent.selectOptions(m.root.querySelector<HTMLSelectElement>("#address-country")!, "GB")
	await until(() => m.root.querySelector("#address-region") === null && m.root.querySelector("label[for=address-postal]")?.textContent === "Postcode", "the United Kingdom has a postcode and no state")
	const postal = m.root.querySelector<HTMLInputElement>("#address-postal")!
	await userEvent.clear(postal)
	await userEvent.type(postal, "bs1 5db")
	await userEvent.tab()
	await until(() => postal.value === "BS1 5DB" && postal.getAttribute("aria-invalid") === null, "a postcode settles into capitals when left, and fits")
	await userEvent.clear(postal)
	await userEvent.type(postal, "12345")
	await userEvent.tab()
	await until(() => postal.getAttribute("aria-invalid") === "true" && m.root.textContent?.includes("It looks like SW1A 1AA") === true, "one that doesn't fit says what does")
})

it("ticks boxes, whole channels, and moves with the arrows", async () => {
	const m = mount(Notifications, {}, { width: 1000 })
	mounted.push(m)
	const box = (name: string) => [...m.root.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].find((b) => b.closest("label")?.textContent?.includes(name))!
	const status = await find<HTMLInputElement>(m.root, "input[type=checkbox][tabindex='0']")
	expect(box("Status changes by Email").checked).toBe(false)
	await userEvent.click(box("Status changes by Email"))
	await until(() => box("Status changes by Email").checked && m.root.textContent?.includes("Saved:") === true, "a box ticks and the app hears")
	box("Assigned to me by Inbox").focus()
	await userEvent.keyboard("{ArrowRight}{ArrowDown}")
	await until(() => document.activeElement === box("Mentioned by Email") && box("Mentioned by Email").tabIndex === 0, "the arrows move between boxes, and the tab stop follows")
	await userEvent.keyboard(" ")
	await until(() => !box("Mentioned by Email").checked, "Space ticks")
	const locked = box("New sign-in by Email")
	locked.click()
	await until(() => locked.checked, "a locked box stays on")
	const all = m.root.querySelector<HTMLElement>("[aria-label='Every event by Mobile']")!
	await userEvent.click(all)
	await until(() => box("Status changes by Mobile").checked && box("Project updates by Mobile").checked, "a channel's box turns the rest of it on")
	await userEvent.click(all)
	await until(() => !box("Assigned to me by Mobile").checked, "and then off")
	expect(status).toBeTruthy()
})

it("records keys, asks about a clash, refuses reserved keys, and resets", async () => {
	const m = mount(KeyboardSettings, {}, { width: 900 })
	mounted.push(m)
	const keys = (name: string) => [...m.root.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].find((b) => b.closest("tr")?.querySelector("th")?.textContent?.startsWith(name))!
	const back = await find<HTMLButtonElement>(m.root, "button[aria-pressed]")
	expect(back).toBeTruthy()
	await userEvent.click(keys("Back"))
	await until(() => keys("Back").getAttribute("aria-pressed") === "true", "pressing the keys button starts recording")
	await userEvent.keyboard("{Meta>}k{/Meta}")
	await until(() => m.root.querySelector("[role=alert]")?.textContent?.includes("is already Search") === true, "keys another command has ask first")
	await userEvent.click(button(m.root, "Use for Back"))
	await until(() => keys("Back").textContent?.includes("Command K") === true && keys("Search").textContent?.includes("no shortcut") === true, "taking them leaves the other without")
	await userEvent.click(keys("Open settings"))
	await userEvent.keyboard("{Meta>}w{/Meta}")
	await until(() => m.root.querySelector("[role=alert]")?.textContent?.includes("The browser keeps") === true, "reserved keys are refused")
	await userEvent.click(button(m.root, "OK"))
	await userEvent.click(keys("Go to inbox"))
	await userEvent.keyboard("{Backspace}")
	await until(() => keys("Go to inbox").textContent?.includes("no shortcut") === true, "Backspace takes a shortcut away")
	await userEvent.click(keys("Add a label"))
	await userEvent.keyboard("{Escape}")
	await until(() => keys("Add a label").getAttribute("aria-pressed") === "false", "Escape stops recording")
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Reset all"))!)
	await until(() => keys("Search").textContent?.includes("Command K") === true && m.root.textContent?.includes("back to its default") === true, "Reset all puts every default back")
	const search = m.root.querySelector<HTMLInputElement>("input[type=search]")!
	await userEvent.type(search, "⌘,")
	await until(() => m.root.querySelectorAll("tbody tr th[scope=row]").length === 1, "search finds a command by its keys")
})
