import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { PublishPost } from "../../www/src/examples/button-group/demo.ts"
import { ButtonGroupWorstCase } from "../../www/src/examples/button-group/worst-case.ts"
import { find, mount, until } from "./harness.ts"

// A split button by real input, and how its halves meet in both reading directions.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const halves = (group: Element) => {
	const [main, more] = group.querySelectorAll<HTMLButtonElement>(":scope button")
	if (main === undefined || more === undefined) throw new Error("A split button has two halves.")
	return { main, more }
}

it("presses the main action, and picks an alternative from the keyboard", async () => {
	const m = mount(PublishPost, {}, { width: 600 })
	mounted.push(m)
	const { main, more } = halves(await find(m.root, "[role=group][aria-label=Publish]"))
	expect(more.getAttribute("aria-label")).toBe("More ways to publish")
	await userEvent.click(main)
	await until(() => m.root.textContent?.includes("Published to everyone.") === true, "the main action runs")
	main.focus()
	await userEvent.keyboard("{Tab}")
	expect(document.activeElement).toBe(more)
	// the focused half lies above the one it laps, so its ring is whole
	expect(getComputedStyle(more).zIndex).toBe("1")
	await userEvent.keyboard("{Enter}")
	await until(() => document.activeElement?.textContent === "Publish to your team", "the menu opens on its first item")
	await userEvent.keyboard("{ArrowDown}{Enter}")
	await until(() => m.root.textContent?.includes("Scheduled for Monday") === true, "the alternative is picked")
	await until(() => document.activeElement === more, "focus goes back to the menu half")
})

it("squares off where the halves meet, laps one border and stays inside a narrow column", async () => {
	const m = mount(ButtonGroupWorstCase, {}, { width: 240 })
	mounted.push(m)
	await find(m.root, "[role=group]")
	for (const [dir, inner, outer] of [["ltr", "Left", "Right"], ["rtl", "Right", "Left"]] as const) {
		const group = await find(m.root, `[dir=${dir}] > [role=group]`)
		const { main, more } = halves(group)
		const [a, b] = [main.getBoundingClientRect(), more.getBoundingClientRect()]
		expect(dir === "ltr" ? a.right - b.left : b.right - a.left).toBeCloseTo(1, 1)
		expect(getComputedStyle(more)[`borderTop${inner}Radius`]).toBe("0px")
		expect(getComputedStyle(more)[`borderTop${outer}Radius`]).not.toBe("0px")
		expect(getComputedStyle(main)[`borderTop${outer}Radius`]).toBe("0px")
		expect(b.width).toBeCloseTo(b.height, 0)
		expect(group.getBoundingClientRect().width).toBeLessThanOrEqual(240)
		expect(group.scrollWidth).toBeLessThanOrEqual(group.clientWidth + 1)
	}
})
