import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { SessionTimeoutWorstCase } from "../../www/src/examples/session-timeout/worst-case.ts"
import { mount, spokenName, until } from "./harness.ts"

// Session timeout by real input: the warning takes focus and counts down, Escape asks to stay, and
// the end says so once and offers Sign in again.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => spokenName(b) === text && b.checkVisibility())
const dialog = () => [...document.querySelectorAll<HTMLElement>("[role=alertdialog]")].find((d) => d.checkVisibility())

it("counts down in the reader's digits and asks to stay on Escape", async () => {
	const m = mount(SessionTimeoutWorstCase, {}, { width: 600 })
	mounted.push(m)
	await userEvent.click(button("An hour left, in Arabic")!)
	await until(() => dialog()?.textContent?.includes("Are you still there?") === true, "the warning opens")
	await until(() => dialog()!.contains(document.activeElement), "the warning takes focus")
	expect(dialog()!.textContent).toMatch(/١:٠٢:٠[٠-٥]/u)
	await userEvent.keyboard("{Escape}")
	await until(() => button("Staying signed in…") !== undefined, "Escape asks to stay, and the button waits")
	expect(dialog()).toBeDefined()
})

it("says the session ended, once, and offers Sign in again", async () => {
	const m = mount(SessionTimeoutWorstCase, {}, { width: 600 })
	mounted.push(m)
	await userEvent.click(button("Three seconds left")!)
	await until(() => dialog()?.textContent?.includes("Are you still there?") === true, "the warning opens at once")
	await until(() => dialog()?.textContent?.includes("You’ve been signed out") === true, "the end replaces the warning")
	await userEvent.click(button("Sign in again")!)
	await until(() => dialog() === undefined, "Sign in again closes it")
})
