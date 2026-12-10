import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { ImportContacts } from "../../www/src/examples/csv-import/demo.ts"
import { ImportTransactions } from "../../www/src/examples/csv-import/transactions.ts"
import { WebhookPayload } from "../../www/src/examples/json-viewer/demo.ts"
import { ServerLog } from "../../www/src/examples/log-viewer/server.ts"
import { find, mount, until } from "./harness.ts"

// JSON viewer, log viewer and CSV import by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

const button = async (root: HTMLElement, match: (b: HTMLButtonElement) => boolean, what: string) => {
	await until(() => [...root.querySelectorAll<HTMLButtonElement>("button")].some(match), what)
	return [...root.querySelectorAll<HTMLButtonElement>("button")].find(match)!
}

const rowNamed = (root: HTMLElement, key: string) =>
	[...root.querySelectorAll<HTMLElement>("[role=treeitem]")].find((li) => li.textContent?.startsWith(`${key}:`) === true)

it("walks the JSON tree with the keyboard and finds a value", async () => {
	const m = mount(page(WebhookPayload), {}, { width: 700 })
	mounted.push(m)
	const first = await find<HTMLElement>(m.root, "[role=treeitem][tabindex='0']")
	expect(first.textContent).toContain("id")
	first.focus()
	await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}")
	await until(() => document.activeElement === rowNamed(m.root, "data"), "Down moves row by row")
	expect(document.activeElement!.getAttribute("aria-expanded")).toBe("true")
	await userEvent.keyboard("{ArrowLeft}")
	await until(() => rowNamed(m.root, "data")?.getAttribute("aria-expanded") === "false", "Left closes")
	expect(rowNamed(m.root, "invoice")).toBeUndefined()
	await userEvent.keyboard("{Enter}")
	await until(() => rowNamed(m.root, "data")?.getAttribute("aria-expanded") === "true", "Enter opens")
	// Tab leaves the tree for the next thing on the page
	await userEvent.keyboard("{Tab}")
	await until(() => !m.root.querySelector("[role=tree]")!.contains(document.activeElement), "Tab leaves the tree")

	const search = m.root.querySelector<HTMLInputElement>("input[type=search]")!
	await userEvent.click(rowNamed(m.root, "data")!)
	await userEvent.fill(search, "4242")
	await until(() => m.root.textContent?.includes("1 match") === true, "the count says one match")
	await until(() => m.root.querySelector("mark")?.textContent === "4242", "the match is marked, its parents opened")
	expect(document.activeElement).toBe(search)
})

it("filters a busy log by words and levels", async () => {
	const m = mount(page(ServerLog), {}, { width: 900 })
	mounted.push(m)
	await find(m.root, "ol li")
	expect(m.root.textContent).toContain("640 lines")
	await userEvent.fill(m.root.querySelector<HTMLInputElement>("input[type=search]")!, "503")
	await until(() => m.root.textContent?.includes("7 of 640 lines") === true, "the filter narrows the lines")
	expect(m.root.querySelectorAll("ol li")).toHaveLength(7)
	expect(m.root.querySelectorAll("mark")).toHaveLength(7)
	const errors = [...m.root.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].find((b) => b.textContent?.startsWith("Errors") === true)!
	await userEvent.click(errors)
	await until(() => m.root.textContent?.includes("No lines match") === true, "hiding errors leaves nothing")
	expect(errors.getAttribute("aria-pressed")).toBe("false")
	await userEvent.keyboard("{Escape}")
})

it("imports a CSV: columns matched by name, bad rows skipped", async () => {
	const m = mount(ImportContacts, {}, { width: 800 })
	mounted.push(m)
	const sample = await button(m.root, (b) => b.textContent?.startsWith("Try") === true, "the sample button")
	await userEvent.click(sample)
	const email = await find<HTMLSelectElement>(m.root, "select#csv-map-email")
	expect(email.selectedOptions[0]!.textContent).toBe("E-mail address")
	expect(m.root.textContent).toContain("2 rows will be skipped")
	const go = await button(m.root, (b) => b.textContent === "Import 4 contacts", "Import names its count")
	await userEvent.click(go)
	await until(() => m.root.textContent?.includes("Imported 4 contacts") === true, "the import is done")
})

it("holds Import until a required column is chosen", async () => {
	const m = mount(page(ImportTransactions), {}, { width: 800 })
	mounted.push(m)
	await userEvent.click(await button(m.root, (b) => b.textContent?.startsWith("Try") === true, "the sample button"))
	const amount = await find<HTMLSelectElement>(m.root, "select#statement-map-amount")
	expect(amount.value).toBe("-1")
	expect(amount.getAttribute("aria-invalid")).toBe("true")
	expect(m.root.textContent).toContain("Choose a column for Amount to import.")
	const go = [...m.root.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Import ") === true)!
	expect(go.getAttribute("aria-disabled")).toBe("true")
	await userEvent.selectOptions(amount, "Betrag")
	await until(() => go.getAttribute("aria-disabled") === "false", "Import is ready once Amount has a column")
	expect(m.root.textContent).toContain("1 where Date isn't a date")
})
