import { Layer } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { DocWorkspace } from "../../../src/templates/doc-workspace/App.ts"
import { DocWorkspaceRoute } from "../../../src/templates/doc-workspace/routes.ts"
import { SampleLatency } from "../../../src/templates/shared/sample.ts"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { BlocksView } from "../../../src/EditorBlocks.ts"
import { blockHeight, MOST_IN_PAGE } from "../../../src/templates/doc-workspace/components/DatabaseLazy.ts"
import { hugeDatabasePage } from "../../../src/templates/doc-workspace/services/huge.ts"
import { collectionsSeed } from "../../../src/templates/doc-workspace/services/seed.ts"
import { sampleTimeAt } from "../../../src/templates/shared/sample.ts"
import { find, mount } from "../harness.ts"

/** The page as drawn before its editor is live, with a database block held at `height`. */
const Copy = Html.component({ name: "StaticCopy", props: Schema.Struct({ height: Schema.Number }), model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => BlocksView(h, { blocks: [{ id: "db", type: "database", content: [], embed: { kind: "database", id: "roadmap", title: "Roadmap 2027" } }], databaseHeights: { db: h.props.height } }),
})

// A database block in a page: while its views load (they come in their own module, the first time
// a page has one), it holds the size its view will have, so nothing below it moves. Its own file,
// so the views' module isn't loaded yet.

let dispose = async () => {}
afterEach(() => dispose())

describe("a database block loading", () => {
	it("keeps the height of its view while the view loads", async () => {
		const mounted = mount(DocWorkspace, { route: DocWorkspaceRoute.Page({ params: { id: "p-roadmap" } }) }, { width: 1280, height: 800, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		const heights: Array<number> = []
		let done = false
		const watch = () => {
			const block = root.querySelector<HTMLElement>("[data-database]")
			if (block !== null) heights.push(Math.round(block.getBoundingClientRect().height))
			if (!done) requestAnimationFrame(watch)
		}
		requestAnimationFrame(watch)
		// the views' module is fetched and compiled on first use: give it time
		await vi.waitFor(() => expect(document.querySelector("[data-database-for] table")).not.toBeNull(), { timeout: 30_000 })
		await new Promise((settle) => setTimeout(settle, 300))
		done = true
		const final = heights.at(-1)!
		expect(final).toBeGreaterThan(300)
		expect(heights.filter((height) => Math.abs(height - final) > 2)).toEqual([])
		// the page's copy before the editor is live holds the same size
		expect(blockHeight(collectionsSeed(sampleTimeAt(Date.now())).roadmap!, new Date().toISOString())).toBeCloseTo(final, -0.5)
		await dispose()
		const copy = mount(Copy, { height: final })
		dispose = copy.dispose
		const card = await find(copy.root, '[data-block="db"]')
		expect(Math.round(card.getBoundingClientRect().height)).toBe(final)
	})

	it("estimates a board's, a calendar's and a form's height before they load", async () => {
		const mounted = mount(DocWorkspace, { route: DocWorkspaceRoute.Page({ params: { id: "p-spec" } }) }, { width: 1280, height: 800, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		await vi.waitFor(() => expect(document.querySelector("[data-database-for] table")).not.toBeNull(), { timeout: 30_000 })
		const tasks = collectionsSeed(sampleTimeAt(Date.now())).tasks!
		const measured: Array<string> = []
		for (const [view, label] of [["board", "Board"], ["calendar", "Calendar"], ["form", "Request form"]] as const) {
			const tab = [...root.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent?.trim() === label)!
			tab.click()
			await new Promise((settle) => setTimeout(settle, 1500))
			const block = root.querySelector<HTMLElement>("[data-database]")!
			const drawn = Math.round(block.getBoundingClientRect().height)
			const estimate = Math.round(blockHeight({ ...tasks, view }, new Date().toISOString()))
			measured.push(`${view}: drawn ${drawn}, estimated ${estimate}`)
		}
		// within a few pixels, so nothing below the block moves when the view comes in
		expect(measured.filter((line) => { const [, drawn, estimate] = /drawn (\d+), estimated (\d+)/u.exec(line)!; return Math.abs(Number(drawn) - Number(estimate)) > 4 })).toEqual([])
	})

	it("draws only the records that show of a 10,000-record database in a page", async () => {
		const mounted = mount(DocWorkspace, { route: DocWorkspaceRoute.Page({ params: { id: hugeDatabasePage } }), fixture: "huge" }, { width: 1280, height: 800, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		await vi.waitFor(() => expect(document.querySelector("[data-database-for] table tbody tr")).not.toBeNull(), { timeout: 60_000 })
		const sizes: Array<string> = []
		for (const [view, label, item] of [["all", null, "tbody tr"], ["board", "Board", '[role="listitem"]']] as const) {
			if (label !== null) [...root.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent?.trim() === label)!.click()
			await vi.waitFor(() => expect(root.querySelectorAll(`[data-database-for] ${item}`).length).toBeGreaterThan(3), { timeout: 30_000 })
			await new Promise((settle) => setTimeout(settle, 500))
			const drawn = root.querySelectorAll(`[data-database-for] ${item}`).length
			const block = Math.round(root.querySelector<HTMLElement>("[data-database]")!.getBoundingClientRect().height)
			sizes.push(`${view}: ${drawn} drawn, block ${block}`)
			// a screenful and some overscan, never all 10,000; the rest scroll inside the block
			expect(drawn, sizes.join("; ")).toBeLessThan(200)
			expect(block, sizes.join("; ")).toBeLessThan(MOST_IN_PAGE + 200)
		}
	}, 120_000)
})
