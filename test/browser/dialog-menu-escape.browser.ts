import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Menu } from "effect/ui/kit"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Dialog } from "../../src/Dialog.ts"
import { find, mount, until } from "./harness.ts"

// Escape in a popup inside a dialog is the popup's: the first closes the popup, the next the dialog.

const options = [{ value: "todo", label: "Todo" }, { value: "doing", label: "In Progress" }]
const Message = UiSchema.TaggedEnum({ Closed: {}, OpenedMenu: {}, ClosedMenu: {}, Queried: { query: Schema.String }, Picked: {} })
const Host = Html.component({
	name: "DialogMenuHost",
	model: Schema.Struct({ open: Schema.Boolean, menu: Schema.Boolean, query: Schema.String }),
	message: Message,
}).make({
	init: () => ({ open: true, menu: false, query: "" }),
	update: {
		Closed: ($) => $.evolve({ open: false, menu: false }),
		OpenedMenu: ($) => $.evolve({ menu: true }),
		ClosedMenu: ($) => $.evolve({ menu: false, query: "" }),
		Queried: ($, { query }) => $.evolve({ query }),
		Picked: ($) => $.evolve({ menu: false }),
	},
	view: (h, model) => h.div.children(model.open && Dialog(h, {
		open: true, title: "Record", onOpenChange: () => Message.Closed(),
		children: [Menu(h, {
			props: { open: model.menu, query: model.query, autoHighlight: "always", items: options },
			onEmit: {
				RequestedOpen: () => Message.OpenedMenu(), RequestedClose: () => Message.ClosedMenu(),
				RequestedQuery: ({ query }) => Message.Queried({ query }), Picked: () => Message.Picked(),
				Highlighted: () => undefined, Settled: () => undefined,
			},
			view: (menu) => h.div.children(
				menu.trigger({ element: h.button }).attrs({ "aria-label": "Stage" }).children("Stage"),
				menu.positioner(h.div).children(menu.popup(h.div).children(
					menu.input(h.input).attrs({ "aria-label": "Filter stage" }),
					menu.list(h.div).children(...options.map((o) => menu.item({ element: h.div, value: o.value }).children(o.label))),
				)),
			),
		})],
	})),
})

let dispose = () => {}
afterEach(() => dispose())

describe("a menu inside a dialog", () => {
	it("takes the first Escape from its filter, and the dialog the next", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const trigger = await find<HTMLElement>(document.body, 'button[aria-label="Stage"]')
		await userEvent.click(trigger)
		const filter = await find<HTMLInputElement>(document.body, 'input[aria-label="Filter stage"]')
		await until(() => document.activeElement === filter, "the filter has focus")
		await userEvent.keyboard("{Escape}")
		await until(() => document.querySelector("[popover]:not([data-dialog-portal]):popover-open") === null, "the menu closes")
		await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
		expect(document.querySelector('[role="dialog"]')).not.toBeNull()
		await userEvent.keyboard("{Escape}")
		await until(() => document.querySelector('[role="dialog"]') === null, "the next Escape closes the dialog")
	})
})
