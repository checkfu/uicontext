import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { TargetDate } from "../../www/src/examples/date-picker/target-date.ts"
import { find, mount, until } from "./harness.ts"

// A date picker that takes spans: the field shows the span, the switch moves between days, months,
// quarters, halves and years, the box takes "H1 2028", and a quick pick sets a day.

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

it("picks a quarter, a typed half-year and a quick pick, and the field shows each", async () => {
	const mounted = mount(TargetDate, {}, { width: 720, height: 760 })
	dispose = mounted.dispose
	const field = await find<HTMLButtonElement>(mounted.root, "button[aria-haspopup=dialog]")
	expect(field.textContent).toBe("Q1 2027")
	field.click()
	await until(() => document.querySelector("[role=group][aria-label=Quarter]") !== null, "it opens on the value's quarters")
	expect(document.querySelector("[aria-label='Q1 2027']")?.getAttribute("aria-pressed")).toBe("true")
	await page.getByRole("button", { name: "Q3 2027" }).click()
	await until(() => field.textContent === "Q3 2027", "a quarter is picked")
	field.click()
	await page.getByRole("button", { name: "Month", exact: true }).click()
	await until(() => document.querySelector("[role=group][aria-label=Month]") !== null, "the switch shows months")
	await page.getByPlaceholder(/Try/u).fill("H1 2028")
	await until(() => document.querySelector("[role=group][aria-label=Half-year]") !== null, "typing a half-year shows halves")
	await userEvent.keyboard("{Enter}")
	await until(() => field.textContent === "H1 2028", "Enter picks what's typed")
	field.click()
	await page.getByRole("button", { name: "End of this week" }).click()
	await until(() => field.textContent === "Dec 5, 2026", "a quick pick sets a day")
})
