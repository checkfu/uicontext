import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { page } from "vitest/browser"
import { color } from "../../src/tokens.stylex.ts"
import { Sections } from "../../www/src/examples/app-frame/sections.ts"
import { find, mount, until } from "./harness.ts"

// The frame's calm shape: the page in an inset card a small gap from the sidebar, a rail of sections
// beside a narrower sidebar whose heading lines up with the page's header, and the current link in
// the hover fill. On a phone the rail is a tab bar a finger can use.

const Host = Html.component({ name: "CalmFrameHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: {},
	view: (h) => h.div.attrs({ style: "height: 100%" }).children(Sections(h)),
})

let dispose = async () => {}
afterEach(() => dispose())

const box = (element: Element) => element.getBoundingClientRect()
const middle = (element: Element) => box(element).top + box(element).height / 2

it("insets the page beside a rail and a narrower sidebar, with the heading on the header's line", async () => {
	const mounted = mount(Host, {}, { width: 1100, height: 520 })
	dispose = mounted.dispose
	const main = await find(mounted.root, '[data-shell-region="main"]')
	const card = main.parentElement!
	const sidebar = await find(mounted.root, '[data-shell-region="sidebar"]')
	const rail = await find(mounted.root, 'nav[aria-label="Sections"]')
	// the theme's styles arrive with the page's modules
	await until(() => getComputedStyle(card).borderTopLeftRadius === "12px", "the card's corner")
	await until(() => Math.round(box(sidebar).width) === 226, "the context sidebar's width")
	expect(Math.round(box(rail).width)).toBe(48)
	expect(Math.round(box(card).left - box(sidebar).right)).toBe(4)
	const heading = page.getByRole("heading", { name: "Home", level: 2 }).element()
	const header = main.querySelector("header")!
	expect(Math.abs(middle(heading) - middle(header))).toBeLessThanOrEqual(1)
	// the current section's button sits on the same line
	const home = page.getByRole("link", { name: "Home" }).element()
	expect(home.getAttribute("aria-current")).toBe("page")
	expect(Math.abs(middle(home) - middle(header))).toBeLessThanOrEqual(1)
	// the current link is in the hover fill, nothing brighter
	const probe = document.createElement("i")
	probe.style.backgroundColor = color.hover
	sidebar.append(probe)
	const issues = page.getByRole("link", { name: "Issues" }).element()
	expect(getComputedStyle(issues).backgroundColor).toBe(getComputedStyle(probe).backgroundColor)
	expect(getComputedStyle(issues).fontSize).toBe("13px")
})

it("turns the rail into a tab bar along the bottom on a phone, each tab a finger tall", async () => {
	const mounted = mount(Host, {}, { width: 390, height: 700 })
	dispose = mounted.dispose
	const main = await find(mounted.root, '[data-shell-region="main"]')
	const rail = await find(mounted.root, 'nav[aria-label="Sections"]')
	await until(() => box(rail).top >= box(main).bottom - 1, "the rail under the page")
	expect(Math.round(box(rail).width)).toBe(390)
	for (const name of ["Home", "Code", "Docs", "Agents"]) {
		const tab = page.getByRole("link", { name }).element()
		expect(box(tab).height).toBeGreaterThanOrEqual(44)
		expect(tab.textContent).toBe(name)
		expect(box(tab.querySelector("span")!).width).toBeGreaterThan(1)
	}
})
