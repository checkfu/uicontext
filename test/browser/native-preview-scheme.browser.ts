import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it, vi } from "vitest"
import { PhoneStage } from "../../www/src/Phone.ts"
import { find, mount, until } from "./harness.ts"

// The native preview's drawing holds a light and a dark screen; the page shows only the one for its appearance.

const drawing = `<!--phone--><div class="when-light"><p>Light screen</p></div><div class="when-dark"><p>Dark screen</p></div>`

const Host = Html.component({ name: "Host", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => PhoneStage(h, "button", "ltr"),
})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	vi.unstubAllGlobals()
	delete document.documentElement.dataset.appearance
})

const shown = (root: HTMLElement, text: string) =>
	[...root.querySelectorAll("p")].some((p) => p.textContent === text && p.getBoundingClientRect().height > 0)

it("shows the light screen in light, the dark one in dark", async () => {
	vi.stubGlobal("fetch", async () => new Response(drawing))
	const mounted = mount(Host, {}, { width: 600, height: 800 })
	dispose = mounted.dispose
	await find(mounted.root, "p")
	await until(() => shown(mounted.root, "Light screen"), "the light screen")
	expect(shown(mounted.root, "Dark screen")).toBe(false)
	document.documentElement.dataset.appearance = "dark"
	await until(() => shown(mounted.root, "Dark screen"), "the dark screen")
	expect(shown(mounted.root, "Light screen")).toBe(false)
})
