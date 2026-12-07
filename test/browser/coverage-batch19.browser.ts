import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { FlatPhotos } from "../../www/src/examples/lightbox/demo.ts"
import { NewPoll } from "../../www/src/examples/poll/composer.ts"
import { LunchPoll } from "../../www/src/examples/poll/demo.ts"
import { Trials } from "../../www/src/examples/sankey-chart/demo.ts"
import { find, mount, until } from "./harness.ts"

// Lightbox, sankey chart and poll by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const button = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text)!

it("opens a picture, moves with the arrows and the strip, zooms where clicked, and gives focus back", async () => {
	const m = mount(FlatPhotos, {}, { width: 1100 })
	mounted.push(m)
	const thumb = await find<HTMLButtonElement>(m.root, "button[aria-label^='Kitchen']")
	// the first test in the file can look before the stylesheet has loaded
	await until(() => getComputedStyle(thumb.closest("ul")!).gridTemplateColumns.split(" ").length === 3, "the thumbnails lay out in three columns")
	await userEvent.click(thumb)
	const count = () => document.querySelector("[role=dialog] [aria-live]")?.textContent ?? ""
	await until(() => count() === "2 of 5", "the viewer opens on the picture pressed")
	await until(() => document.activeElement?.closest("[role=dialog]") != null, "focus moves into the viewer")
	await userEvent.keyboard("{ArrowRight}")
	await until(() => count() === "3 of 5", "Right goes to the next")
	await userEvent.keyboard("{ArrowLeft}{ArrowLeft}{ArrowLeft}")
	await until(() => count() === "5 of 5", "and Left wraps round")
	await userEvent.click(document.querySelector<HTMLButtonElement>("[role=dialog] button[aria-label^='1:']")!)
	await until(() => count() === "1 of 5", "the strip goes to the one pressed")
	const img = document.querySelector<HTMLImageElement>("[role=dialog] img[alt^='Living room']")!
	await userEvent.click(img, { position: { x: 20, y: 20 } })
	await until(() => getComputedStyle(document.querySelector<HTMLImageElement>("[role=dialog] img[alt^='Living room']")!).transform !== "none", "a click zooms in")
	await until(() => document.querySelector("[role=dialog] button[aria-label='Zoom out']") !== null, "and the button says it can zoom out")
	await userEvent.keyboard("-")
	await until(() => document.querySelector("[role=dialog] button[aria-label='Zoom in']") !== null, "minus zooms out")
	await userEvent.keyboard("{Escape}")
	await until(() => document.activeElement === m.root.querySelector("button[aria-label^='Living room']"), "Escape closes and focus goes to the thumbnail of the one last seen")
	expect(m.root.textContent).toContain("Seen 4 of 5")
})

it("draws out a bar's flows on focus, and lists every flow", async () => {
	const m = mount(Trials, {}, { width: 1100 })
	mounted.push(m)
	const bars = () => [...m.root.querySelectorAll<HTMLButtonElement>("button[data-small-target]")]
	await until(() => bars().length === 8, "a button per bar")
	expect(bars().map((b) => b.textContent?.replace(/[\d,]+/, "").trim())).toEqual(["Search", "Referral", "Social", "Direct", "Activated", "Never set up", "Paid", "Trial ended"])
	bars()[4]!.focus()
	const said = () => m.root.querySelector("[id$=-said]")?.textContent ?? ""
	await until(() => said().includes("Activated: 3,820") && said().includes("Paid 34%"), "focus says how many and where they go")
	await userEvent.click(bars()[6]!)
	await until(() => m.root.textContent?.includes("Opening the paid trials.") === true, "pressing a bar asks the app")
	await userEvent.click(button(m.root, "Show as table"))
	await until(() => m.root.querySelectorAll("table tbody tr").length === 11, "the table lists every flow")
})

it("votes, shows results, changes the vote and takes it back", async () => {
	const m = mount(LunchPoll, {}, { width: 700 })
	mounted.push(m)
	const vote = await find<HTMLButtonElement>(m.root, "button")
	expect(vote.disabled).toBe(true)
	await userEvent.click(m.root.querySelector<HTMLInputElement>("input[value=tacos]")!)
	await userEvent.click(button(m.root, "Vote"))
	await until(() => m.root.textContent?.includes("17 votes") === true && m.root.textContent?.includes("your vote") === true, "voting shows the results with yours marked")
	expect(m.root.textContent).toContain("47% · 8")
	await userEvent.click(button(m.root, "Change vote"))
	await until(() => m.root.querySelector<HTMLInputElement>("input[value=tacos]")?.checked === true, "changing starts from your vote")
	await userEvent.click(m.root.querySelector<HTMLInputElement>("input[value=noodles]")!)
	await userEvent.click(button(m.root, "Save vote"))
	await until(() => m.root.textContent?.includes("35% · 6") === true, "the new vote counts")
	await userEvent.click(button(m.root, "Take back"))
	await until(() => m.root.querySelector("input[type=radio]") !== null && m.root.textContent?.includes("16 votes") === true, "taking it back asks again")
})

it("writes a poll with Enter between choices, refuses one that isn't ready, then posts it", async () => {
	const m = mount(NewPoll, {}, { width: 700 })
	mounted.push(m)
	const q = await find<HTMLInputElement>(m.root, "input[placeholder^='Where should']")
	await userEvent.click(button(m.root, "Post poll"))
	await until(() => m.root.querySelector("[role=alert]")?.textContent === "Ask a question.", "an empty poll says what's missing")
	await userEvent.type(q, "Offsite month?")
	await userEvent.click(m.root.querySelector<HTMLInputElement>("input[aria-label='Choice 1']")!)
	await userEvent.keyboard("May{Enter}June{Enter}may{Enter}")
	await until(() => m.root.querySelector("input[aria-label='Choice 4']") !== null && document.activeElement === m.root.querySelector("input[aria-label='Choice 4']"), "Enter at the end adds a choice")
	await userEvent.click(button(m.root, "Post poll"))
	await until(() => m.root.querySelector("[role=alert]")?.textContent === "Two choices say the same thing.", "two choices alike are refused")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[aria-label='Remove choice 3']")!)
	await userEvent.click(m.root.querySelector<HTMLInputElement>("input[aria-label='Choice 2']")!)
	await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}")
	await until(() => m.root.querySelector<HTMLInputElement>("input[aria-label='Choice 1']")!.value === "June", "Alt Up moves a choice up")
	await userEvent.click(button(m.root, "Post poll"))
	await until(() => m.root.querySelector("h3")?.textContent === "Offsite month?" && m.root.querySelectorAll("input[type=radio]").length === 2, "posting shows the poll, empty choices dropped")
	await userEvent.click(button(m.root, "Close poll"))
	await until(() => m.root.textContent?.includes("Closed") === true && m.root.querySelector("input[type=radio]") === null, "closing shows the result")
})
