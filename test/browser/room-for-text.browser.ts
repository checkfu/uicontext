import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { DesignCritHeader } from "../../www/src/examples/channel-header/demo.ts"
import { EmailSettings } from "../../www/src/examples/checkbox-group/demo.ts"
import { UpdatedDeck } from "../../www/src/examples/deliverable-viewer/demo.ts"
import { TeamDrive } from "../../www/src/examples/file-browser/demo.ts"
import { RequestForm } from "../../www/src/examples/form-builder/demo.ts"
import { ResponseTimes } from "../../www/src/examples/histogram/demo.ts"
import { StudioInvoice } from "../../www/src/examples/line-items/demo.ts"
import { IssueList } from "../../www/src/examples/record-list/demo.ts"
import { MyWeek } from "../../www/src/examples/timesheet/demo.ts"
import { DeliveryHours } from "../../www/src/examples/weekly-hours/demo.ts"
import { find, mount } from "./harness.ts"

// Short words and numbers have room to show whole, and what belongs together lines up, at the
// widths the site and a phone give these pieces.

let dispose = async () => {}
afterEach(() => dispose())

const show = async (component: unknown, width: number, selector: string) => {
	const mounted = mount(component, {}, { width })
	dispose = mounted.dispose
	await find(mounted.root, selector)
	return mounted.root
}
const words = (e: Element) => {
	const range = document.createRange()
	range.selectNodeContents(e)
	return range.getBoundingClientRect()
}
const leaf = (root: HTMLElement, text: string) => [...root.querySelectorAll<HTMLElement>("*")].find((e) => e.childElementCount === 0 && e.textContent === text)!
const cut = (e: Element) => e.scrollWidth > e.clientWidth

it.each([640, 340])("a timesheet %ipx wide shows its hours whole", async (width) => {
	const root = await show(MyWeek, width, "input")
	const cells = [...root.querySelectorAll<HTMLInputElement>("input")]
	for (const cell of cells) cell.value = "12:45"
	expect(cells.filter(cut)).toEqual([])
})

it.each([640, 340])("an invoice %ipx wide shows its lines whole", async (width) => {
	const root = await show(StudioInvoice, width, "input")
	expect([...root.querySelectorAll("input")].filter(cut).map((e) => e.value)).toEqual([])
})

it("a form's questions keep their names beside their buttons", async () => {
	const root = await show(RequestForm, 640, "[data-testid]")
	expect([leaf(root, "Team"), leaf(root, "Needed by")].map(cut)).toEqual([false, false])
})

it("a channel's topic gives way before its name", async () => {
	const root = await show(DesignCritHeader, 568, "h1, h2")
	expect(cut(leaf(root, "design-crit"))).toBe(false)
})

it("a sort button starts where its column's names do", async () => {
	const root = await show(TeamDrive, 640, "button")
	const sort = [...root.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Name"))!
	expect(words(sort).left - sort.parentElement!.getBoundingClientRect().left).toBeLessThan(24)
})

it("a checkbox is centred on its label's first line", async () => {
	const root = await show(EmailSettings, 640, "label")
	const label = leaf(root, "Mentions")
	const box = label.closest("label")!.querySelector("button, input, [role=checkbox]")!.getBoundingClientRect()
	const line = words(label)
	expect(Math.abs(box.top + box.height / 2 - (line.top + line.height / 2))).toBeLessThan(1)
})

it("a schedule's title stands clear of the line under it", async () => {
	const root = await show(DeliveryHours, 640, "legend")
	const legend = root.querySelector("legend")!
	expect(words(legend.nextElementSibling!).top - words(legend).bottom).toBeGreaterThan(2)
})

it("a slide's thumbnail is the slide, smaller", async () => {
	const root = await show(UpdatedDeck, 900, "ol button")
	const paddings = [...root.querySelectorAll<HTMLElement>("ol button [role=heading], [role=region] [role=heading]")]
		.map((e) => e.parentElement!).map((page) => parseFloat(getComputedStyle(page).paddingLeft) / page.getBoundingClientRect().width)
	expect(paddings.length).toBeGreaterThan(2)
	expect(Math.max(...paddings) - Math.min(...paddings)).toBeLessThan(0.002)
})

const Times = Html.component({ name: "Times", model: Schema.Null, message: Schema.Never }).make({ init: () => null, update: {}, view: (h) => ResponseTimes(h) })
it("a phone's histogram keeps its markers' labels apart", async () => {
	const root = await show(Times, 340, "[data-bin]")
	const a = words(leaf(root, "Median 120 ms"))
	const b = words(leaf(root, "p95 250 ms"))
	expect(a.right <= b.left || a.bottom <= b.top + 1).toBe(true)
})

it("a list's label chips keep a short word beside a long title", async () => {
	const root = await show(IssueList, 600, "[role=listbox], [role=list], ul")
	const bugs = [...root.querySelectorAll<HTMLElement>("*")].filter((e) => e.childElementCount === 0 && e.textContent === "Bug" && e.checkVisibility())
	expect(bugs.length).toBeGreaterThan(0)
	expect(bugs.filter(cut)).toEqual([])
})
