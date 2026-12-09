import { Layer } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { DocWorkspace } from "../../../src/templates/doc-workspace/App.ts"
import { DocWorkspaceRoute } from "../../../src/templates/doc-workspace/routes.ts"
import { SampleLatency } from "../../../src/templates/shared/sample.ts"
import { mount } from "../harness.ts"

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
			// from when the editor is live: the static copy before it is another matter
			if (block !== null && root.querySelector('[contenteditable="true"]') !== null) heights.push(Math.round(block.getBoundingClientRect().height))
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
	})
})
