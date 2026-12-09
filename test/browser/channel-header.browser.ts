import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { commands } from "vitest/browser"
import { ChannelHeader } from "../../src/ChannelHeader.ts"
import { find, mount } from "./harness.ts"

// ChannelHeader on a touch screen: the tabs' labels stand evenly apart, short ones ("List", "Pins")
// included, and each is still a whole target.

const Host = Html.component({ name: "ChannelHeaderTabsHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		ChannelHeader(h, {
			props: {
				name: "general", kind: "public", call: null, notify: "all", muted: false,
				tab: "messages", tabs: ["messages", "canvas", "list", "files", "pins"],
			},
		}),
})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	await commands.touchScreen(false)
})

it("spaces the tabs evenly on a touch screen, each a whole target", async () => {
	await commands.touchScreen(true)
	expect(matchMedia("(pointer: coarse)").matches).toBe(true)
	const mounted = mount(Host, {}, { width: 390 })
	dispose = mounted.dispose
	await find(mounted.root, "[role=tab]")
	const tabs = [...mounted.root.querySelectorAll<HTMLElement>("[role=tab]")]
	const label = (tab: HTMLElement) => {
		const range = document.createRange()
		range.selectNodeContents(tab.firstChild!)
		return range.getBoundingClientRect()
	}
	const gaps = tabs.slice(1).map((tab, i) => label(tab).left - label(tabs[i]!).right)
	expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1)
	for (const tab of tabs) expect(tab.getBoundingClientRect().width).toBeGreaterThanOrEqual(40)
})
