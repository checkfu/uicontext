import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Dialog } from "../../src/Dialog.ts"
import { Popover, PopoverTrigger } from "../../src/Popover.ts"
import { mount } from "./harness.ts"

// A popover inside a dialog joins the kit's dismissal stack: Escape closes the popover, then the
// dialog; a press inside the dialog but outside the popover closes only the popover.

const Message = UiSchema.TaggedEnum({ ChangedDialog: { open: Schema.Boolean }, ChangedPopover: { open: Schema.Boolean } })

const Host = Html.component({
	name: "Host",
	model: Schema.Struct({ dialog: Schema.Boolean, popover: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ dialog: true, popover: false }),
	update: {
		ChangedDialog: ($, { open }) => $.evolve({ dialog: open }),
		ChangedPopover: ($, { open }) => $.evolve({ popover: open }),
	},
	view: (h, model) =>
		Dialog(h, {
			open: model.dialog,
			title: "Edit",
			instant: true,
			onOpenChange: (open) => Message.ChangedDialog({ open }),
			children: h.div.children(
				h.p.children("Body"),
				PopoverTrigger(h, { target: "pick" }).children("Pick"),
				Popover(h, {
					id: "pick",
					label: "Choices",
					open: model.popover,
					onOpenChange: (open) => Message.ChangedPopover({ open }),
					children: [h.button.attrs({ type: "button" }).children("One")],
				}),
			),
		}),
})

let dispose = () => {}
afterEach(() => dispose())

const until = async (check: () => boolean, what: string) => {
	for (let i = 0; i < 100; i++) {
		if (check()) return
		await new Promise((resolve) => setTimeout(resolve, 20))
	}
	throw new Error(`timed out: ${what}`)
}

const popoverOpen = () => document.getElementById("pick")?.matches(":popover-open") === true
const dialogOpen = () => document.querySelector('[role="dialog"][aria-label="Edit"], [role="dialog"]:has(h2)')?.checkVisibility() === true

describe("a popover inside a dialog", () => {
	it("takes Escape before the dialog", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		await until(() => document.querySelector("[popovertarget=pick]") !== null, "the dialog opens")
		await userEvent.click(document.querySelector<HTMLElement>("[popovertarget=pick]")!)
		await until(popoverOpen, "the popover opens")
		document.querySelector<HTMLElement>("#pick button")!.focus()
		await userEvent.keyboard("{Escape}")
		await until(() => !popoverOpen(), "Escape closes the popover")
		expect(dialogOpen()).toBe(true)
		await userEvent.keyboard("{Escape}")
		await until(() => !dialogOpen(), "the next Escape closes the dialog")
	})

	it("closes only the popover on a press elsewhere in the dialog", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		await until(() => document.querySelector("[popovertarget=pick]") !== null, "the dialog opens")
		await userEvent.click(document.querySelector<HTMLElement>("[popovertarget=pick]")!)
		await until(popoverOpen, "the popover opens")
		await userEvent.click([...document.querySelectorAll("p")].find((p) => p.textContent === "Body")!)
		await until(() => !popoverOpen(), "the press closes the popover")
		expect(dialogOpen()).toBe(true)
	})
})
