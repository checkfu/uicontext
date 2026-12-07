import { HtmlServer } from "effect/ui/html"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { flagships, moreApps } from "../www/src/landing/apps.ts"
import { Landing } from "../www/src/Landing.ts"
import { templateRoot } from "../www/src/templateRoots.ts"

// The home page is the apps: the server renders the hero's app and every card in full, so the page
// reads complete before any script runs.

const islandHtml = (html: string, id: string) => {
	const start = html.indexOf(`data-app-island="${id}"`)
	if (start === -1) return ""
	const next = html.indexOf("data-app-island=", start + 1)
	return html.slice(start, next === -1 ? undefined : next)
}
const textOf = (html: string) => html.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ").trim()

describe("landing page", () => {
	it("renders the hero's app and every other template's card on the server", { timeout: 120_000 }, async () => {
		// the build loads every app's code before it renders; so does this test, so the budget is the apps' own
		await Promise.all([...flagships, ...moreApps].map((app) => templateRoot(app.slug).preload()))
		const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Landing, {}, { budget: "10 seconds" }))
		const hero = islandHtml(html, `hero:${flagships[0]!.slug}`)
		expect(textOf(hero)).toContain("New issue")
		for (const app of moreApps) {
			const card = islandHtml(html, `card:${app.slug}`)
			expect(card, app.slug).not.toContain("data-app-wait")
			// the app with its sample data, not a loading state
			expect(card, app.slug).not.toContain('aria-busy="true"')
			expect(textOf(card).length, app.slug).toBeGreaterThan(200)
		}
		// the tabs name every flagship, in order
		const tabs = [...html.matchAll(/role="tab"[^>]*>(?:<svg.*?<\/svg>)?<span>([^<]+)<\/span>/gu)].map((match) => match[1])
		expect(tabs).toEqual(flagships.map((app) => app.name))
	})
})
