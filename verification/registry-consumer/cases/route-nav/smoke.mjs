import assert from "node:assert/strict"

export async function run({ page, baseURL }) {
	const journeys = []
	for (const theme of ["light", "dark"]) {
		await page.goto(`${baseURL}/?theme=${theme}`)
		const nav = page.getByRole("navigation", { name: "Layouts" })
		const grid = nav.getByRole("link", { name: "Project grid", exact: true })
		const board = nav.getByRole("link", { name: "Planning board", exact: true })
		const calendar = nav.getByRole("link", { name: "Delivery calendar", exact: true })
		const add = page.getByRole("button", { name: "Add table" })
		const current = nav.locator('a[aria-current="page"]')
		assert.equal(await current.getAttribute("href"), `/?theme=${theme}&view=grid#layout`)
		assert.equal(await nav.getByRole("button").count(), 0)
		assert.deepEqual(await nav.locator('a > span[aria-hidden="true"]').allTextContents(), ["▦", "▥", "▣"])
		assert.equal(await nav.evaluate((node) => node.scrollWidth > node.clientWidth && getComputedStyle(node).flexWrap === "nowrap"), true)
		for (const link of [grid, board, calendar]) {
			assert.equal(await link.evaluate((node) => node instanceof HTMLAnchorElement && node.getBoundingClientRect().height === 28), true)
		}
		assert.equal(await grid.evaluate((node) => getComputedStyle(node).backgroundColor), theme === "light" ? "rgb(255, 255, 255)" : "rgb(19, 26, 48)")
		assert.equal(await board.evaluate((node) => getComputedStyle(node).color), theme === "light" ? "rgb(34, 59, 112)" : "rgb(221, 231, 255)")
		assert.equal(await board.locator("span").evaluate((node) => getComputedStyle(node).color), theme === "light" ? "rgb(28, 86, 183)" : "rgb(150, 185, 255)")
		await board.hover()
		// the hover color eases in; wait for it to settle before reading it
		const hovered = theme === "light" ? "rgb(206, 219, 250)" : "rgb(53, 67, 106)"
		await board.evaluate((node, expected) => new Promise((resolve) => {
			const start = performance.now()
			const check = () => getComputedStyle(node).backgroundColor === expected || performance.now() - start > 2000 ? resolve() : requestAnimationFrame(check)
			check()
		}), hovered)
		assert.equal(await board.evaluate((node) => getComputedStyle(node).backgroundColor), hovered)
		await page.keyboard.press("Tab")
		assert.equal(await grid.evaluate((node) => node === document.activeElement && getComputedStyle(node).outlineWidth === "2px"), true)
		await page.keyboard.press("Tab")
		assert.equal(await board.evaluate((node) => node === document.activeElement), true)
		await page.keyboard.press("Tab")
		assert.equal(await calendar.evaluate((node) => node === document.activeElement && node.parentElement.scrollLeft > 0), true)
		await page.keyboard.press("Tab")
		assert.equal(await add.evaluate((node) => node === document.activeElement), true)
		await page.keyboard.press("Shift+Tab")
		await page.keyboard.press("Enter")
		await page.waitForURL(`${baseURL}/?theme=${theme}&view=calendar#layout`)
		assert.equal(await current.getAttribute("href"), `/?theme=${theme}&view=calendar#layout`)
		journeys.push({ name: `Styled route links, decorative glyphs and keyboard navigation in ${theme} mode`, passed: true })
	}
	return { journeys }
}
