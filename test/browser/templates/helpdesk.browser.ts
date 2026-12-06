import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { HelpdeskTemplate } from "../../../src/templates/helpdesk/App.ts"
import { HelpdeskRoute, ticketRoute } from "../../../src/templates/helpdesk/routes.ts"
import { HelpdeskFixture } from "../../../src/templates/helpdesk/services/Helpdesk.ts"
import { SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { screen } from "../../../src/testing/Screen.ts"
import { find, mount, until } from "../harness.ts"

// The helpdesk as a whole app on its in-memory Router: keyboard triage solves a ticket and takes it
// back, a ticket gets a reply, a note and a macro, and the stress case and the empty desk hold up.

let dispose = async () => {}
afterEach(() => dispose())

const start = (route?: HelpdeskRoute, fixture: "sample" | "worst" | "empty" = "sample", width = 1280, outage = false) => {
	const mounted = mount(HelpdeskTemplate, route === undefined ? {} : { route }, {
		width, height: 800, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(HelpdeskFixture, fixture), Layer.succeed(SampleOutage, outage)),
	})
	dispose = mounted.dispose
	return mounted.root
}
const text = (root: HTMLElement) => root.textContent ?? ""
const rows = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[role="treegrid"] [role="row"]')].map((r) => r.textContent ?? "")
const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"

describe("helpdesk template", () => {
	it("solves the focused ticket with e, and Undo puts it back", async () => {
		const root = start()
		await until(() => rows(root).some((r) => r.includes("#4820")), "the queue loads")
		const title = await find<HTMLElement>(root, '[role="treegrid"] [role="gridcell"][tabindex="0"]')
		title.focus()
		const first = rows(root)[0]!.match(/#\d+/u)![0]
		await userEvent.keyboard("e")
		await until(() => !rows(root).some((r) => r.includes(first)), "the ticket leaves Unassigned")
		const undo = await find<HTMLButtonElement>(document.body, '[aria-label="Notifications"] button:not([aria-label])')
		expect(undo.textContent).toBe("Undo")
		await userEvent.click(undo)
		await until(() => rows(root).some((r) => r.includes(first)), "the ticket is back")
		title.focus()
		await userEvent.keyboard("/")
		await until(() => document.activeElement?.id === "queue-search", "/ focuses search")
	})

	it("says so when tickets can't load, instead of loading forever", async () => {
		const root = start(undefined, "sample", 1280, true)
		await until(() => root.querySelector('[role="alert"]')?.textContent?.includes("load tickets") === true, "the failure shows")
		expect(text(root)).toContain("Knowledge base")
		const retry = [...root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "Try again")
		expect(retry).toBeDefined()
		await userEvent.click(retry!)
		await until(() => root.querySelector('[role="alert"]') !== null, "it fails again, and says so again")
	})

	it("sends a reply on Mod+Enter, adds a note apart from it, and fills a macro", async () => {
		const root = start(ticketRoute("4818", "open"))
		await until(() => text(root).includes("Reminder texts go out an hour early"), "the ticket loads")
		const box = () => find<HTMLTextAreaElement>(root, "[data-ticket-composer] textarea")
		await userEvent.type(await box(), "Fixed for both locations.{Enter}Thanks for your patience.")
		expect((await box()).value).toBe("Fixed for both locations.\nThanks for your patience.")
		await userEvent.keyboard(`{${mod}>}{Enter}{/${mod}}`)
		await until(() => [...root.querySelectorAll('[aria-label="Conversation"] [data-post="reply"]')].some((p) => p.textContent?.includes("Fixed for both locations.")), "the reply shows")
		await until(() => root.querySelector<HTMLTextAreaElement>("[data-ticket-composer] textarea")?.value === "", "the box clears")
		await userEvent.click([...root.querySelectorAll<HTMLElement>("[data-ticket-composer] button, [data-ticket-composer] [role=radio]")].find((b) => b.textContent === "Internal note")!)
		await userEvent.type(await box(), "Filed ENG-2302.")
		await userEvent.keyboard(`{${mod}>}{Enter}{/${mod}}`)
		await until(() => [...root.querySelectorAll('[aria-label="Conversation"] [data-note]')].some((n) => n.textContent?.includes("Filed ENG-2302.")), "the note shows as a note")
		await userEvent.click([...root.querySelectorAll<HTMLElement>("[data-ticket-composer] button, [data-ticket-composer] [role=radio]")].find((b) => b.textContent === "Reply")!)
		await userEvent.click([...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.startsWith("Macros"))!)
		await userEvent.click(await find(document.body, '[role="menuitem"]'))
		await until(() => root.querySelector<HTMLTextAreaElement>("[data-ticket-composer] textarea")?.value.startsWith("Hi Rosa,") === true, "the macro fills in the name")
		expect((await box()).value).not.toContain("{{")
	})

	it("puts focus in the reply box as a ticket opens, so typing writes the reply", async () => {
		const root = start()
		await until(() => rows(root).some((r) => r.includes("#4820")), "the queue loads")
		const row = [...root.querySelectorAll<HTMLElement>('[role="treegrid"] [role="row"]')].find((r) => r.textContent?.includes("#4820"))!
		await userEvent.click([...row.querySelectorAll<HTMLElement>("*")].find((e) => e.textContent === "Online payments fail for every client since this morning")!)
		const reply = await find<HTMLTextAreaElement>(root, "[data-ticket-composer] textarea")
		await until(() => document.activeElement === reply, "the reply box has focus")
		// e solves, r and n switch the box: none of them may fire mid-sentence
		await userEvent.keyboard("Hi Diego, we've rolled back the change. Can you retry a card now?")
		expect(reply.value).toBe("Hi Diego, we've rolled back the change. Can you retry a card now?")
		expect(document.querySelector('[aria-label="Notifications"]')?.textContent ?? "").not.toContain("Solved")
	})

	it("merges a ticket into the one picked from the merge dialog", async () => {
		const ui = screen(start(ticketRoute("4744")), { user: userEvent })
		await ui.button("Merge").click()
		const merge = ui.dialog("Merge #4744 into another ticket")
		const tickets = merge.searchList("Find a ticket")
		await tickets.search("4819")
		expect(await tickets.options()).toEqual([expect.stringContaining("Charged twice for the December invoice")])
		await tickets.pick("#4819")
		await merge.button("Merge into #4819").click()
		await screen(document).waitForText("Merged #4744 into #4819")
	})

	it("holds a 50-message ticket with long names and links at phone width", async () => {
		const root = start(ticketRoute("9001"), "worst", 390)
		await until(() => root.querySelectorAll('[aria-label="Conversation"] li').length >= 50, "the conversation loads")
		const region = await find<HTMLElement>(root, '[role="region"][aria-label^="Ticket #9001"]')
		expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth + 1)
	})

	it("shows whole tag chips and folds the rest into +N, at laptop and phone widths", async () => {
		for (const width of [1024, 390]) {
			const root = start(undefined, "sample", width)
			await until(() => root.querySelectorAll("[data-chip]").length > 10, "the tags render")
			await until(() => root.querySelector("[data-chip-more]:not([hidden])") !== null || width === 390, "a line folds")
			for (const line of root.querySelectorAll<HTMLElement>("[data-chip-more]")) {
				const edge = line.parentElement!.getBoundingClientRect().right
				for (const chip of line.parentElement!.querySelectorAll<HTMLElement>(":scope > [data-chip]:not([hidden])")) {
					expect(chip.getBoundingClientRect().right).toBeLessThanOrEqual(edge + 0.5)
				}
				if (!line.hidden) expect(line.title.length).toBeGreaterThan(0)
			}
			await dispose()
		}
	})

	it("starts an empty desk with a way in", async () => {
		const root = start(undefined, "empty")
		await until(() => text(root).includes("No tickets yet"), "the empty queue shows")
		expect(text(root)).toContain("Check channels")
	})
})
