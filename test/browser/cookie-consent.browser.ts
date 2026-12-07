import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { ShopConsent } from "../../www/src/examples/cookie-consent/demo.ts"
import { mount, until } from "./harness.ts"

// Cookie consent by real input: choose, save, reopen from the footer, and leave with Escape.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const button = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text)!

it("customizes, saves, reopens from Cookie settings and closes with Escape", async () => {
	const m = mount(ShopConsent, {}, { width: 800 })
	mounted.push(m)
	const text = () => m.root.textContent ?? ""
	await until(() => text().includes("Reject all"), "the notice shows on a first visit")
	expect(document.activeElement?.closest("section")).toBeNull()
	await userEvent.click(button(m.root, "Customize"))
	await until(() => document.activeElement?.textContent === "Your cookie choices", "the choices take focus")
	const analytics = m.root.querySelector<HTMLButtonElement>("[role=switch][aria-labelledby$='analytics-label']")!
	await userEvent.click(analytics)
	await userEvent.click(button(m.root, "Save choices"))
	await until(() => text().includes("Allowed: Necessary, Analytics.") && !text().includes("Save choices"), "saving stores the choice and hides it")
	await userEvent.click(button(m.root, "Cookie settings"))
	await until(() => text().includes("Your cookie choices"), "Cookie settings brings the choices back")
	expect(m.root.querySelector("[role=switch][aria-labelledby$='analytics-label']")?.getAttribute("aria-checked")).toBe("true")
	await userEvent.keyboard("{Escape}")
	await until(() => !text().includes("Your cookie choices"), "Escape closes them")
	await userEvent.click(button(m.root, "Forget my choice"))
	await until(() => text().includes("Reject all"), "forgetting asks again")
	await userEvent.click(button(m.root, "Reject all"))
	await until(() => text().includes("Allowed: Necessary."), "Reject all keeps only the needed kind")
})
