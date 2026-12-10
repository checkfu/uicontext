import { afterEach, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { AccountsBySize } from "../../www/src/examples/scatter-chart/demo.ts"
import { SignContract } from "../../www/src/examples/signature-pad/demo.ts"
import { Inbox } from "../../www/src/examples/swipe-list/demo.ts"
import { PhotoLibrary } from "../../www/src/examples/virtual-card-grid/demo.ts"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { find, mount, until } from "./harness.ts"

// Scatter chart, swipe list, signature pad and virtual card grid by real input: keys, drags and
// clicks, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const Scatter = Html.component({ name: "ScatterPage", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => AccountsBySize(h as never) as never })

it("reads the scatter's dots left to right with the arrows, and a hidden group leaves the count", async () => {
	const m = mount(Scatter, {}, { width: 700 })
	mounted.push(m)
	const plot = await find(m.root, "[aria-roledescription='scatter chart']")
	plot.focus()
	await userEvent.keyboard("{ArrowRight}")
	await until(() => m.root.querySelector("[aria-live=polite]")?.textContent === "Wonka, Team: Seats 8, Yearly revenue $2,600.00.", "the leftmost dot is read")
	await userEvent.keyboard("{End}")
	await until(() => m.root.querySelector("[aria-live=polite]")?.textContent?.startsWith("Stark Industries") === true, "End reads the rightmost")
	await userEvent.click(await find(m.root, "button[aria-pressed=true][title='Hide Enterprise']"))
	await until(() => plot.getAttribute("aria-label")?.includes("12 points") === true, "hiding a group drops its dots")
})

it("archives a row swiped left far enough, and leaves one that moved too little", async () => {
	const m = mount(Inbox, {}, { width: 420 })
	mounted.push(m)
	await find(m.root, "ul[aria-label=Inbox] li")
	await commands.dragBy("ul[aria-label=Inbox] li:nth-child(3) > div:last-child", -30, 0)
	await commands.dragBy("ul[aria-label=Inbox] li:first-child > div:last-child", -180, 0)
	// only the far swipe archives: four rows left, and the one archived is the first
	await until(() => m.root.querySelectorAll("ul[aria-label=Inbox] li").length === 4 && m.root.querySelector("p[role=status]")?.textContent === "Archived Priya Raman.", "the far-swiped row is archived")
})

it("does a row's action from its button, by keyboard", async () => {
	const m = mount(Inbox, {}, { width: 420 })
	mounted.push(m)
	const read = await find(m.root, "button[aria-label='Read: Billing']")
	read.focus()
	await userEvent.keyboard("{Enter}")
	await until(() => m.root.querySelector("p[role=status]")?.textContent === "Marked Billing read.", "the button marks it read")
	// the row comes back, now read
	await until(() => !(m.root.querySelector("ul[aria-label=Inbox] li:nth-child(2)")?.textContent ?? "").includes("Unread"), "drawn as read")
})

it("signs with a drag, takes it back with Undo, and types a name instead", async () => {
	const m = mount(SignContract, {}, { width: 600 })
	mounted.push(m)
	const pad = await find(m.root, "svg[role=img]")
	await commands.dragBy("svg[role=img]", 160, 20)
	await until(() => pad.getAttribute("aria-label") === "Your signature: drawn, 1 stroke", "the stroke is drawn")
	expect(m.root.querySelector("svg[role=img] path")?.getAttribute("d")?.startsWith("M")).toBe(true)
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => b.textContent === "Undo")!)
	await until(() => pad.getAttribute("aria-label") === "Your signature: not signed", "Undo takes it back")
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => b.textContent === "Type")!)
	const name = await find<HTMLInputElement>(m.root, "input[aria-label='Type your full name']")
	await userEvent.clear(name)
	await userEvent.type(name, "Ada Okafor")
	await until(() => pad.getAttribute("aria-label") === "Your signature: typed, Ada Okafor", "the typed name signs")
})

it("draws only the cards in view and jumps to the last", async () => {
	const m = mount(PhotoLibrary, {}, { width: 900 })
	mounted.push(m)
	await find(m.root, "[data-card='1']")
	await until(() => m.root.querySelectorAll("[data-card]").length > 0 && m.root.querySelectorAll("[data-card]").length < 60, "a window of cards")
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => b.textContent === "Last")!)
	await find(m.root, "[data-card='4800']")
	expect(m.root.querySelector("[data-card='1']")).toBeNull()
})
