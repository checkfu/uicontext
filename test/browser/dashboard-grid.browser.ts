import { afterEach, expect, it } from "vitest"
import { commands, page, userEvent } from "vitest/browser"
import { TeamDashboard } from "../../www/src/examples/dashboard-grid/demo.ts"
import { DashboardGridWorstCase } from "../../www/src/examples/dashboard-grid/worst-case.ts"
import { find, mount, spokenName, until } from "./harness.ts"

// Cards moved and resized by a real mouse and real keys, on wide and narrow grids.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
	await page.viewport(1200, 800)
})

const open = async (width: number) => {
	const m = mount(TeamDashboard, {}, { width, height: 900 })
	mounted.push(m)
	const arrange = await find<HTMLButtonElement>(m.root, "button")
	await until(() => {
		if (arrange.textContent === "Arrange") arrange.click()
		return m.root.querySelector("[aria-label='Move Signups']") !== null
	}, "the handles show")
	return m
}
const names = (root: ParentNode) => [...root.querySelectorAll("button[aria-label^='Move ']")].map((button) => spokenName(button).slice(5))
const cardOf = (root: ParentNode, name: string) => {
	const card = root.querySelector(`[aria-label='Move ${name}']`)?.closest("li")
	if (!card) throw new Error(`No card is called ${name}.`)
	return card
}
const box = (root: ParentNode, name: string) => cardOf(root, name).getBoundingClientRect()
const said = (root: ParentNode) => [...root.querySelectorAll("[role=status]")].at(-1)?.textContent ?? ""
/** the cards in the order they're seen, from where they are on the page */
const seen = (root: ParentNode) => names(root).map((name) => ({ name, at: box(root, name) })).sort((a, b) => Math.round(a.at.top - b.at.top) || a.at.left - b.at.left).map(({ name }) => name)

it("moves a card with the arrow keys, keeps it with Enter and puts it back with Escape", async () => {
	const { root } = await open(1000)
	const move = await find(root, "[aria-label='Move Revenue']")
	move.focus()
	await userEvent.keyboard("{ArrowRight}")
	await until(() => said(root) === "Revenue: column 2, row 1", "the step is said")
	await userEvent.keyboard("{Escape}")
	await until(() => said(root) === "Revenue is back where it was", "Escape puts it back")
	expect(names(root)[0]).toBe("Revenue")
	await userEvent.keyboard("{ArrowRight}{ArrowRight}{Enter}")
	await until(() => said(root) === "Kept: Revenue: column 3, row 1", "Enter keeps it")
	await until(() => names(root).slice(0, 4).join() === "Signups,p95 latency,Revenue,Open tickets", "the reading order follows")
	expect(document.activeElement).toBe(move)
	await until(() => seen(root).join() === names(root).join(), "the cards are seen in that order")
	// leaving a handle puts an unfinished change back
	await userEvent.keyboard("{ArrowDown}{Tab}")
	await until(() => said(root) === "Revenue is back where it was", "Tab puts it back")
	expect(document.activeElement?.getAttribute("aria-label")).toBe("Resize Revenue")
})

it("resizes a card with the keys, within its limits", async () => {
	const { root } = await open(1000)
	const before = box(root, "Revenue by month")
	;(await find(root, "[aria-label='Resize Revenue by month']")).focus()
	await userEvent.keyboard("{ArrowLeft}{ArrowLeft}{ArrowUp}")
	await until(() => said(root) === "Revenue by month: width 2, height 2", "it stops at its smallest")
	await userEvent.keyboard("{ArrowDown}{Enter}")
	await until(() => said(root) === "Kept: Revenue by month: width 2, height 3", "it's kept")
	expect(box(root, "Revenue by month").width).toBeLessThan(before.width)
	expect(box(root, "Revenue by month").height).toBeGreaterThan(before.height)
})

it("drags a card by its handle, shows where it lands, and sizes one by its corner", async () => {
	const { root } = await open(1000)
	const column = box(root, "Signups").left - box(root, "Revenue").left
	const row = box(root, "Top pages").top - box(root, "Open tickets").top
	const steps: Array<string> = []
	const watch = new MutationObserver(() => {
		if (root.querySelector("li[aria-hidden=true]") !== null) steps.push(said(root))
	})
	watch.observe(root, { subtree: true, childList: true, characterData: true })
	await commands.dragBy("[aria-label='Move Open tickets']", -2 * column, 10)
	watch.disconnect()
	await until(() => names(root).slice(0, 4).join() === "Revenue,Open tickets,p95 latency,Signups", "it trades places")
	expect(steps).toContain("Open tickets: column 2, row 1")
	await until(() => root.querySelector("li[aria-hidden=true]") === null && seen(root).join() === names(root).join(), "it settles there")
	await commands.dragBy("[aria-label='Resize Open tickets']", column, row)
	await until(() => said(root) === "Kept: Open tickets: width 2, height 2", "it's sized")
	await until(() => seen(root).join() === names(root).join(), "the rest makes room")
})

it("puts a dragged card back with Escape", async () => {
	const { root } = await open(1000)
	await commands.pointTo("[aria-label='Move Signups']", 1)
	await commands.press(true)
	await commands.pointTo("[aria-label='Move Top pages']", 6)
	await until(() => root.querySelector("li[aria-hidden=true]") !== null, "the landing place shows")
	await userEvent.keyboard("{Escape}")
	await until(() => said(root) === "Signups is back where it was", "Escape ends the drag")
	await commands.press(false)
	expect(names(root)[1]).toBe("Signups")
	expect(cardOf(root, "Signups").style.translate).toBe("")
})

it("moves the way the arrow and the pointer point in right-to-left text, from a layout put right", async () => {
	const m = mount(DashboardGridWorstCase, {}, { width: 1000 })
	mounted.push(m)
	const move = await find(m.root, "[aria-label='Move J']")
	const start = box(m.root, "J").left
	move.focus()
	await userEvent.keyboard("{ArrowLeft}")
	await until(() => said(m.root).startsWith("J: column 2"), "Left is one column on")
	await userEvent.keyboard("{Enter}")
	await until(() => box(m.root, "J").left < start - 200, "it goes left")
	await commands.dragBy("[aria-label='Move J']", 250, 0)
	await until(() => said(m.root).startsWith("Kept: J: column 1"), "a drag right goes back")
})

it("draws fewer columns in a narrow container, without handles and in the same order", async () => {
	for (const [width, columns] of [[1000, 4], [500, 2], [340, 1]] as const) {
		const { root } = await open(width)
		const cards = [...root.querySelectorAll("ul[aria-label='This week'] > li")]
		await until(() => new Set(cards.map((card) => Math.round(card.getBoundingClientRect().left))).size === columns, `${columns} columns at ${width}px`)
		expect(seen(root), `order at ${width}px`).toEqual(names(root))
		expect(getComputedStyle(await find(root, "[aria-label='Move Signups']")).display).toBe(columns === 4 ? "grid" : "none")
		for (const card of cards) expect(card.getBoundingClientRect().right).toBeLessThanOrEqual(root.getBoundingClientRect().right + 1)
		await mounted.pop()?.dispose()
	}
})

it("gives a finger 44px handles", async () => {
	await commands.touchScreen(true)
	try {
		const { root } = await open(1000)
		for (const name of ["Move Signups", "Resize Signups"]) {
			const handle = await find(root, `[aria-label='${name}']`)
			const reach = getComputedStyle(handle, "::after")
			await until(() => parseFloat(reach.width) >= 44 && parseFloat(reach.height) >= 44, `${name} is 44px`)
			expect(getComputedStyle(handle).touchAction).toBe("none")
		}
	} finally {
		await commands.touchScreen(false)
	}
})
