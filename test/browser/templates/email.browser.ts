import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { EmailTemplate } from "../../../src/templates/email/App.ts"
import { MailFixture } from "../../../src/templates/email/services/Mail.ts"
import { SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { screen } from "../../../src/testing/Screen.ts"
import { find, mount, until } from "../harness.ts"

// The mail client as a whole app on its in-memory Router: a keyboard triage session with undo, two
// drafts at once and Undo send, search operators, and the stress and empty mailboxes.

let dispose = async () => {}
afterEach(() => dispose())

const start = (fixture: "sample" | "worst" | "empty" = "sample", width = 1280, outage = false) => {
	const mounted = mount(EmailTemplate, {}, {
		width, height: 820, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(MailFixture, fixture), Layer.succeed(SampleOutage, outage)),
	})
	dispose = mounted.dispose
	return mounted.root
}
const text = (root: HTMLElement) => root.textContent ?? ""
const rows = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[data-row]")].map((r) => r.dataset["row"])
const toasts = () => document.querySelector('[aria-label="Notifications"]')?.textContent ?? ""
const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"

describe("email template", () => {
	it("says so when the mail can’t load, and keeps the mailboxes", async () => {
		const root = start("sample", 1280, true)
		await until(() => root.querySelector('[role="alert"]')?.textContent?.includes("Couldn’t load your mail") === true, "the failure shows")
		expect(text(root)).toContain("Starred")
		const retry = [...root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "Try again")
		expect(retry).toBeDefined()
		await userEvent.click(retry!)
		await until(() => root.querySelector('[role="alert"]') !== null, "it fails again, and says so again")
	})

	it("triages from the keyboard: opens, archives into the next one, undoes, stars and deletes", async () => {
		const root = start()
		await until(() => rows(root).length > 5, "the inbox loads")
		const first = rows(root)
		await userEvent.keyboard("j")
		await until(() => document.activeElement?.getAttribute("data-row") === first[0], "j moves to the first row")
		await userEvent.keyboard("j")
		await until(() => document.activeElement?.getAttribute("data-row") === first[1], "j moves down")
		await userEvent.keyboard("k")
		await until(() => document.activeElement?.getAttribute("data-row") === first[0], "k moves up")
		await userEvent.keyboard("l")
		await until(() => document.activeElement?.id === "label-filter", "l opens labels, with the filter focused")
		await userEvent.keyboard("{Escape}")
		await until(() => document.querySelector("#label-filter") === null, "Escape closes labels")
		root.querySelector<HTMLElement>(`[data-row="${first[0]}"]`)!.focus()
		await userEvent.keyboard("{Enter}")
		await until(() => root.querySelector("[data-reader] h2")?.textContent === "Fernhill homepage: last round of feedback", "Enter opens it")
		await userEvent.keyboard("e")
		// archiving the open conversation opens the next one
		await until(() => !rows(root).includes(first[0]), "e archives it")
		await until(() => root.querySelector("[data-reader] h2")?.textContent === "Design review: Lumen onboarding flows", "the next one opens")
		await until(() => toasts().includes("Archived"), "the toast says so")
		await userEvent.keyboard("z")
		await until(() => rows(root).includes(first[0]) && toasts().includes("Undone"), "z puts it back")
		await userEvent.keyboard("s")
		await until(() => root.querySelector('[data-reader] [aria-label="Remove star"]') !== null, "s stars it")
		await userEvent.keyboard("#")
		await until(() => !rows(root).includes(first[1]) && toasts().includes("moved to Trash"), "# deletes it")
		const undo = [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Notifications"] button')].find((b) => b.textContent === "Undo")!
		await userEvent.click(undo)
		await until(() => rows(root).includes(first[1]), "the toast’s Undo brings it back")
		await userEvent.keyboard("u")
		await until(() => root.querySelector("[data-reader] h2") === null, "u goes back to the list")
	})

	it("writes two drafts at once, refuses a bad address, and takes a send back", async () => {
		const root = start()
		await until(() => rows(root).length > 5, "the inbox loads")
		await userEvent.keyboard("c")
		const to = await find<HTMLInputElement>(root, "[data-compose] input[role=combobox]")
		await until(() => document.activeElement === to, "To has focus")
		await userEvent.keyboard("pri")
		await until(() => text(root).includes("priya@tidewater.studio"), "contacts are suggested")
		await userEvent.keyboard("{Enter}notanemail,")
		await userEvent.type(await find(root, "[data-compose] input[placeholder=Subject]"), "Review notes")
		await userEvent.click([...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.startsWith("Compose"))!)
		await until(() => root.querySelectorAll("[data-compose]").length === 2, "a second window opens")
		const first = root.querySelectorAll<HTMLElement>("[data-compose]")[0]!
		await userEvent.click([...first.querySelectorAll("button")].find((b) => b.textContent === "Send")!)
		await until(() => (first.querySelector("[role=alert]")?.textContent ?? "").includes("“notanemail” isn’t an email address"), "the bad address is named")
		await userEvent.click(first.querySelector<HTMLButtonElement>('button[aria-label="Remove notanemail"]')!)
		await userEvent.click(first.querySelector<HTMLElement>("[contenteditable]")!)
		await userEvent.keyboard("See you at the review.")
		await userEvent.keyboard(`{${mod}>}{Enter}{/${mod}}`)
		await until(() => toasts().includes("Sending…") && root.querySelectorAll("[data-compose]").length === 1, "it waits out the undo window")
		await userEvent.click([...document.querySelectorAll<HTMLButtonElement>('[aria-label="Notifications"] button')].find((b) => b.textContent === "Undo")!)
		await until(() => root.querySelectorAll("[data-compose]").length === 2 && toasts().includes("Sending undone"), "the window comes back")
		const back = [...root.querySelectorAll<HTMLElement>("[data-compose]")].find((w) => w.querySelector<HTMLInputElement>("input[placeholder=Subject]")?.value === "Review notes")!
		expect(back.querySelector("[contenteditable]")?.textContent).toContain("See you at the review.")
	})

	it("writes a message with Tab between fields, and no letter in it runs a shortcut", async () => {
		const root = start()
		await until(() => rows(root).length > 5, "the inbox loads")
		await userEvent.keyboard("c")
		const to = await find<HTMLInputElement>(root, "[data-compose] input[role=combobox]")
		await until(() => document.activeElement === to, "To has focus")
		await userEvent.keyboard("dan")
		await until(() => /daniel/iu.test(root.querySelector("[data-compose] [role=listbox]")?.textContent ?? ""), "contacts are suggested")
		await userEvent.keyboard("{Enter}{Tab}")
		const subject = await find<HTMLInputElement>(root, "[data-compose] input[placeholder=Subject]")
		expect(document.activeElement, "Tab skips Cc and Bcc").toBe(subject)
		// they're a Shift+Tab back, at the end of the To row
		await userEvent.keyboard("{Shift>}{Tab}{/Shift}")
		expect(document.activeElement?.getAttribute("aria-label")).toBe("Add Bcc recipients")
		await userEvent.keyboard("{Shift>}{Tab}{/Shift}")
		expect(document.activeElement?.getAttribute("aria-label")).toBe("Add Cc recipients")
		await userEvent.keyboard("{Tab}{Tab}")
		expect(document.activeElement).toBe(subject)
		// c would open another draft, a would reply, e would archive: here they're only letters
		await userEvent.keyboard("Invoice 2049 cancelled{Tab}")
		expect(document.activeElement?.getAttribute("contenteditable")).toBe("true")
		await userEvent.keyboard("Hi Daniel, attached is the countersigned MSA.")
		expect(subject.value).toBe("Invoice 2049 cancelled")
		expect(root.querySelector("[data-compose] [contenteditable]")?.textContent).toContain("Hi Daniel, attached is the countersigned MSA.")
		expect(root.querySelectorAll("[data-compose]").length, "no second draft opened").toBe(1)
	})

	it("splits the inbox into Important and Other, each with its unread count", async () => {
		const ui = screen(start(), { user: userEvent })
		await ui.waitForText("Fernhill homepage: last round of feedback")
		const inbox = ui.tabs("Inbox")
		expect(await inbox.names()).toEqual([expect.stringMatching(/^Important \d+$/u), expect.stringMatching(/^Other \d+$/u)])
		await inbox.select("Other")
		expect(await inbox.selected()).toMatch(/^Other/u)
		await ui.waitForText("Tidewater billing")
		expect(ui.text()).not.toContain("Fernhill homepage: last round of feedback")
	})

	it("searches with operators and groups what it finds", async () => {
		const root = start()
		await until(() => rows(root).length > 5, "the inbox loads")
		await userEvent.keyboard("/")
		const field = await find<HTMLInputElement>(root, "#mail-search")
		await until(() => document.activeElement === field, "/ focuses search")
		await userEvent.keyboard("from:jo")
		await until(() => text(root).includes("from:jonah@fernhill.co"), "people are suggested for from:")
		await userEvent.keyboard("{ArrowDown}{Enter}has:attachment{Enter}")
		await until(() => rows(root).join() === "t1", "only Jonah’s conversation with files")
		await userEvent.clear(field)
		await userEvent.type(field, "cruise in:anywhere{Enter}")
		await until(() => rows(root).join() === "t50", "in:anywhere reaches spam")
		expect(text(root)).toContain("Spam")
	})

	it("holds a 40-message conversation, 300 recipients and very long subjects", async () => {
		const root = start("worst", 1100)
		await until(() => rows(root).includes("w1"), "the stress mailbox loads")
		root.querySelector<HTMLElement>('[data-row="w1"]')!.scrollIntoView({ block: "center" })
		await userEvent.click(root.querySelector<HTMLElement>('[data-row="w1"]')!)
		const earlier = await find<HTMLButtonElement>(root, '[data-reader] button[aria-label$="earlier messages"]')
		expect(earlier.getAttribute("aria-label")).toMatch(/^Show 3\d earlier messages$/u)
		root.querySelector<HTMLElement>('[data-row="w2"]')!.scrollIntoView({ block: "center" })
		await userEvent.click(root.querySelector<HTMLElement>('[data-row="w2"]')!)
		await until(() => text(root).includes("and 297 others"), "the recipients are summed up")
		const frame = root.querySelector<HTMLElement>("[data-shell-frame]")!
		expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth + 1)
	})

	it("says you’re all caught up when the inbox is empty", async () => {
		const root = start("empty")
		await until(() => text(root).includes("You’re all caught up"), "inbox zero shows")
	})
})
