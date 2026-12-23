import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play, Scene } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { ConfirmDialog as WebConfirmDialog, DialogOptions as WebDialogOptions } from "../../src/Dialog.ts"
import type { ContextMenuOptions as WebContextMenuOptions } from "../../src/ContextMenu.ts"
import { contextMenuClosed, ContextMenuState, type MenuEntry, MenuEvents } from "../../src/Menu.core.ts"
import { Button } from "../../src/native/Button.ts"
import { ContextMenu, type ContextMenuOptions } from "../../src/native/ContextMenu.ts"
import { Menu } from "../../src/native/Menu.ts"
import { ConfirmDialog, type ConfirmDialogOptions, Dialog, type DialogOptions } from "../../src/native/Dialog.ts"
import { ComboboxEvents, type ComboboxOption } from "../../src/Picker.core.ts"
import { GlyphView } from "../../src/native/Glyph.ts"
import { Combobox } from "../../src/native/Picker.ts"
import { Popover, type PopoverOptions } from "../../src/native/Popover.ts"
import { themeFor, themeSource } from "../../src/native/Theme.ts"
import type { PopoverOptions as WebPopoverOptions } from "../../src/Popover.ts"
import { closeToast, postToast, showToast, ToastPost, ToastProvider, Toaster, type ToasterOptions } from "../../src/native/Toast.ts"
import type { ToasterOptions as WebToasterOptions } from "../../src/Toast.ts"
import { role, run, styleOf, type Accepts, parity } from "./native.ts"

// The native overlays, drawn on the test host: they open over the screen in a native modal, say what
// they are to a screen reader, and Back, the dimmed screen and their buttons ask the caller to close.


// a phone opens a dialog from its own press, has no form to submit and no StyleX; the body and footer take native views;
// its sheet already fills the screen, so there's no Expand
parity<Accepts<DialogOptions<never>, Omit<WebDialogOptions<never, [], []>, "trigger" | "onSubmit" | "submitDisabled" | "onSubmitAndStay" | "variant" | "style" | "children" | "footer" | "expanded" | "onExpandedChange">>>(true)
// the body takes native views
parity<Accepts<ConfirmDialogOptions<never>, Omit<Parameters<typeof WebConfirmDialog<never>>[1], "body">>>(true)

// a long press stands in for the right click; each host draws its own view
parity<Accepts<Omit<ContextMenuOptions<never>, "view">, Omit<WebContextMenuOptions<never, never>, "view">>>(true)

// the body takes native views, StyleX is the browser's, and the toast `action` gets has no browser transition state
parity<Accepts<Omit<ToasterOptions<never>, "children">, Omit<WebToasterOptions<never, []>, "children" | "style" | "action">>>(true)

// a phone opens it as a sheet from the bottom, not beside its trigger or an anchor; StyleX is the browser's
parity<Accepts<Omit<PopoverOptions<never>, "children">, Omit<WebPopoverOptions<never, []>, "side" | "align" | "placement" | "anchor" | "style" | "children">>>(true)

const press = { x: 0, y: 0 }
const dark = { name: "default", scheme: "dark", reduceMotion: false, fonts: {} } as const

const Message = UiSchema.TaggedEnum({
	ChangedDialog: { open: Schema.Boolean },
	AskedDelete: {},
	Cancelled: {},
	Deleted: {},
})

const DialogScreen = Native.component({
	name: "DialogScreen",
	props: Schema.Struct({ alert: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ dialog: Schema.Boolean, confirm: Schema.Boolean, deleted: Schema.Number }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ dialog: false, confirm: false, deleted: 0 }),
	update: {
		ChangedDialog: ($, { open }) => $.evolve({ dialog: open }),
		AskedDelete: ($) => $.evolve({ confirm: true }),
		Cancelled: ($) => $.evolve({ confirm: false }),
		Deleted: ($) => $.evolve({ confirm: false, deleted: (n) => n + 1 }),
	},
	view: (h, model) =>
		h.view.children(
			h.text.children(`Deleted ${model.deleted}`),
			Button(h, { label: "Rename", onPress: Message.ChangedDialog({ open: true }) }),
			Button(h, { label: "Delete", tone: "danger", onPress: Message.AskedDelete() }),
			Dialog(h, {
				key: "rename",
				open: model.dialog,
				title: "Rename project",
				description: "Everyone sees the new name.",
				...(h.props.alert === true ? { alert: true } : {}),
				onOpenChange: (open) => Message.ChangedDialog({ open }),
				children: [h.text.children("Name field")],
				footer: [Button(h, { label: "Save", tone: "accent", onPress: Message.ChangedDialog({ open: false }) })],
			}),
			ConfirmDialog(h, {
				open: model.confirm,
				title: "Delete Website?",
				description: "This can't be undone.",
				confirmLabel: "Delete project",
				onCancel: Message.Cancelled(),
				onConfirm: Message.Deleted(),
			}),
		),
})

describe("native overlays", () => {
	it("Dialog: opens over the screen, named by its title; Back and the dimmed screen ask to close", () => {
		const s = Scene.start(DialogScreen, {})
		s.expect(Locator.tag("modal")).toBeAbsent()
		s.fire(role("button", { name: "Rename" }), "press", press)
		s.expect(Locator.tag("modal")).toExist().expect(Locator.text("Everyone sees the new name.")).toExist()
		s.expect(role("heading", { name: "Rename project" })).toExist()
		s.fire(Locator.tag("modal"), "requestClose", {})
		s.expect(Locator.tag("modal")).toBeAbsent()
		s.fire(role("button", { name: "Rename" }), "press", press)
		s.fire(role("button", { name: "Save" }), "press", press)
		s.expect(Locator.tag("modal")).toBeAbsent()
	})

	it("Dialog: an alert reads as one and keeps the dimmed screen from closing it", () => {
		const s = Scene.start(DialogScreen, { alert: true })
		s.fire(role("button", { name: "Rename" }), "press", press)
		s.expect(role("alert", { name: "Rename project" })).toExist()
		s.expect(Locator.tag("modal")).toExist()
	})

	it("ConfirmDialog: Cancel and Back cancel, the danger button confirms", () => {
		const s = Scene.start(DialogScreen, {})
		s.fire(role("button", { name: "Delete" }), "press", press)
		s.fire(role("button", { name: "Cancel" }), "press", press)
		s.expect(Locator.tag("modal")).toBeAbsent()
		s.fire(role("button", { name: "Delete" }), "press", press)
		s.fire(Locator.tag("modal"), "requestClose", {})
		s.expect(Locator.tag("modal")).toBeAbsent().expect(Locator.text("Deleted 0")).toExist()
		s.fire(role("button", { name: "Delete" }), "press", press)
		const confirm = role("button", { name: "Delete project" })
		expect(styleOf(s.get(confirm)).backgroundColor).toBe(themeFor({ ...dark, scheme: "light" }).color.danger)
		s.fire(confirm, "press", press)
		s.expect(Locator.text("Deleted 1", { exact: false })).toExist().expect(Locator.tag("modal")).toBeAbsent()
	})

	it("Dialog: draws in the scheme the theme provider shares", () => {
		const s = Scene.start(DialogScreen, {})
		s.shared(themeSource.provider, dark)
		s.fire(role("button", { name: "Rename" }), "press", press)
		const panel = Locator.make("panel", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityViewIsModal === true))
		expect(styleOf(s.get(panel)).backgroundColor).toBe(themeFor(dark).color.overlay)
	})
})

const entries: ReadonlyArray<MenuEntry> = [
	{ _tag: "Item", value: "rename", label: "Rename", shortcut: "mod+r", description: "Give it a new name" },
	{ _tag: "Checkbox", value: "pinned", label: "Pinned", checked: false },
	{ _tag: "Radio", group: "sort", label: "Sort by", value: "name", options: [{ value: "name", label: "Name" }, { value: "date", label: "Date" }] },
	{ _tag: "Separator" },
	{ _tag: "Submenu", value: "move", label: "Move to", entries: [{ _tag: "Item", value: "archive", label: "Archive" }] },
	{ _tag: "Item", value: "delete", label: "Delete", tone: "danger" },
]

const MenuScreen = Native.component({
	name: "MenuScreen",
	model: Schema.Struct({ heard: Schema.Array(Schema.String), menu: ContextMenuState }),
	message: UiSchema.TaggedEnum({ Heard: { event: MenuEvents }, ChangedMenu: { menu: ContextMenuState } }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ heard: [], menu: contextMenuClosed }),
	update: {
		Heard: ($, { event }) =>
			$.evolve({
				heard: (h) => [...h, Object.values(event).join(" ")],
				// an action closes the context menu; checkbox and radio picks leave it open
				menu: (m) => (event._tag === "RequestedPick" ? contextMenuClosed : m),
			}),
		ChangedMenu: ($, { menu }) => $.evolve({ menu }),
	},
	view: (h, model) => {
		const heard = (event: typeof MenuEvents.Type) => ({ _tag: "Heard", event }) as const
		return h.view.children(
			h.text.prop("testID", "heard").children(model.heard.join(" ")),
			ContextMenu(h, {
				state: model.menu,
				title: "Website",
				entries,
				onStateChange: (menu) => ({ _tag: "ChangedMenu", menu }) as const,
				onSelect: (event) => heard(event),
				view: (area) => [area(h.view.prop("testID", "row-website").children(h.text.children("Website")), "website")],
			}),
		)
	},
})

const heard = (s: { get: (l: Locator.Locator) => Locator.Node }) => Locator.textOf(s.get(Locator.testId("heard")))

describe("native menus", () => {
	it("Menu: its button opens the entries in a sheet; an action closes it, a checkbox keeps it open", () =>
		run(
			Effect.gen(function* () {
					const play = yield* Play.make(Menu, { label: "Options", entries })
					yield* play.fire(role("button", { name: "Options" }), "press", press)
					yield* play.expect(Locator.tag("modal")).toExist()
					const rename = role("menuitem", { name: "Rename, Give it a new name" })
					yield* play.expect(Locator.text("Give it a new name").pipe(Locator.inside(rename))).toExist()
					yield* play.fire(role("checkbox", { name: "Pinned" }), "press", press)
					yield* play.expect(Locator.tag("modal")).toExist()
					yield* play.fire(role("radio", { name: "Date" }), "press", press)
					yield* play.fire(rename, "press", press)
					yield* play.expect(Locator.tag("modal")).toBeAbsent()
					expect(play.root.emitted).toEqual([
						MenuEvents.RequestedToggle({ value: "pinned", checked: true }),
						MenuEvents.RequestedPickRadio({ group: "sort", value: "date" }),
						MenuEvents.RequestedPick({ value: "rename" }),
					])
			}),
		))

	it("Menu: a submenu takes the sheet's place, with a row back up; Back closes it all", () =>
		run(
			Effect.gen(function* () {
					const play = yield* Play.make(Menu, { label: "Options", entries })
					yield* play.fire(role("button", { name: "Options" }), "press", press)
					yield* play.fire(role("menuitem", { name: "Move to" }), "press", press)
					yield* play.expect(role("heading", { name: "Move to" })).toExist()
					yield* play.expect(role("menuitem", { name: "Rename, Give it a new name" })).toBeAbsent()
					yield* play.fire(role("button", { name: "Options" }).pipe(Locator.inside(Locator.tag("modal"))), "press", press)
					yield* play.expect(role("menuitem", { name: "Rename, Give it a new name" })).toExist()
					yield* play.fire(Locator.tag("modal"), "requestClose", {})
					yield* play.expect(Locator.tag("modal")).toBeAbsent()
			}),
		))

	it("ContextMenu: a long press opens the row's actions and marks the row; a pick reaches the caller", () => {
		const s = Scene.start(MenuScreen, {})
		s.expect(Locator.tag("modal")).toBeAbsent()
		s.fire(Locator.testId("row-website"), "longPress", press)
		s.expect(role("heading", { name: "Website" })).toExist()
		expect(styleOf(s.get(Locator.testId("row-website"))).backgroundColor).toBe(themeFor({ ...dark, scheme: "light" }).color.selected)
		s.fire(role("menuitem", { name: "Delete" }).pipe(Locator.inside(Locator.tag("modal"))), "press", press)
		expect(heard(s)).toBe("delete RequestedPick")
		s.expect(Locator.tag("modal")).toBeAbsent()
	})
})

// a screen whose list scrolls inside its context menu
const ScrollingMenu = Native.component({
	name: "ScrollingMenu",
	model: Schema.Struct({ menu: ContextMenuState }),
	message: UiSchema.TaggedEnum({ ChangedMenu: { menu: ContextMenuState } }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ menu: contextMenuClosed }),
	update: { ChangedMenu: ($, { menu }) => $.evolve({ menu }) },
	view: (h, model) =>
		h.view.style({ flex: 1 }).children(ContextMenu(h, {
			state: model.menu,
			entries,
			fill: true,
			onStateChange: (menu) => ({ _tag: "ChangedMenu", menu }) as const,
			onSelect: () => undefined,
			view: (area) => h.scroll.style({ flex: 1 }).prop("testID", "list").children(area(h.view.children(h.text.children("Website")), "website")),
		})),
})

describe("native context menu around a screen", () => {
	it("fills the screen, so a list that scrolls inside it has a height", () => {
		const s = Scene.start(ScrollingMenu, {})
		const list = s.get(Locator.testId("list"))
		const all = Locator.elements(s.root)
		const wrapper = all.find((n) => n.children?.includes(list))!
		expect(styleOf(wrapper).flex).toBe(1)
	})
})

const Poster = Native.component({
	name: "Poster",
	model: Schema.Struct({}),
	message: UiSchema.TaggedEnum({ Archived: {}, Saved: {}, Withdrew: {} }),
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: {
		Archived: ($) => $.send(ToastProvider, showToast({ id: "archived:1", title: "Issue archived", variant: "success", timeout: 0 })),
		Saved: ($) => $.send(ToastProvider, showToast({ id: "saved", title: "Saved", description: "Everyone sees it now." })),
		Withdrew: ($) => $.send(ToastProvider, closeToast("archived:1")),
	},
	view: (h) =>
		h.view.children(
			Button(h, { label: "Archive", onPress: { _tag: "Archived" } }),
			Button(h, { label: "Save", onPress: { _tag: "Saved" } }),
			Button(h, { label: "Withdraw", onPress: { _tag: "Withdrew" } }),
		),
})

const App = Native.component({
	name: "ToastApp",
	model: Schema.Struct({ undone: Schema.Array(Schema.String), dismissed: Schema.Array(Schema.String) }),
	message: UiSchema.TaggedEnum({ Undid: { id: Schema.String }, Dismissed: { id: Schema.String } }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ undone: [], dismissed: [] }),
	update: {
		Undid: ($, { id }) => $.evolve({ undone: (u) => [...u, id] }),
		Dismissed: ($, { id }) => $.evolve({ dismissed: (d) => [...d, id] }),
	},
	view: (h) =>
		Toaster(h, {
			children: [Poster(h, {})],
			action: (toast) => (toast.id.startsWith("archived:") ? { label: "Undo", message: { _tag: "Undid", id: toast.id } as const } : undefined),
			onDismissed: (id) => ({ _tag: "Dismissed", id }) as const,
		}),
})

// the component that draws the Toaster sits outside its provider (like AppFrame's drawer), so it posts
const Owner = Native.component({
	name: "ToastOwner",
	model: Schema.Struct({ toast: Schema.NullOr(ToastPost) }),
	message: UiSchema.TaggedEnum({ Copied: {} }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ toast: null }),
	update: { Copied: ($) => $.evolve({ toast: (post) => postToast(post, { id: "link-copied", title: "Link copied", timeout: 0 }) }) },
	view: (h, model) => Toaster(h, { post: model.toast, children: [Button(h, { label: "Copy link", onPress: { _tag: "Copied" } })] }),
})

describe("native toast", () => {
	it("the component that draws the Toaster posts its own toasts, again each time", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Owner, {})
				yield* play.expect(Locator.text("Link copied")).toBeAbsent()
				yield* play.fire(role("button", { name: "Copy link" }), "press", press)
				yield* play.expect(Locator.text("Link copied")).toExist()
				yield* play.fire(role("button", { name: "Dismiss notification" }), "press", press)
				yield* play.expect(Locator.text("Link copied")).toBeAbsent()
				yield* play.fire(role("button", { name: "Copy link" }), "press", press)
				yield* play.expect(Locator.text("Link copied")).toExist()
			}),
		))

	it("a component posts a toast to the provider; its action closes it and reaches the Toaster's caller", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(App, {})
				yield* play.expect(Locator.testId("toast-archived:1")).toBeAbsent()
				yield* play.fire(role("button", { name: "Archive" }), "press", press)
				yield* play.expect(Locator.text("Issue archived")).toExist()
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.expect(Locator.text("Issue archived")).toBeAbsent()
				expect(play.root.model()?.undone).toEqual(["archived:1"])
			}),
		))

	it("the close button dismisses and reports it; closeToast withdraws one without a report", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(App, {})
				yield* play.fire(role("button", { name: "Save" }), "press", press)
				yield* play.expect(Locator.text("Everyone sees it now.")).toExist()
				yield* play.fire(role("button", { name: "Dismiss notification" }), "press", press)
				yield* play.expect(Locator.text("Saved", { exact: false })).toBeAbsent()
				expect(play.root.model()?.dismissed).toEqual(["saved"])
				yield* play.fire(role("button", { name: "Archive" }), "press", press)
				yield* play.fire(role("button", { name: "Withdraw" }), "press", press)
				yield* play.expect(Locator.text("Issue archived")).toBeAbsent()
				expect(play.root.model()?.dismissed).toEqual(["saved"])
			}),
		))
})

const PopoverScreen = Native.component({
	name: "PopoverScreen",
	props: Schema.Struct({ label: Schema.optional(Schema.String) }),
	model: Schema.Struct({ open: Schema.Boolean }),
	message: UiSchema.TaggedEnum({ Changed: { open: Schema.Boolean } }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ open: false }),
	update: { Changed: ($, { open }) => $.evolve({ open }) },
	view: (h, model) =>
		h.view.children(
			Button(h, { label: "Share", onPress: { _tag: "Changed", open: true } }),
			Popover(h, {
				id: "share",
				open: model.open,
				...(h.props.label === undefined ? {} : { label: h.props.label }),
				onOpenChange: (open) => ({ _tag: "Changed", open }) as const,
				children: [h.text.children("Anyone with the link can view")],
			}),
		),
})

describe("native popover", () => {
	it("opens its content in a sheet named by its label; Back closes it", () => {
		const s = Scene.start(PopoverScreen, { label: "Share" })
		s.fire(role("button", { name: "Share" }), "press", press)
		s.expect(role("heading", { name: "Share" })).toExist().expect(Locator.text("Anyone with the link can view")).toExist()
		s.fire(Locator.tag("modal"), "requestClose", {})
		s.expect(Locator.tag("modal")).toBeAbsent()
	})

	it("without a label, draws no empty heading", () => {
		const s = Scene.start(PopoverScreen, {})
		s.fire(role("button", { name: "Share" }), "press", press)
		s.expect(Locator.tag("modal")).toExist().expect(role("heading")).toBeAbsent()
	})
})

const status = (value: string, label: string, progress: number): ComboboxOption => ({
	value,
	label,
	glyph: { _tag: "Ring", color: "#5e6ad2", progress, label },
})
const statuses = [status("todo", "Todo", 0), status("doing", "In progress", 0.5), status("done", "Done", 1)]
const pickerProps = { name: "Status", options: statuses, selected: "todo", empty: status("none", "No status", 0) }

describe("native combobox", () => {
	it("its button names the value; the sheet filters by typing and a pick asks for the change and closes", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Combobox, pickerProps)
				yield* play.fire(role("button", { name: "Status: Todo" }), "press", press)
				yield* play.expect(role("heading", { name: "Status" })).toExist()
				yield* play.expect(role("radio", { name: "Done" })).toExist()
				yield* play.fire(Locator.tag("input"), "input", { value: "prog" })
				yield* play.expect(role("radio", { name: "Done" })).toBeAbsent()
				yield* play.fire(role("radio", { name: "In progress" }), "press", press)
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
				expect(play.root.emitted).toEqual([ComboboxEvents.RequestedChange({ value: "doing" })])
			}),
		))

	it("says when nothing matches, and a read-only picker shows the choices without taking a pick", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Combobox, { ...pickerProps, readOnly: true })
				yield* play.fire(role("button", { name: "Status: Todo" }), "press", press)
				yield* play.fire(Locator.tag("input"), "input", { value: "zzz" })
				yield* play.expect(Locator.text("No status matches “zzz”")).toExist()
				yield* play.fire(Locator.tag("input"), "input", { value: "" })
				yield* play.expect(role("radio", { name: "Done" })).toExist()
				expect(play.root.emitted).toEqual([])
			}),
		))
})

const GlyphScreen = Native.component({ name: "GlyphScreen", model: Schema.Struct({}), message: Schema.Never, reads: { theme: themeSource } }).make({
	init: () => ({}),
	update: {},
	view: (h) =>
		h.view.children(
			GlyphView(h, { _tag: "Ring", color: "#5e6ad2", progress: 0.5, label: "In progress" }),
			GlyphView(h, { _tag: "Bars", level: 2, label: "High" }),
			GlyphView(h, { _tag: "Person", id: "ada", name: "Ada Lovelace", agent: false, presence: "away" }),
			GlyphView(h, { _tag: "Swatch", color: "#e5484d" }),
		),
})

describe("native glyphs", () => {
	it("names a ring, bars and a person for a screen reader, and draws a person's initials", () => {
		const s = Scene.start(GlyphScreen, {})
		s.expect(role("img", { name: "In progress" })).toExist()
		s.expect(role("img", { name: "High" })).toExist()
		s.expect(role("img", { name: "Ada Lovelace, away" })).toExist()
		s.expect(Locator.text("AL")).toExist()
	})
})
