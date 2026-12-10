import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import type { Item, Property } from "../../src/domain/Record.ts"
import { Board } from "../../src/Board.ts"
import { Detail } from "../../src/Detail.ts"
import { RecordList } from "../../src/RecordList.ts"
import { Timeline } from "../../src/Timeline.ts"
import { find, mount, spokenName, until } from "./harness.ts"

// Why a cell, card, bar or field can't change reaches keyboard and touch, not only a mouse that
// rests on it: the reason is the element's accessible description, and it shows beside it while
// the element has focus.

const REASON = "Archived issues can't change."

const fields: ReadonlyArray<Property> = [
	{
		key: "status",
		label: "Status",
		kind: "select",
		options: [
			{ value: "todo", label: "Todo" },
			{ value: "done", label: "Done" },
		],
	},
	{ key: "start", label: "Start", kind: "date" },
	{ key: "end", label: "End", kind: "date" },
]

const records: ReadonlyArray<Item> = [
	{ id: "i1", prefix: "ENG-1", title: "Export drops the last row", values: { status: "todo", start: "2026-12-02", end: "2026-12-08" } },
	{
		id: "i2",
		prefix: "ENG-2",
		title: "Old sign-in flow",
		locked: REASON,
		values: { status: "done", start: "2026-12-04", end: "2026-12-10" },
	},
]

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

/** The text the element's `aria-describedby` names. */
const description = (element: Element) =>
	(element.getAttribute("aria-describedby") ?? "")
		.split(/\s+/u)
		.map((id) => document.getElementById(id)?.textContent ?? "")
		.join(" ")
		.trim()

/** The hint inside `element` that carries `REASON`, and whether it's on screen. */
const shown = (element: Element) => {
	const hint = Array.from(element.querySelectorAll<HTMLElement>("[id]")).find((el) => el.textContent === REASON)
	if (hint === undefined) return false
	const style = getComputedStyle(hint)
	return style.visibility === "visible" && Number(style.opacity) > 0.5
}

/** Elements under `root` that name themselves an anchor. */
const anchors = (root: Element) => Array.from(root.querySelectorAll("*")).filter((el) => getComputedStyle(el).anchorName !== "none")

const expectHintOnFocus = async (target: HTMLElement, other: HTMLElement) => {
	expect(target.getAttribute("title")).toBeNull()
	// no host is an anchor at rest: a page of hundreds would slow every layout
	expect(anchors(target.parentElement!.parentElement!)).toEqual([])
	expect(description(target)).toContain(REASON)
	// hidden at rest, shown on focus, hidden again when focus moves on
	expect(shown(target)).toBe(false)
	target.focus()
	await until(() => document.activeElement === target, "the locked element holds focus")
	await expect.poll(() => shown(target)).toBe(true)
	// beside its host, below or above it
	const hint = Array.from(target.querySelectorAll<HTMLElement>("[id]")).find((el) => el.textContent === REASON)!
	const [box, host] = [hint.getBoundingClientRect(), target.getBoundingClientRect()]
	expect(box.top >= host.bottom - 1 || box.bottom <= host.top + 1).toBe(true)
	// the reason isn't part of the element's name, only its description
	expect(target.getAttribute("aria-label") ?? "").not.toContain(REASON)
	other.focus()
	await expect.poll(() => shown(target)).toBe(false)
}

it("a locked List cell says why on focus", async () => {
	const mounted = mount(RecordList, { label: "Backlog", records, fields, columns: [{ key: "status" }] })
	dispose = mounted.dispose
	const grid = await find(mounted.root, '[role="treegrid"]')
	const statusCells = () => Array.from(grid.querySelectorAll<HTMLElement>('[role="gridcell"]')).filter((c) => spokenName(c).startsWith("Status:"))
	const statuses = await until(() => statusCells().length === 2, "both status cells").then(statusCells)
	const [open, locked] = statuses as [HTMLElement, HTMLElement]
	expect(locked.getAttribute("aria-readonly")).toBe("true")
	await expectHintOnFocus(locked, open)
})

it("a locked Board card says why on focus", async () => {
	const mounted = mount(Board, { label: "Backlog", records, fields, view: { groupBy: "status" } })
	dispose = mounted.dispose
	await find(mounted.root, '[data-card][aria-label="ENG-2 Old sign-in flow"], [data-card]')
	const cards = Array.from(mounted.root.querySelectorAll<HTMLElement>("[data-card]"))
	const locked = cards.find((c) => c.getAttribute("aria-disabled") === "true")!
	const open = cards.find((c) => c !== locked)!
	await expectHintOnFocus(locked, open)
})

it("a locked Timeline bar says why on focus", async () => {
	const mounted = mount(Timeline, { label: "Roadmap", records, fields, from: "2026-12-01", to: "2026-12-31", scale: "day" })
	dispose = mounted.dispose
	await find(mounted.root, '[aria-roledescription="bar"][aria-disabled="true"]')
	const bars = Array.from(mounted.root.querySelectorAll<HTMLElement>('[aria-roledescription="bar"]'))
	const locked = bars.find((b) => b.getAttribute("aria-disabled") === "true")!
	const open = bars.find((b) => b !== locked)!
	await expectHintOnFocus(locked, open)
})

// a record's detail places its own slot, so it's mounted inside a page
const DetailHost = Html.component({ name: "LockHintDetailHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		Detail(h, {
			props: { record: records[0]!, fields: [{ ...fields[0]!, readOnly: REASON }, fields[1]!] },
			onEmit: { RequestedNewChoice: () => undefined, RequestedOpen: () => undefined, RequestedEdit: () => undefined, RequestedAction: () => undefined },
		}),
})

it("a read-only field in a record's detail says why on focus", async () => {
	const mounted = mount(DetailHost, {})
	dispose = mounted.dispose
	const locked = await find(mounted.root, 'button[aria-label^="Status:"]')
	const open = await find(mounted.root, 'button[aria-label^="Start:"]')
	await expectHintOnFocus(locked, open)
})
