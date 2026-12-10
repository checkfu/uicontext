import assert from "node:assert/strict"

export async function run({ page, baseURL }) {
	await page.addInitScript(() => {
		const escapes = []
		let cancels = 0
		document.addEventListener("keydown", (event) => {
			if (event.key === "Escape") escapes.push(event)
		}, true)
		document.addEventListener("cancel", (event) => {
			if (event.isTrusted && event.target instanceof HTMLDialogElement) cancels++
		}, true)
		window.escapeTrace = () => ({
			cancels, escapes: escapes.map((event) => ({ trusted: event.isTrusted, prevented: event.defaultPrevented })),
		})
	})
	const trace = () => page.evaluate(() => window.escapeTrace())
	const settle = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
	const journeys = []
	const failures = []
	for (const composition of ["menu", "detail"]) {
		for (const theme of ["light", "dark"]) {
			for (const mode of ["filter", "highlighted", "option", "select"]) {
				const name = `${composition} inside Dialog, ${theme}, ${mode}`
				try {
					await page.goto(`${baseURL}/?composition=${composition}&theme=${theme}`)
					const opener = await page.getByRole("button", { name: "Expand record" }).elementHandle()
					await opener.click()
					const dialog = page.getByRole("dialog", { name: "Expanded record" })
					assert.equal(await dialog.evaluate((node) => getComputedStyle(node).colorScheme), theme)
					const trigger = await dialog.getByRole("button", { name: "Stage: Todo", exact: true }).elementHandle()
					await trigger.click()
					const filter = dialog.getByRole("searchbox", { name: "Set stage…" })
					const option = dialog.getByRole("menuitem", { name: "In Progress", exact: true })
					await option.waitFor()
					await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Set stage…")
					await settle()
					if (mode === "highlighted") {
						const previous = await filter.getAttribute("aria-activedescendant")
						await page.keyboard.press("ArrowDown")
						await page.waitForFunction((old) => {
							const active = document.activeElement?.getAttribute("aria-activedescendant")
							return active != null && active !== old && document.activeElement?.getAttribute("aria-label") === "Set stage…"
						}, previous)
					}
					if (mode === "option") {
						await option.focus()
						assert.equal(await option.evaluate((node) => node === document.activeElement), true)
					}
					if (mode === "select") {
						await page.keyboard.type("Pro")
						assert.equal(await filter.inputValue(), "Pro")
						await dialog.getByRole("menuitem", { name: "Todo", exact: true }).waitFor({ state: "hidden" })
						await option.waitFor()
						await page.keyboard.press("ArrowDown")
						await page.waitForFunction(() => {
							const id = document.activeElement?.getAttribute("aria-activedescendant")
							const row = id ? document.getElementById(id)?.cloneNode(true) : null
							// the picker's row also holds its digit and check, hidden from readers
							row?.querySelectorAll("[aria-hidden=true]").forEach((mark) => mark.remove())
							return row?.textContent?.trim() === "In Progress"
						})
						await page.keyboard.press("Enter")
						await dialog.getByRole("button", { name: "Stage: In Progress", exact: true }).waitFor()
						assert.equal(await page.locator("output").textContent(), "1")
						assert.equal((await trace()).cancels, 0)
					} else {
						await page.keyboard.press("Escape")
						await settle()
						assert.deepEqual(await trace(), { cancels: 0, escapes: [{ trusted: true, prevented: true }] }, "first Escape closes only the menu")
						assert.equal(await page.locator("output").textContent(), "0")
					}
					assert.equal(await dialog.isVisible(), true, "the dialog stays open after the menu closes")
					assert.equal(await dialog.getAttribute("aria-modal"), "true")
					await filter.waitFor({ state: "hidden" })
					await page.waitForFunction((node) => node.isConnected && node === document.activeElement, trigger)
					await page.keyboard.press("Escape")
					await dialog.waitFor({ state: "hidden" })
					assert.equal(await page.getByRole("dialog", { name: "Expanded record" }).count(), 0, "Escape after the menu closes closes the dialog")
					await page.waitForFunction((node) => node === document.activeElement, opener)
					journeys.push({ name, passed: true })
				} catch (error) {
					const active = await page.evaluate(() => ({
						name: document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName,
						menuOpen: Boolean(document.querySelector("[popover]:popover-open")),
					}))
					failures.push(`${name} (${JSON.stringify(active)}): ${error.stack ?? error}`)
				}
			}
		}
	}
	assert.equal(failures.length, 0, failures.join("\n"))
	return { journeys }
}
