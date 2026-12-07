import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { pageKeys } from "../../src/PageKeys.ts"
import { Popover, PopoverTrigger } from "../../src/Popover.ts"
import { mount } from "./harness.ts"

// Page keys run on the kit's key sequences: off in a field, off while a popover holds focus, and
// each instance keeps its own half-typed sequence.

const Message = UiSchema.TaggedEnum({ PressedC: {}, PressedGoKeys: {}, ChangedOpen: { open: Schema.Boolean } })

const Page = Html.component({
	name: "Page",
	model: Schema.Struct({ pressed: Schema.Number, went: Schema.Number, open: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ pressed: 0, went: 0, open: false }),
	update: {
		PressedC: ($) => $.evolve({ pressed: (n) => n + 1 }),
		PressedGoKeys: ($) => $.evolve({ went: (n) => n + 1 }),
		ChangedOpen: ($, { open }) => $.evolve({ open }),
	},
	subscriptions: () => [pageKeys([{ key: "c", message: Message.PressedC() }, { keys: ["g", "i"], message: Message.PressedGoKeys() }])],
	view: (h, model) =>
		h.div.children(
			h.output.children(`${model.pressed} ${model.went}`),
			h.input.attrs({ "aria-label": "Field" }),
			PopoverTrigger(h, { target: "menu" }).children("Open"),
			Popover(h, {
				id: "menu",
				label: "Menu",
				open: model.open,
				onOpenChange: (open) => Message.ChangedOpen({ open }),
				children: [h.button.attrs({ type: "button" }).children("Inside")],
			}),
		),
})

let dispose = () => {}
afterEach(() => dispose())

const heard = (root: HTMLElement) => root.querySelector("output")?.textContent

describe("page keys", () => {
	it("answer on the page, not in a field or with focus in an open popover", async () => {
		const mounted = mount(Page, {})
		dispose = mounted.dispose
		const { root } = mounted
		await userEvent.keyboard("c")
		expect(heard(root)).toBe("1 0")
		await userEvent.keyboard("gi")
		expect(heard(root)).toBe("1 1")
		root.querySelector("input")!.focus()
		await userEvent.keyboard("c")
		expect(heard(root)).toBe("1 1")
		await userEvent.click(root.querySelector<HTMLElement>("[popovertarget]")!)
		root.querySelector<HTMLElement>("#menu button")!.focus()
		await userEvent.keyboard("c")
		expect(heard(root)).toBe("1 1")
		await userEvent.keyboard("{Escape}")
		;(document.activeElement as HTMLElement | null)?.blur()
		await userEvent.keyboard("c")
		expect(heard(root)).toBe("2 1")
	})
})
