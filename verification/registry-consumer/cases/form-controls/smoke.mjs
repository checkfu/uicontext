import assert from "node:assert/strict"

export async function run({ page }) {
	const input = page.getByRole("textbox", { name: "Workflow name" })
	await page.getByText("Workflow name", { exact: true }).click()
	assert.equal(await input.evaluate((field) => field === document.activeElement), true)
	await input.pressSequentially("Daily digest")
	assert.equal(await input.inputValue(), "Daily digest")
	// the resting look: focus darkens the border with a transition, so read it blurred with the
	// transition off
	await input.blur()
	const styles = await input.evaluate((field) => {
		field.style.transition = "none"
		const { minBlockSize, borderTopColor } = getComputedStyle(field)
		return { minBlockSize, borderTopColor }
	})
	assert.deepEqual(styles, { minBlockSize: "36px", borderTopColor: "rgb(134, 134, 141)" }, "compiled FormControls styles")
	return { journeys: [{ name: "labeled native input and compiled StyleX", passed: true }] }
}
