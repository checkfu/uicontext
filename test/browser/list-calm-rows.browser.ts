import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import type { Item, Property } from "../../src/domain/Record.ts"
import { RecordList } from "../../src/RecordList.ts"
import { color } from "../../src/tokens.stylex.ts"
import { mount, until } from "./harness.ts"

// A row's calm anatomy: 44px apart with a 40px band, the checkbox out of sight in the start gutter
// until it's wanted, the id its own column so titles line up, the whole row the record's link, and
// a group header whose mark sits over the rows' first mark. No peek button unless asked for.

const fields: ReadonlyArray<Property> = [
	{ key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High", glyph: { _tag: "Bars", level: 3, label: "High" } }] },
	{
		key: "status",
		label: "Status",
		kind: "select",
		options: [{ value: "todo", label: "Todo", glyph: { _tag: "Ring", color: color.muted, progress: 0, label: "Todo" } }],
	},
]
const records: ReadonlyArray<Item> = [
	{ id: "a", prefix: "OPS-7", title: "Rotate the keys", href: "#ops-7", values: { priority: "high", status: "todo" } },
	{ id: "b", prefix: "OPS-1204", title: "Trim the noisy alerts", href: "#ops-1204", values: { priority: "high", status: "todo" } },
]

const Host = Html.component({ name: "CalmRowsHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: {},
	view: (h) =>
		h.div.attrs({ style: "height:100%;display:flex;flex-direction:column" }).children(
			RecordList(h, {
				props: {
					label: "Issues",
					records,
					fields,
					columns: [{ key: "priority", at: "start", iconOnly: true }, { key: "status", at: "start", iconOnly: true }],
					view: { groupBy: "status" },
				},
				onEmit: () => undefined,
			}),
		),
})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	await page.viewport(1280, 800)
})

const box = (element: Element) => element.getBoundingClientRect()
const rows = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[role=row][aria-selected]")]
const opacity = (element: Element) => Number(getComputedStyle(element).opacity)

it("draws 44px rows with a 40px band, the id as its own column, the title at 14px", async () => {
	const mounted = mount(Host, {}, { width: 900, height: 400 })
	dispose = mounted.dispose
	const root = mounted.root
	await until(() => rows(root).length === 2 && getComputedStyle(rows(root)[0]!).borderTopWidth === "2px", "the rows, styled")
	const [first, second] = rows(root) as [HTMLElement, HTMLElement]
	expect(Math.round(box(first).height)).toBe(44)
	expect(getComputedStyle(first).backgroundClip).toBe("padding-box")
	const titles = rows(root).map((row) => row.querySelector("a")!)
	expect(getComputedStyle(titles[0]!).fontSize).toBe("14px")
	// a short id and a long one: the titles start at the same place
	expect(box(titles[0]!).left).toBe(box(titles[1]!).left)
	// no peek button, and a click beside the title lands on the record's link
	expect(first.querySelector('button[aria-label^="Peek"]')).toBeNull()
	const spot = document.elementFromPoint(box(second).right - 20, box(second).top + box(second).height / 2)
	expect(spot?.closest("a")?.getAttribute("href")).toBe("#ops-1204")
	// the group's mark sits over the rows' first mark
	const group = root.querySelector("[role=row][aria-level] [role=gridcell]")!
	expect(Math.round(box(group).height)).toBe(36)
	expect(group.querySelector("svg path")).not.toBeNull()
	const groupMark = group.querySelectorAll("svg")[1]!
	const rowMark = first.querySelector("[role=gridcell] svg")!
	expect(Math.abs(box(groupMark).left - box(rowMark).left)).toBeLessThanOrEqual(1)
})

it("keeps the checkbox out of sight until a row is hovered, then on every row once one is picked", async () => {
	const mounted = mount(Host, {}, { width: 900, height: 400 })
	dispose = mounted.dispose
	const root = mounted.root
	await until(() => rows(root).length === 2 && getComputedStyle(rows(root)[0]!).borderTopWidth === "2px", "the rows, styled")
	const boxes = () => rows(root).map((row) => row.querySelector<HTMLInputElement>("input[type=checkbox]")!)
	await until(() => boxes().every((b) => opacity(b.parentElement!) === 0), "hidden at rest")
	// the box sits in the gutter, before the first mark
	expect(box(boxes()[0]!).right).toBeLessThanOrEqual(box(rows(root)[0]!.querySelector("[role=gridcell] svg")!).left)
	await userEvent.hover(rows(root)[0]!)
	await until(() => opacity(boxes()[0]!.parentElement!) === 1, "shown on the hovered row")
	boxes()[0]!.click()
	await userEvent.unhover(rows(root)[0]!)
	await until(() => boxes().every((b) => opacity(b.parentElement!) === 1), "shown on every row while one is selected")
	expect(boxes()[0]!.checked).toBe(true)
})

it("puts the id under the title and keeps the checkbox in view on a phone", async () => {
	await page.viewport(390, 700)
	const mounted = mount(Host, {}, { width: 390, height: 500 })
	dispose = mounted.dispose
	const root = mounted.root
	await until(() => rows(root).length === 2 && getComputedStyle(rows(root)[0]!).borderTopWidth === "2px", "the rows, styled")
	const first = rows(root)[0]!
	expect(opacity(first.querySelector("input[type=checkbox]")!.parentElement!)).toBe(1)
	const shownIds = [...first.querySelectorAll("span")].filter((span) => span.textContent === "OPS-7" && box(span).width > 0)
	expect(shownIds).toHaveLength(1)
	expect(box(shownIds[0]!).top).toBeGreaterThan(box(first.querySelector("a")!).top)
})
