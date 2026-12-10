import assert from "node:assert/strict"

export async function run({ page, baseURL }) {
	const journeys = []
	for (const panel of ["independent", "shared"]) {
		for (const theme of ["light", "dark"]) {
			await page.goto(`${baseURL}/?panel=${panel}&theme=${theme}`)
			const list = page.getByRole("tablist", { name: "Views" })
			const first = list.getByRole("tab", { name: "All records", exact: true })
			const second = list.getByRole("tab", { name: "Filtered records", exact: true })
			const firstPanel = page.getByRole("tabpanel", { name: "All records", exact: true })
			const secondPanel = page.getByRole("tabpanel", { name: "Filtered records", exact: true })
			const draft = firstPanel.getByRole("textbox", { name: "Draft" })
			const original = await draft.elementHandle()
			await draft.fill("Keep this draft")
			assert.equal(await list.getByRole("button").count(), 0)
			assert.equal(await first.evaluate((node) => getComputedStyle(node).minHeight), "28px")
			await first.focus()
			await page.keyboard.press("ArrowRight")
			await page.waitForFunction((id) => document.activeElement?.id === id, await second.getAttribute("id"))
			assert.equal(await first.getAttribute("aria-selected"), "true")
			await page.keyboard.press("Enter")
			await secondPanel.getByText("One record").waitFor()
			assert.equal(await second.getAttribute("aria-controls"), await secondPanel.getAttribute("id"))
			assert.equal(await original.evaluate((node) => node.isConnected), true)
			assert.equal(await original.evaluate((node) => node.closest("[role=tabpanel]").hasAttribute("inert")), panel === "independent")
			assert.equal(await secondPanel.getByRole("textbox").inputValue(), panel === "shared" ? "Keep this draft" : "")
			await page.keyboard.press("Home")
			await page.waitForFunction((id) => document.activeElement?.id === id, await first.getAttribute("id"))
			await page.keyboard.press("Space")
			await firstPanel.waitFor()
			assert.equal(await draft.inputValue(), "Keep this draft")
			assert.equal(await original.evaluate((node) => node === document.querySelector('[role=tabpanel]:not([inert]) input')), true)
			await page.keyboard.press("Tab")
			assert.equal(await page.getByRole("button", { name: "Add view" }).evaluate((node) => node === document.activeElement), true)
			journeys.push({ name: `Controlled ${panel} tabs in ${theme} mode`, passed: true })
		}
	}
	return { journeys }
}
