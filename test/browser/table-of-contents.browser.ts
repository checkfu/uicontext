import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { BlogPostPreview } from "../../www/src/block-previews/marketing/Content.ts"
import { ConnectGuide } from "../../www/src/examples/table-of-contents/demo.ts"
import { find, mount, until } from "./harness.ts"

// The current heading, followed as a panel and as the whole page scroll.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
	window.scrollTo(0, 0)
})

const Guide = Html.component({ name: "Guide", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => ConnectGuide(h) })

const current = (root: ParentNode) => [...root.querySelectorAll("nav [aria-current]")].map((link) => link.textContent)

it("marks the heading reached as a panel scrolls, and the last one at its end", async () => {
	const m = mount(Guide, {}, { width: 700 })
	mounted.push(m)
	const panel = await find(m.root, "[role=region]")
	await until(() => current(m.root).join() === "Before you start", "the first heading is current before any scroll")
	const scopes = await find(m.root, "#guide-scopes")
	panel.scrollTop += scopes.getBoundingClientRect().top - panel.getBoundingClientRect().top
	await until(() => current(m.root).join() === "What it can read", "the heading at the top is current")
	const list = await find(m.root, "nav ul")
	const link = await find(m.root, "nav a[aria-current]")
	expect(list.style.getPropertyValue("--rail-y")).toBe(`${link.offsetTop}px`)
	panel.scrollTop = panel.scrollHeight
	await until(() => current(m.root).join() === "When it stops working", "the last heading is current at the end")
	panel.scrollTop = 0
	await until(() => current(m.root).join() === "Before you start", "and the first again at the top")
})

it("follows the page in the blog post block, by a press too", async () => {
	const m = mount(BlogPostPreview, {}, { width: 1200 })
	mounted.push(m)
	const links = async () => [...(await find(m.root, "nav")).querySelectorAll<HTMLAnchorElement>("a")]
	await until(() => current(m.root).length === 1, "one heading is current")
	const [, second] = await links()
	if (second === undefined) throw new Error("The post lists its sections.")
	await userEvent.click(second)
	await until(() => second.getAttribute("aria-current") === "location", "the pressed heading is current")
	expect(current(m.root)).toHaveLength(1)
})
