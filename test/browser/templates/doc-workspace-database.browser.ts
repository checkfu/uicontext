import { Layer } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { DocWorkspace } from "../../../src/templates/doc-workspace/App.ts"
import { DocWorkspaceRoute } from "../../../src/templates/doc-workspace/routes.ts"
import { SampleLatency } from "../../../src/templates/shared/sample.ts"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { BlocksView } from "../../../src/EditorBlocks.ts"
import { blockHeight } from "../../../src/templates/doc-workspace/components/DatabaseLazy.ts"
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
		expect(blockHeight(collectionsSeed(sampleTimeAt(Date.now())).roadmap!)).toBeCloseTo(final, -0.5)
		await dispose()
		const copy = mount(Copy, { height: final })
		dispose = copy.dispose
		const card = await find(copy.root, '[data-block="db"]')
		expect(Math.round(card.getBoundingClientRect().height)).toBe(final)
	})
})
