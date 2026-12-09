import { expect, it, vi } from "vitest"
import { userEvent } from "vitest/browser"
import "../../src/Truncated.ts"
import { until } from "./harness.ts"

// Text cut short gets its whole text as a title once the pointer rests on it. Rows sliding under a
// still pointer, as a list scrolls, don't each force a layout to check.

it("titles text cut short once the pointer rests, without measuring every row that passes under it", async () => {
	const list = document.createElement("div")
	for (let i = 0; i < 50; i++) {
		const row = document.createElement("div")
		row.textContent = `Row ${i}: a name long enough to be cut short in a narrow column`
		row.style.cssText = "width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap"
		list.append(row)
	}
	document.body.append(list)
	const measured = vi.spyOn(window, "getComputedStyle")
	for (const row of list.children) row.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }))
	expect(measured.mock.calls.length).toBe(0)
	measured.mockRestore()
	const last = list.lastElementChild as HTMLElement
	await userEvent.hover(last)
	await until(() => last.title.startsWith("Row 49: a name long enough"), "the resting row gets its title")
	list.remove()
})
