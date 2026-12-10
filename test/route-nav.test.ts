import { describe, expect, it } from "vitest"
import { RouteNav } from "../src/RouteNav.ts"
import { serverHtml } from "./kit-harness.ts"

const items = [
	{ id: "list", label: "List", href: "/team/eng?view=list" },
	{ id: "board", label: "Board", href: "/team/eng?view=board#work" },
]

describe("RouteNav", () => {
	it("prints native links in supplied order, followed by separate actions", async () => {
		const html = await serverHtml((h) => h.div.children(
			RouteNav(h, { label: "Team views", items, current: "board" }),
			h.button.attr("type", "button").children("Add table"),
		))
		expect(html).toMatch(/<nav aria-label="Team views"[^>]*><a href="\/team\/eng\?view=list"[^>]*>List<\/a><a href="\/team\/eng\?view=board#work" aria-current="page"[^>]*>Board<\/a><\/nav><button type="button">Add table<\/button>/u)
		expect(html.match(/aria-current="page"/gu)).toHaveLength(1)
	})

	it("omits the current marker when the current route is outside the group", async () => {
		const html = await serverHtml((h) => RouteNav(h, { label: "Team views", items, current: "settings" }))
		expect(html).not.toContain("aria-current")
	})
})
