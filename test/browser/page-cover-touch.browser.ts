import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { PageTitle } from "../../src/PageTitle.ts"
import { find, mount, until } from "./harness.ts"

// A page's cover on a touch screen: there's no hover, so its controls wait for a tap on the cover,
// and take no taps while unseen.

const Host = Html.component({ name: "CoverTouchHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		PageTitle(h, {
			props: { id: "wiki", title: "Wiki", icon: null, cover: "gradient:sand", body: "wiki-body" },
			onEmit: { RequestedTitle: () => undefined, RequestedIcon: () => undefined, RequestedCover: () => undefined },
		}),
})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	await commands.touchScreen(false)
})

it("shows the cover's controls on a tap, not at rest", async () => {
	await commands.touchScreen(true)
	const mounted = mount(Host, {}, { width: 390 })
	dispose = mounted.dispose
	const change = await find<HTMLButtonElement>(mounted.root, "button[popovertarget]")
	const tools = () => getComputedStyle(change.parentElement!)
	expect(tools().opacity).toBe("0")
	expect(tools().pointerEvents).toBe("none")
	const cover = change.parentElement!.parentElement!.getBoundingClientRect()
	await userEvent.click(mounted.root, { position: { x: cover.width / 3, y: cover.height / 2 } })
	await until(() => tools().opacity === "1" && tools().pointerEvents === "auto", "a tap on the cover shows its controls")
})
