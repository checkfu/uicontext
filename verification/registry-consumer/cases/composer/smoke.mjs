import assert from "node:assert/strict"

export async function run({ page }) {
	const draft = page.getByRole("textbox", { name: "Message" })
	const output = page.locator("output")
	const request = () => output.getAttribute("data-request")
	const resolve = (name) => page.getByRole("button", { name, exact: true }).click()
	const draftMatches = (text, readonly) =>
		draft.evaluate((element, expected) => element.value === expected.text && element.readOnly === expected.readonly, { text, readonly })

	await draft.fill("Review the changes.")
	await draft.press("Enter")
	await page.waitForFunction(() => document.querySelector("output").dataset.request.length > 0)
	const first = await request()
	assert.match(first, /^[a-f0-9]{32}\.0$/u)
	assert(await draftMatches("Review the changes.", true))
	await resolve("Refuse")
	await page.getByRole("alert").waitFor()
	assert(await draftMatches("Review the changes.", false))

	await draft.fill("Review the final changes.")
	await page.getByRole("button", { name: "Send", exact: true }).click()
	await page.waitForFunction((last) => document.querySelector("output").dataset.request !== last, first)
	assert.match(await request(), /^[a-f0-9]{32}\.1$/u)
	await resolve("Accept")
	await page.waitForFunction(() => document.querySelector("textarea").value === "")
	assert(await draftMatches("", false))
	return { journeys: [{ name: "installed Composer retains a refusal and accepts a correlated retry", passed: true }] }
}
