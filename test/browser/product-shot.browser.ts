import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { ProductShot } from "../../src/blocks/marketing/Section.ts"
import { mount, until } from "./harness.ts"

const Host = Html.component({ name: "Host", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ProductShot(h, { label: "The board", bare: true, children: h.p.children("Screen") }),
})

let dispose = async () => {}
afterEach(() => dispose())

describe("a product shot in the browser", () => {
	it("zooms its screen to the frame, and again when the frame's width changes", async () => {
		const mounted = mount(Host, {}, { width: 640, height: 600 })
		dispose = mounted.dispose
		const screen = () => mounted.root.querySelector<HTMLElement>("[inert]")
		await until(() => Number(screen()?.style.zoom) === 0.5, "1280px of screen in 640px")
		mounted.root.style.width = "960px"
		await until(() => Number(screen()?.style.zoom) === 0.75, "1280px of screen in 960px")
		expect(screen()?.getBoundingClientRect().width).toBeCloseTo(960, 0)
	})
})
