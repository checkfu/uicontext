import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { only } from "../../src/Emit.ts"
import { FileBrowser } from "../../src/FileBrowser.ts"
import { TeamDrive } from "../../www/src/examples/file-browser/demo.ts"
import { WeeklyReport } from "../../www/src/examples/recurrence-editor/demo.ts"
import { CreateCustomer } from "../../www/src/examples/request-builder/demo.ts"
import { find, mount, spokenName, until } from "./harness.ts"

// Request builder, file browser and recurrence editor by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const button = (root: HTMLElement, text: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => spokenName(b) === text || b.textContent?.trim() === text)!

it("keeps params and the URL in step, and sends with Ctrl+Enter", async () => {
	const m = mount(CreateCustomer, {}, { width: 1000 })
	mounted.push(m)
	const url = await find<HTMLInputElement>(m.root, "input[aria-label=URL]")
	await userEvent.click(m.root.querySelector<HTMLElement>("[role=tab][id$=tab-params]")!)
	await until(() => m.root.querySelector("[aria-label='Value, expand']") !== null, "the URL's param shows as a row")
	await userEvent.click(url)
	await userEvent.keyboard("{End}&limit=5")
	await until(() => m.root.querySelector<HTMLInputElement>("[aria-label='Value, limit']")?.value === "5", "typing in the URL adds a row")
	await userEvent.click(m.root.querySelector<HTMLInputElement>("[aria-label='Send expand']")!)
	await until(() => url.value === "{{baseUrl}}/customers?limit=5", "unticking a row takes it out of the URL")
	// the request tabs move with arrows
	m.root.querySelector<HTMLElement>("[role=tab][aria-selected=true]")!.focus()
	await userEvent.keyboard("{ArrowRight}")
	await until(() => m.root.querySelector("[role=tab][aria-selected=true]")?.id.endsWith("tab-headers") === true, "an arrow moves to Headers")
	await userEvent.keyboard("{ArrowRight}")
	await until(() => m.root.querySelector("[role=tab][aria-selected=true]")?.id.endsWith("tab-body") === true && document.activeElement?.id.endsWith("tab-body") === true, "a second arrow moves to Body, and focus follows")
	await userEvent.keyboard("{ArrowLeft}")
	await until(() => document.activeElement?.id.endsWith("tab-headers") === true, "and back to Headers")
	await userEvent.click(m.root.querySelector<HTMLInputElement>("[aria-label='Send Authorization']")!)
	await userEvent.click(url)
	await userEvent.keyboard("{Control>}{Enter}{/Control}")
	await until(() => m.root.textContent?.includes("401 Unauthorized") === true, "Ctrl+Enter sends, and the response shows")
	await userEvent.click(m.root.querySelector<HTMLInputElement>("[aria-label='Send Authorization']")!)
	await userEvent.click(button(m.root, "Send"))
	await until(() => m.root.textContent?.includes("201 Created") === true && m.root.textContent.includes("\"name\": \"Harbor Street Bakery\""), "Send again creates the customer")
})

it("walks folders, selects a range, renames and moves", async () => {
	const m = mount(TeamDrive, {}, { width: 1000 })
	mounted.push(m)
	const list = await find<HTMLElement>(m.root, "[role=listbox]")
	list.focus()
	await userEvent.keyboard("f")
	await until(() => m.root.querySelector("[role=option][aria-selected=true]")?.textContent?.includes("Finance") === true, "a letter jumps to the name")
	await userEvent.keyboard("{Enter}")
	await until(() => m.root.querySelector("[aria-current=page]")?.textContent === "Finance", "Enter opens the folder")
	m.root.querySelector<HTMLElement>("[role=listbox]")!.focus()
	await userEvent.keyboard("{ArrowDown}{ArrowDown}{Shift>}{ArrowDown}{/Shift}")
	await until(() => m.root.querySelectorAll("[role=option][aria-selected=true]").length === 2 && m.root.textContent?.includes("2 of 4 items selected") === true, "Shift and an arrow takes in a range")
	await userEvent.keyboard("{ArrowUp}{F2}")
	const draft = await find<HTMLInputElement>(m.root, "input[aria-label^=Rename]")
	await until(() => document.activeElement === draft, "F2 opens the name")
	await userEvent.clear(draft)
	await userEvent.keyboard("Budget 2027.xlsx{Enter}")
	await until(() => m.root.textContent?.includes("Renamed to Budget 2027.xlsx") === true, "Enter renames")
	const option = [...m.root.querySelectorAll<HTMLElement>("[role=option]")].find((o) => o.textContent?.includes("Budget 2027"))!
	await userEvent.click(option)
	await userEvent.selectOptions(m.root.querySelector<HTMLSelectElement>("select[aria-label='Move to']")!, "Finance / Q1 close")
	await until(() => m.root.textContent?.includes("Moved Budget 2027.xlsx to Q1 close") === true && !m.root.querySelector("[role=listbox]")!.textContent!.includes("Budget 2027"), "Move to moves it")
	m.root.querySelector<HTMLElement>("[role=listbox]")!.focus()
	await userEvent.keyboard("{Backspace}")
	await until(() => m.root.querySelector("[aria-current=page]")?.textContent === "Team drive" && m.root.querySelector("[role=option][aria-selected=true]")?.textContent?.includes("Finance") === true, "Backspace goes up, with the folder picked")
})

it("keeps keys typed while renaming in the field", async () => {
	const m = mount(TeamDrive, {}, { width: 1000 })
	mounted.push(m)
	const list = await find<HTMLElement>(m.root, "[role=listbox]")
	list.focus()
	await userEvent.keyboard("f{Enter}")
	await until(() => m.root.querySelector("[aria-current=page]")?.textContent === "Finance", "Enter opens the folder")
	m.root.querySelector<HTMLElement>("[role=listbox]")!.focus()
	await userEvent.keyboard("{ArrowDown}{ArrowDown}{F2}")
	const draft = await find<HTMLInputElement>(m.root, "input[aria-label^=Rename]")
	await until(() => document.activeElement === draft, "F2 opens the name")
	await userEvent.keyboard("{End}{Backspace}x")
	await until(() => draft.isConnected && document.activeElement === draft && draft.value.endsWith("x"), "Backspace and a letter edit the name")
	expect(m.root.querySelector("[aria-current=page]")?.textContent).toBe("Finance")
})

it("marks the folder dragged over, and moves onto it", async () => {
	const m = mount(TeamDrive, {}, { width: 1000 })
	mounted.push(m)
	await find<HTMLElement>(m.root, "[role=listbox]")
	const row = (name: string) => [...m.root.querySelectorAll<HTMLElement>("[role=option]")].find((o) => o.textContent?.includes(name))!
	const data = new DataTransfer()
	const fire = (el: Element, type: string) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }))
	fire(row("Read me first.txt"), "dragstart")
	fire(row("Brand"), "dragover")
	await until(() => row("Brand").hasAttribute("data-over") && !row("Finance").hasAttribute("data-over"), "the folder under the pointer is marked")
	fire(row("Finance"), "dragover")
	await until(() => row("Finance").hasAttribute("data-over") && !row("Brand").hasAttribute("data-over"), "the mark follows the pointer")
	fire(row("Finance"), "drop")
	await until(() => m.root.textContent?.includes("Moved Read me first.txt to Finance") === true && m.root.querySelector("[data-over]") === null, "dropping moves the file and clears the mark")
})

it("builds a schedule from days, times and cron", async () => {
	const m = mount(WeeklyReport, {}, { width: 900 })
	mounted.push(m)
	const status = await find<HTMLElement>(m.root, "[role=status]:not(:empty)")
	expect(status.textContent).toBe("Every week on Monday at 8:30 AM")
	await userEvent.click(m.root.querySelector<HTMLElement>("button[title=Thursday]")!)
	await until(() => status.textContent === "Every week on Monday and Thursday at 8:30 AM", "a day button adds the day")
	const cron = m.root.querySelector<HTMLInputElement>("input[placeholder='0 9 * * 1-5']")!
	expect(cron.value).toBe("30 8 * * 1,4")
	await userEvent.click(button(m.root, "Add time"))
	await until(() => m.root.querySelectorAll("input[type=time]").length === 2 && cron.value === "30 8,16 * * 1,4", "a second time, eight hours on, joins the cron line")
	await userEvent.clear(cron)
	await userEvent.type(cron, "0 7 * * 1-5")
	await until(() => status.textContent === "Every weekday at 7:00 AM" && m.root.querySelectorAll("[aria-pressed=true]").length === 5, "a cron line fills the form")
	await userEvent.type(cron, " x")
	await until(() => cron.getAttribute("aria-invalid") === "true", "a broken line is marked")
	await userEvent.click(m.root.querySelector<HTMLInputElement>("input[value=after]")!)
	await until(() => status.textContent === "Every weekday at 7:00 AM, 10 times", "an end shows in the sentence")
	expect(m.root.querySelectorAll("ol time").length).toBe(5)
})

const Asked = UiSchema.TaggedEnum({ Asked: {} })

// a host that hears the request and keeps the folder where it was
const StaysPut = Html.component({ name: "StaysPut", model: Schema.Struct({ asked: Schema.Number }), message: Asked }).make({
	init: () => ({ asked: 0 }),
	update: { Asked: ($) => $.evolve({ asked: $.model.asked + 1 }) },
	view: (h, model) =>
		h.div.children(h.output.children(`asked ${model.asked}`), FileBrowser(h, {
			props: { label: "Drive", value: null, items: [{ id: "a", name: "Archive", kind: "folder", parent: null }, { id: "f", name: "Notes.txt", kind: "file", parent: "a" }] },
			onEmit: only({ RequestedChange: () => Asked.Asked() }),
		})),
})

it("stays in the app's folder when the app doesn't move", async () => {
	const m = mount(StaysPut, {}, { width: 800 })
	mounted.push(m)
	const list = await find<HTMLElement>(m.root, "[role=listbox]")
	list.focus()
	await userEvent.keyboard("{ArrowDown}{Enter}")
	await until(() => m.root.querySelector("output")?.textContent === "asked 1", "the piece asks")
	expect(m.root.querySelector("[aria-current=page]")?.textContent).toBe("Drive")
	expect(m.root.querySelector("[role=listbox]")!.textContent).toContain("Archive")
})
