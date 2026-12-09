import { readFileSync } from "node:fs"
import { HtmlServer } from "effect/ui/html"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { StandaloneStarter } from "../www/src/Starters.ts"

// a budget of 0 renders before the template's code arrives; the default 500 ms let a fast machine load it
const render = (props: { readonly slug: "issue-tracker" | "team-chat"; readonly at?: string }) =>
	Effect.runPromise(HtmlServer.renderToHtml(StandaloneStarter, props, { budget: 0 })).then(({ html }) => html)

describe("a template's preview before its code arrives", () => {
	it("draws the app's frame and grey rows, not a line of text", async () => {
		for (const slug of ["issue-tracker", "team-chat"] as const) {
			const html = await render({ slug })
			expect(html).toContain("data-preview-skeleton")
			expect(html).toContain("Loading preview")
			expect(html).not.toContain("Loading preview…")
		}
	})

	it("covers a linked screen's hidden first screen until the page is live", async () => {
		const html = await render({ slug: "issue-tracker", at: "/cycles" })
		// the template's own placeholder and the cover over it
		expect(html.match(/data-preview-skeleton/gu)?.length).toBeGreaterThanOrEqual(2)
		// index.html hides the first screen's markup, never the placeholder
		expect(readFileSync("www/index.html", "utf8")).toContain("> :not([data-preview-skeleton]) { visibility: hidden }")
	})
})
