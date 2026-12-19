import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "../../src/ContextMenu.ts"
import type { MenuEntry, MenuEvents } from "../../src/Menu.ts"
import { find, frames, mount, until } from "./harness.ts"

// A context menu's submenu in a real browser, where the kit hears presses on the document: a pick
// in the submenu closes the menu for good, and a press on the menu around the submenu, a separator,
// closes the submenu alone.

const Message = UiSchema.TaggedEnum({
	ChangedMenu: { menu: ContextMenuState },
	PickedAction: { value: Schema.String },
})

const entries: ReadonlyArray<MenuEntry> = [
	{ _tag: "Checkbox", value: "starred", label: "Starred", checked: false },
	{ _tag: "Separator" },
	{
		_tag: "Submenu",
		value: "move",
		label: "Move to",
		entries: [
			{ _tag: "Item", value: "move:finance", label: "Finance" },
			{ _tag: "Item", value: "move:marketing", label: "Marketing" },
		],
	},
	{ _tag: "Item", value: "trash", label: "Move to trash", tone: "danger" },
]

const Host = Html.component({
	name: "Host",
	model: Schema.Struct({ menu: ContextMenuState, picked: Schema.String }),
	message: Message,
}).make({
	init: () => ({ menu: contextMenuClosed, picked: "" }),
	update: {
		ChangedMenu: ($, { menu }) => $.evolve({ menu }),
		PickedAction: ($, { value }) => $.evolve({ picked: value }),
	},
	view: (h, model) =>
		h.div.children(
			ContextMenu(h, {
				state: model.menu,
				onStateChange: (menu) => Message.ChangedMenu({ menu }),
				entries,
				onSelect: (event: typeof MenuEvents.Type) => (event._tag === "RequestedPick" ? Message.PickedAction({ value: event.value }) : undefined),
				view: (area) => area(h.div).children(h.button.children("Q3 launch plan")),
			}),
			h.output.children(`${JSON.stringify(model.menu)} ${model.picked}`),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const openMenus = () => [...document.querySelectorAll<HTMLElement>("[popover]")].filter((popover) => popover.matches(":popover-open")).length

// a right click opens the menu, and the key on the submenu's row opens the submenu, its first entry focused
const openWithSubmenu = async (root: HTMLElement) => {
	await userEvent.click(await find<HTMLButtonElement>(root, "button"), { button: "right" })
	const move = await find<HTMLElement>(root, '[role="menu"][data-menu-popup] [aria-haspopup="menu"]')
	await until(() => openMenus() === 1, "the menu opens")
	move.focus()
	await userEvent.keyboard("{ArrowRight}")
	await until(() => openMenus() === 2, "the submenu opens")
	return move
}

describe("a context menu's submenu in the browser", () => {
	it("closes the menu for good after an entry of the submenu is picked", async () => {
		const mounted = mount(Host, {}, { width: 600, height: 600 })
		dispose = mounted.dispose
		const root = mounted.root
		await openWithSubmenu(root)
		const output = root.querySelector("output")
		expect(output?.textContent).toBe('{"open":true,"target":null,"submenu":"move"} ')
		await userEvent.keyboard("{Enter}")
		await until(() => openMenus() === 0, "the menu closes")
		expect(output?.textContent).toBe('{"open":false,"target":null,"submenu":null} move:finance')
		// the submenu's own close comes after the menu's: it must not open the menu again
		await frames(20)
		expect(openMenus()).toBe(0)
		expect(output?.textContent).toBe('{"open":false,"target":null,"submenu":null} move:finance')
	})

	it("closes the submenu alone on a press on the menu around it", async () => {
		const mounted = mount(Host, {}, { width: 600, height: 600 })
		dispose = mounted.dispose
		const root = mounted.root
		const move = await openWithSubmenu(root)
		const output = root.querySelector("output")
		await userEvent.click(await find<HTMLElement>(root, '[role="menu"][data-menu-popup] > [role="separator"]'))
		await until(() => openMenus() === 1, "the submenu closes alone")
		expect(move.getAttribute("aria-expanded")).not.toBe("true")
		expect(output?.textContent).toBe('{"open":true,"target":null,"submenu":null} ')
		await userEvent.keyboard("{Escape}")
		await until(() => openMenus() === 0, "and the menu around it is still there to close")
	})
})
