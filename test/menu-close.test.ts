import { describe, expect, it } from "@effect/vitest"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, Play, Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "../src/ContextMenu.ts"
import { Menu, MenuEvents, type MenuEntry, MenuMessage } from "../src/Menu.ts"
import { Menubar, menubarClosed, MenubarState } from "../src/Menubar.ts"
import { Menu as NativeMenu } from "../src/native/Menu.ts"
import { role, run } from "./hosts/native.ts"

// A menu shuts when it's done. A context menu, after an entry of one of its submenus was picked: the
// menu around a submenu reports that pick's close first, and the submenu's own close must not open
// the menu again. A picker's, with `closeOnPick`, on the option it already has: nothing to ask for,
// and done all the same.

const fileEntries: ReadonlyArray<MenuEntry> = [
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

const Message = UiSchema.TaggedEnum({
	ChangedMenu: { menu: ContextMenuState },
	PickedAction: { value: Schema.String },
})

// a file's row and its menu, as an app keeps it: the state in the Model, each state the menu asks for
// applied whole
const FileRow = Html.component({
	name: "FileRow",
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
				entries: fileEntries,
				onSelect: (event) => (event._tag === "RequestedPick" ? Message.PickedAction({ value: event.value }) : undefined),
				view: (area) => area(h.div).children(h.button.children("Q3 launch plan")),
			}),
			h.output.children(model.picked),
		),
})

const row = HtmlLocator.role("button", { name: "Q3 launch plan" })
const move = HtmlLocator.role("menuitem", { name: "Move to" })
const finance = HtmlLocator.role("menuitem", { name: "Finance" })
const trash = HtmlLocator.role("menuitem", { name: "Move to trash" })
const rightClick = { button: 2, clientX: 12, clientY: 12, pointerType: "mouse" }

describe("a context menu with a submenu", () => {
	it.effect("closes after an entry of the submenu is picked, and stays closed", () =>
		Effect.gen(function* () {
			const play = yield* HtmlPlay.make(FileRow, {})
			// a right click opens the menu, and the key on its submenu's row opens the submenu
			yield* play.fire(row, "contextmenu", rightClick)
			yield* play.fire(move, "keydown", { key: "ArrowRight" })
			yield* play.expect(finance).toExist()
			yield* play.click(finance)
			// the pick reached the app, and the last state the menu asked for left it closed
			expect(play.root.model()).toEqual({ menu: { open: false, target: null, submenu: null }, picked: "move:finance" })
			yield* play.expect(trash).toBeAbsent()
		}).pipe(Effect.provide(TestHost.layer())))

	it.effect("closes the submenu alone on a checkbox of the menu, and stays open", () =>
		Effect.gen(function* () {
			const play = yield* HtmlPlay.make(FileRow, {})
			yield* play.fire(row, "contextmenu", rightClick)
			yield* play.fire(move, "keydown", { key: "ArrowRight" })
			yield* play.expect(finance).toExist()
			yield* play.click(HtmlLocator.role("menuitemcheckbox", { name: "Starred" }))
			expect(play.root.model()).toMatchObject({ menu: { open: true, target: null, submenu: null } })
			yield* play.expect(trash).toExist()
		}).pipe(Effect.provide(TestHost.layer())))
})

// a menubar kept the same way, as an app keeps it
const BarMessage = UiSchema.TaggedEnum({
	ChangedBar: { bar: MenubarState },
	PickedAction: { value: Schema.String },
})
const FileBar = Html.component({
	name: "FileBar",
	model: Schema.Struct({ bar: MenubarState, picked: Schema.String }),
	message: BarMessage,
}).make({
	init: () => ({ bar: menubarClosed, picked: "" }),
	update: {
		ChangedBar: ($, { bar }) => $.evolve({ bar }),
		PickedAction: ($, { value }) => $.evolve({ picked: value }),
	},
	view: (h, model) =>
		h.div.children(
			Menubar(h, {
				label: "Editor",
				menus: [{ name: "File", entries: fileEntries }],
				state: model.bar,
				onStateChange: (bar) => BarMessage.ChangedBar({ bar }),
				onSelect: (event) => (event._tag === "RequestedPick" ? BarMessage.PickedAction({ value: event.value }) : undefined),
			}),
			h.output.children(model.picked),
		),
})

describe("a menubar with a submenu", () => {
	it.effect("closes after an entry of the submenu is picked, and stays closed", () =>
		Effect.gen(function* () {
			const play = yield* HtmlPlay.make(FileBar, {})
			yield* play.click(HtmlLocator.role("menuitem", { name: "File" }))
			yield* play.fire(move, "keydown", { key: "ArrowRight" })
			yield* play.expect(finance).toExist()
			yield* play.click(finance)
			expect(play.root.model()).toEqual({ bar: { open: null, submenu: null }, picked: "move:finance" })
			yield* play.expect(trash).toBeAbsent()
		}).pipe(Effect.provide(TestHost.layer())))
})

const options = [
	{ value: "fast", label: "Fast" },
	{ value: "balanced", label: "Balanced" },
	{ value: "deep", label: "Deep" },
]
const picker = (closeOnPick: boolean) => ({ label: "Model", entries: [{ _tag: "Radio", group: "model", label: "Model", value: "balanced", options }] as const, closeOnPick })
const closed = { open: false, submenu: null, query: "" }

describe("a picker's menu", () => {
	it("closes on the option it already has, and asks for nothing", () => {
		const s = Story.start(Menu, picker(true))
		s.send(MenuMessage.RequestedOpenMenu())
		s.send(MenuMessage.PickedMenuItem({ value: "radio:model:balanced", checked: true }))
		expect(s.model).toEqual(closed)
		expect(s.current.emitted).toEqual([])
	})

	it("still closes on another option, and asks for it", () => {
		const s = Story.start(Menu, picker(true))
		s.send(MenuMessage.RequestedOpenMenu())
		s.send(MenuMessage.PickedMenuItem({ value: "radio:model:deep", checked: true })).emitted(MenuEvents.RequestedPickRadio({ group: "model", value: "deep" }))
		expect(s.model).toEqual(closed)
	})

	it("stays open on the option it already has without closeOnPick", () => {
		const s = Story.start(Menu, picker(false))
		s.send(MenuMessage.RequestedOpenMenu())
		s.send(MenuMessage.PickedMenuItem({ value: "radio:model:balanced", checked: true }))
		expect(s.model.open).toBe(true)
		expect(s.current.emitted).toEqual([])
	})

	it("closes on the option a submenu's group already has", () => {
		const s = Story.start(Menu, {
			label: "Sort",
			closeOnPick: true,
			entries: [{ _tag: "Submenu", value: "order", label: "Order", entries: [{ _tag: "Radio", group: "order", label: "Model", value: "fast", options }] }],
		})
		s.send(MenuMessage.RequestedOpenMenu())
		s.send(MenuMessage.RequestedOpenSubmenu({ value: "order" }))
		s.send(MenuMessage.PickedMenuItem({ value: "radio:order:fast", checked: true }))
		expect(s.model).toEqual(closed)
	})
})

describe("a picker's menu on a phone", () => {
	it("shuts on the option it already has, and asks for nothing", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(NativeMenu, picker(true))
				yield* play.fire(role("button", { name: "Model" }), "press", { x: 0, y: 0 })
				yield* play.expect(Locator.tag("modal")).toExist()
				yield* play.fire(role("radio", { name: "Balanced", checked: true }), "press", { x: 0, y: 0 })
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
				expect(play.root.emitted).toEqual([])
			}),
		))
})
