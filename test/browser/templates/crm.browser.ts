import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { CrmTemplate } from "../../../src/templates/crm/App.ts"
import { CrmRoute } from "../../../src/templates/crm/routes.ts"
import { CrmFixture } from "../../../src/templates/crm/services/Crm.ts"
import { SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { screen } from "../../../src/testing/Screen.ts"
import { find, mount, until } from "../harness.ts"

// The CRM as a whole app on its in-memory Router: the pipeline moves a deal and takes it back, a
// deal logs a call, a CSV with bad rows imports what it can, and the worst and empty books hold up.

let dispose = async () => {}
afterEach(() => dispose())

const start = (route?: CrmRoute, fixture: "sample" | "worst" | "empty" = "sample", width = 1280, outage = false) => {
	const mounted = mount(CrmTemplate, route === undefined ? {} : { route }, {
		width, height: 800, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(CrmFixture, fixture), Layer.succeed(SampleOutage, outage)),
	})
	dispose = mounted.dispose
	return mounted.root
}
const text = (root: HTMLElement) => root.textContent ?? ""
const column = (root: HTMLElement, label: string) =>
	[...root.querySelectorAll<HTMLElement>("[data-pipeline-board] section")].find((s) => s.querySelector("h3")?.textContent === label)
const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"

describe("crm template", () => {
	it("says so when the pipeline can't load, and keeps the sidebar", async () => {
		const root = start(undefined, "sample", 1280, true)
		await until(() => root.querySelector('[role="alert"]')?.textContent?.includes("load the pipeline") === true, "the failure shows")
		expect(text(root)).toContain("Import contacts")
		const retry = [...root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "Try again")
		expect(retry).toBeDefined()
		await userEvent.click(retry!)
		await until(() => root.querySelector('[role="alert"]') !== null, "it fails again, and says so again")
	})

	it("tells a deal that can't load from one that isn't there", async () => {
		const root = start(CrmRoute.Deal({ params: { id: "d1" } }), "sample", 1280, true)
		await until(() => root.querySelector('[role="alert"]')?.textContent?.includes("load this deal") === true, "the failure shows")
		await dispose()
		const missing = start(CrmRoute.Deal({ params: { id: "nope" } }))
		await until(() => text(missing).includes("This deal doesn’t exist"), "a missing deal says so")
		expect(missing.querySelector('[role="alert"]')).toBeNull()
	})

	it("shows each stage's total and the forecast, moves a deal with the keyboard, and undoes the move", async () => {
		const root = start()
		await until(() => column(root, "Lead")?.querySelector("[data-drag-item]:not([data-drag-fixed])") != null, "the pipeline loads")
		expect(text(root)).toContain("Weighted forecast")
		const lead = column(root, "Lead")!
		const header = () => column(root, "Lead")!.querySelector("header")!.textContent ?? ""
		const before = header()
		expect(before).toMatch(/\$[\d.]+K/u)
		const card = lead.querySelector<HTMLElement>("[data-drag-item]:not([data-drag-fixed])")!
		const name = card.textContent ?? ""
		card.focus()
		await userEvent.keyboard(`{${mod}>}{ArrowRight}{/${mod}}`)
		await until(() => (column(root, "Qualified")?.textContent ?? "").includes(name.slice(0, 20)), "the deal moves to Qualified")
		await until(() => header() !== before, "the Lead total drops")
		const undo = await find<HTMLButtonElement>(document.body, '[aria-label="Notifications"] button:not([aria-label])')
		expect(undo.textContent).toBe("Undo")
		await userEvent.click(undo)
		await until(() => header() === before, "the Lead total is back")
	})

	it("logs a call on a deal and shows it first in the timeline", async () => {
		const root = start(CrmRoute.Deal({ params: { id: "d12" } }))
		await until(() => text(root).includes("Next step"), "the deal loads")
		await userEvent.click([...root.querySelectorAll<HTMLElement>('form[aria-label="Log activity"] button')].find((e) => e.textContent === "Call")!)
		const details = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Details"]')
		await userEvent.type(details, "Budget confirmed for 40 seats.")
		await userEvent.keyboard(`{${mod}>}{Enter}{/${mod}}`)
		await until(() => (root.querySelector('section[aria-label^="History of"] li:not([aria-hidden])')?.textContent ?? "").includes("Budget confirmed for 40 seats."), "the call is first in the history")
		expect((await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Details"]')).value).toBe("")
	})

	it("refuses to log nothing, and says why", async () => {
		const root = start(CrmRoute.Deal({ params: { id: "d3" } }))
		await until(() => text(root).includes("Next step"), "the deal loads")
		await userEvent.click(await find(root, 'form[aria-label="Log activity"] button[type="submit"]'))
		await until(() => text(root).includes("Write what happened first."), "the form explains")
	})

	it("imports a CSV with bad rows: flags them, imports the rest, and lists the new people", async () => {
		const root = start(CrmRoute.Import())
		await until(() => [...root.querySelectorAll("button")].some((b) => b.textContent === "Use a sample file"), "the upload step shows")
		await userEvent.click([...root.querySelectorAll("button")].find((b) => b.textContent === "Use a sample file")!)
		await until(() => text(root).includes("Column in your file"), "the columns are matched")
		const selects = [...root.querySelectorAll<HTMLSelectElement>("table select")]
		expect(selects.map((s) => s.value)).toEqual(["name", "email", "title", "company", "phone"])
		await userEvent.click([...root.querySelectorAll("button")].find((b) => b.textContent === "Continue")!)
		await until(() => text(root).includes("ready"), "the review shows")
		expect(text(root)).toContain("No name")
		expect(text(root)).toContain("“lars.pettersen@at-greenfield” isn’t an email address")
		expect(text(root)).toContain("Listed twice in the file")
		const importButton = [...root.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Import "))!
		expect(importButton.textContent).toBe("Import 5 people")
		await userEvent.click(importButton)
		await until(() => text(root).includes("Imported 5 people and 2 new companies."), "the import is done")
		await userEvent.click([...root.querySelectorAll("a")].find((a) => a.textContent === "See your people")!)
		await userEvent.type(await find(root, 'input[aria-label="Search people"]'), "Rosa")
		await until(() => text(root).includes("Rosa Delacroix"), "the new person is listed")
	})

	it("reports each teammate's won and open amounts", async () => {
		const ui = screen(start(CrmRoute.Reports()), { user: userEvent })
		const byTeammate = ui.table("By teammate")
		expect(await byTeammate.columns()).toEqual(["Teammate", "Won", "Deals won", "Win rate", "Open pipeline"])
		const jordan = byTeammate.row("Jordan Ellis")
		expect(await jordan.cell("Won").text()).toMatch(/^\$[\d,.]+K?$/u)
		expect(await jordan.cell("Open pipeline").text()).toMatch(/^\$/u)
	})

	it("holds a thousand deals and very long names", async () => {
		const root = start(undefined, "worst", 1100)
		await until(() => column(root, "Lead")?.querySelector("[data-drag-item]:not([data-drag-fixed])") != null, "the pipeline loads")
		expect(text(root)).toMatch(/Lead\d{3}/u)
		const frame = root.querySelector<HTMLElement>("[data-shell-frame]")!
		expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth + 1)
	})

	it("starts an empty book with a way in", async () => {
		const root = start(undefined, "empty")
		await until(() => text(root).includes("No deals yet"), "the empty pipeline shows")
		expect(text(root)).toContain("Import contacts")
	})
})
