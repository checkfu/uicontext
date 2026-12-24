import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { SignUpPreview } from "../../www/src/block-previews/saas/Auth.ts"
import { NewPassword } from "../../www/src/examples/password-input/demo.ts"
import { find, mount, until } from "./harness.ts"

// A password shown and hidden by real input, alone and in the sign-up block that draws it.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

it("shows what's typed, says what the next press does, and hides it again as it's sent", async () => {
	const m = mount(NewPassword, {}, { width: 400 })
	mounted.push(m)
	const input = await find<HTMLInputElement>(m.root, "input")
	const eye = await find<HTMLButtonElement>(m.root, "button[aria-controls=new-password]")
	expect([input.type, input.autocomplete, eye.getAttribute("aria-label")]).toEqual(["password", "new-password", "Show password"])
	await userEvent.type(input, "harbor lights")
	await userEvent.keyboard("{Tab}{Enter}")
	await until(() => input.type === "text" && eye.getAttribute("aria-label") === "Hide password", "the password shows")
	expect(document.activeElement).toBe(eye)
	expect(input.value).toBe("harbor lights")
	await userEvent.click(input)
	await userEvent.keyboard("{Enter}")
	await until(() => m.root.textContent?.includes("Password saved.") === true && input.type === "password", "it's sent hidden")
})

it("keeps the sign-up block's password for a password manager", async () => {
	const m = mount(SignUpPreview, {}, { width: 600 })
	mounted.push(m)
	const input = await find<HTMLInputElement>(m.root, "input[name=password]")
	expect([input.type, input.autocomplete]).toEqual(["password", "new-password"])
	await userEvent.click(await find(m.root, "button[aria-label='Show password']"))
	await until(() => input.type === "text", "the password shows")
})
