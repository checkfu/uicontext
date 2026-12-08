import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { AppFrame, PageBar } from "../../src/AppFrame.ts"
import { find, mount, until } from "./harness.ts"

// On a phone the frame's top bar names the app beside the sidebar button; a page whose PageBar
// holds the button has no such bar, so the name never shows twice.

const shown = (el: Element | null | undefined) => el != null && el.getBoundingClientRect().width > 0

const Host = Html.component({ name: "Host", props: Schema.Struct({ ownBar: Schema.Boolean, ownHeading: Schema.optional(Schema.Boolean) }), model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		h.div.attrs({ style: "height: 100%" }).children(
			AppFrame(h, {
				app: { name: "Studio Ledger", mark: "S", href: "/" },
				agentId: "phone-bar",
				current: "home",
				sections: [{ items: [{ id: "home", label: "Home", href: "/" }] }],
				...(h.props.ownBar ? { sidebarId: "phone-bar-sidebar" } : {}),
				main: h.props.ownBar
					? h.div.children(
						PageBar(h, { trail: [{ label: "Billing", href: "/" }, { label: "Invoices" }], sidebarId: "phone-bar-sidebar", heading: h.props.ownHeading !== true }),
						h.props.ownHeading === true && h.h1.children("INV-2041"),
					)
					: h.h1.children("Invoices"),
			}),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const barName = (root: HTMLElement) =>
	[...root.querySelectorAll("span")].find((span) => span.textContent === "Studio Ledger" && span.closest("main, [role='main']") === null && span.closest("a") === null)

it("names the app beside the sidebar button on a phone", async () => {
	const mounted = mount(Host, { ownBar: false }, { width: 390, height: 700 })
	dispose = mounted.dispose
	await find(mounted.root, "h1")
	await until(() => shown(barName(mounted.root)), "the app's name in the top bar")
	const button = barName(mounted.root)!.parentElement!.querySelector("button")!
	expect(Math.abs(button.getBoundingClientRect().top - barName(mounted.root)!.getBoundingClientRect().top)).toBeLessThan(16)
})

it("hides the name on a wide frame", async () => {
	const mounted = mount(Host, { ownBar: false }, { width: 1200, height: 700 })
	dispose = mounted.dispose
	await find(mounted.root, "h1")
	expect(shown(barName(mounted.root))).toBe(false)
})

it("shows no bar when the page's PageBar holds the button", async () => {
	const mounted = mount(Host, { ownBar: true }, { width: 390, height: 700 })
	dispose = mounted.dispose
	await find(mounted.root, "nav")
	expect(shown(barName(mounted.root))).toBe(false)
})

it("makes the trail's last crumb the page's h1, unless the page draws its own", async () => {
	const bar = mount(Host, { ownBar: true }, { width: 1200, height: 700 })
	dispose = bar.dispose
	await find(bar.root, "nav")
	expect([...bar.root.querySelectorAll("h1")].map((h1) => h1.textContent)).toEqual(["Invoices"])
	await bar.dispose()
	const own = mount(Host, { ownBar: true, ownHeading: true }, { width: 1200, height: 700 })
	dispose = own.dispose
	await find(own.root, "nav")
	expect([...own.root.querySelectorAll("h1")].map((h1) => h1.textContent)).toEqual(["INV-2041"])
})
