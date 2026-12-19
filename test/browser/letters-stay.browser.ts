import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { isQuietRegion, lettersStay, pageKeys, takesPageKey } from "../../src/PageKeys.ts"
import { find, mount } from "./harness.ts"

// A click in a chat's messages gives its scroller focus, and " cat" typed next must not be Space,
// then C for New issue. A focusable region that isn't a control keeps typed letters to itself with
// `lettersStay`; arrows still scroll it.

const Message = UiSchema.TaggedEnum({ PressedC: {}, KeptLetter: {} })

const Page = Html.component({
	name: "Page",
	model: Schema.Struct({ pressed: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ pressed: 0 }),
	update: {
		PressedC: ($) => $.evolve({ pressed: (n) => n + 1 }),
		KeptLetter: ($) => $.model,
	},
	subscriptions: () => [pageKeys([{ key: "c", message: Message.PressedC() }])],
	view: (h, model) =>
		h.div.children(
			h.output.children(`${model.pressed}`),
			// a chat's messages: focusable, to be scrolled by keys, and no control
			h.div
				.attrs({ role: "region", "aria-label": "Messages", tabindex: "0" })
				.on("keydown", lettersStay(Message.KeptLetter()), { preventDefault: true })
				.children(h.p.children("Hello")),
			h.button.attrs({ type: "button" }).children("Send"),
		),
})

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

describe("a region focus can rest on that is no control", () => {
	it("is known by what it isn't, and keeps a typed letter from a raw listener too", async () => {
		const mounted = mount(Page, {})
		dispose = mounted.dispose
		const { root } = mounted
		const region = await find(root, '[role="region"]')
		const button = await find(root, "button")
		expect(isQuietRegion(region)).toBe(true)
		expect(isQuietRegion(button)).toBe(false)
		// nothing focusable about it
		expect(isQuietRegion(root.querySelector("output"))).toBe(false)
		// a letter typed there stays; an arrow still scrolls
		const free = (key: string) => {
			let heard = true
			const probe = (event: KeyboardEvent) => {
				heard = takesPageKey(event)
			}
			region.addEventListener("keydown", probe)
			region.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
			region.removeEventListener("keydown", probe)
			return heard
		}
		expect(free("c")).toBe(false)
		expect(free("ArrowDown")).toBe(true)
	})

	it("keeps the letters typed into it from the page's keys, until a control has focus", async () => {
		const mounted = mount(Page, {})
		dispose = mounted.dispose
		const { root } = mounted
		const pressed = () => root.querySelector("output")?.textContent
		const region = await find<HTMLElement>(root, '[role="region"]')
		region.focus()
		await userEvent.keyboard("c")
		expect(pressed()).toBe("0")
		const button = await find<HTMLElement>(root, "button")
		button.focus()
		await userEvent.keyboard("c")
		expect(pressed()).toBe("1")
	})
})
