import { Option } from "effect"
import { describe, expect, it } from "vitest"
import { loadsCode, SiteRoute } from "../www/src/Site.ts"

// The router scrolls to a link's `#hash` as the navigation settles. A page that loads no code is
// drawn in that same update, so `/docs/installation#native` lands on its section from any page.

const route = (path: string) => Option.getOrThrow(SiteRoute.parse(path))

describe("site navigation", () => {
	it("draws the guides at once, and waits only for pages with code to load", () => {
		for (const path of ["/docs", "/docs/installation", "/docs/updating", "/docs/testing"]) expect(loadsCode(route(path)), path).toBe(false)
		for (const path of ["/", "/docs/components/button", "/blocks/email", "/themes"]) expect(loadsCode(route(path)), path).toBe(true)
	})

	it("keeps a preview's fixture when its link ends in a slash", () => {
		// the server answers a link with a trailing slash with a redirect to the route as printed
		for (const [link, to] of [
			["/blocks/agent-studio/preview/?fixture=huge", "/blocks/agent-studio/preview?fixture=huge"],
			["/blocks/bot-console/preview/bots/?fixture=worst", "/blocks/bot-console/preview/bots?fixture=worst"],
		] as const) {
			const resolved = Option.getOrThrow(SiteRoute.resolve(link))
			expect(resolved.redirected ? SiteRoute.print(resolved.route) : link, link).toBe(to)
		}
	})
})
