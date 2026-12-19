import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Menu } from "effect/ui/kit"
import { Schema } from "effect"
import { expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { type Property, Value } from "../../src/domain/Record.ts"
import { ChoicePicker, choicePickerStyle } from "../../src/ChoicePicker.ts"
import { Dialog } from "../../src/Dialog.ts"
import { only } from "../../src/Emit.ts"
import { motionStyles } from "../../src/Motion.ts"
import { NONE, pickerItems } from "../../src/PropertyPickers.core.ts"
import { PropertyPickers } from "../../src/PropertyPickers.ts"
import { sx } from "../../src/Sx.ts"
import { find, frames, mount, until } from "./harness.ts"

// A field's picker closes with focus back on the button that opened it: the field's own button, or
// the button a page key opened the menu from, its search focused through the ref a page gives it.

const status: Property = { key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "doing", label: "In Progress" }, { value: "done", label: "Done" }] }
const assignee: Property = { key: "assignee", label: "Assignee", kind: "person", empty: "No assignee", options: [{ value: "ada", label: "Ada" }, { value: "lin", label: "Lin" }] }
const priority: Property = { key: "priority", label: "Priority", kind: "select", empty: "No priority", options: [{ value: "high", label: "High" }, { value: "low", label: "Low" }] }
const fields: ReadonlyArray<Property> = [status, assignee, priority]
const values: Readonly<Record<string, Value>> = { status: "todo", assignee: null, priority: null }

const Message = UiSchema.TaggedEnum({ Changed: { key: Schema.String, value: Value } })
const DialogMessage = UiSchema.TaggedEnum({ Changed: { key: Schema.String, value: Value }, Closed: {} })

const PickersHost = Html.component({
	name: "PickerFocusHost",
	model: Schema.Struct({ values: Schema.Record(Schema.String, Value) }),
	message: Message,
}).make({
	init: () => ({ values }),
	update: { Changed: ($, { key, value }) => $.evolve({ values: (v) => ({ ...v, [key]: value }) }) },
	view: (h, model) =>
		PropertyPickers(h, {
			props: { label: "Properties", fields, values: model.values },
			onEmit: { RequestedChange: ({ key, value }) => Message.Changed({ key, value }) },
		}),
})

/** The pickers as a create dialog shows them. */
const DialogHost = Html.component({
	name: "PickerFocusDialogHost",
	model: Schema.Struct({ open: Schema.Boolean, values: Schema.Record(Schema.String, Value) }),
	message: DialogMessage,
}).make({
	init: () => ({ open: true, values }),
	update: {
		Changed: ($, { key, value }) => $.evolve({ values: (v) => ({ ...v, [key]: value }) }),
		Closed: ($) => $.evolve({ open: false }),
	},
	view: (h, model) =>
		Dialog(h, {
			open: model.open,
			title: "New issue",
			instant: true,
			onOpenChange: () => DialogMessage.Closed(),
			children: [
				PropertyPickers(h, {
					props: { label: "Properties", fields, values: model.values },
					onEmit: { RequestedChange: ({ key, value }) => DialogMessage.Changed({ key, value }) },
				}),
			],
		}),
})

/** A field's button, by the label it is named with: "Status: Todo". */
const fieldButton = (root: ParentNode, label: string) => find<HTMLButtonElement>(root, `[role="group"] button[aria-label^="${label}:"]`)

/** The search of the menu open for `label`'s field, by its placeholder: "Change priority…". */
const searchFor = (root: ParentNode, label: string) => {
	const input = root.querySelector<HTMLInputElement>("[data-menu-popup] input")
	return input?.placeholder === `Change ${label.toLowerCase()}…` ? input : undefined
}

it("gives focus back to the field whose menu Escape closed: the third one, then another", async () => {
	const { root, dispose } = mount(PickersHost, {})
	try {
		const priority = await fieldButton(root, "Priority")
		const status = await fieldButton(root, "Status")
		// opened from the keyboard: Enter on the third field's button
		priority.focus()
		await userEvent.keyboard("{Enter}")
		await until(() => document.activeElement === searchFor(root, "Priority"), "the Priority search has focus")
		await userEvent.keyboard("{Escape}")
		await frames()
		expect(root.querySelector("[data-menu-trigger]")).toBeNull()
		expect(document.activeElement).toBe(priority)
		// opened by the pointer: focus goes back to that field, not to the one before it
		await userEvent.click(status)
		await until(() => document.activeElement === searchFor(root, "Status"), "the Status search has focus")
		await userEvent.keyboard("{Escape}")
		await frames()
		expect(document.activeElement).toBe(status)
	} finally {
		await dispose()
	}
})

it("gives focus back to the field whose menu a pick closed", async () => {
	const { root, dispose } = mount(PickersHost, {})
	try {
		const status = await fieldButton(root, "Status")
		await userEvent.click(status)
		await until(() => document.activeElement === searchFor(root, "Status"), "the Status search has focus")
		await userEvent.click(await find<HTMLElement>(root, '[data-menu-popup] [data-menu-item="done"]'))
		await frames()
		expect(status.getAttribute("aria-label")).toBe("Status: Done")
		expect(root.querySelector("[data-menu-trigger]")).toBeNull()
		expect(document.activeElement).toBe(status)
	} finally {
		await dispose()
	}
})

it("gives focus back inside a dialog, and leaves the next Escape to the dialog", async () => {
	const { dispose } = mount(DialogHost, {})
	try {
		// the dialog draws its content in a portal, so the page is the scope here
		const priority = await fieldButton(document, "Priority")
		// a closed dialog stays in the page, hidden
		const dialogOpen = () => document.querySelector<HTMLElement>("[data-dialog-portal]")?.checkVisibility() === true
		priority.focus()
		await userEvent.keyboard("{Enter}")
		await until(() => document.activeElement === searchFor(document, "Priority"), "the Priority search has focus")
		await userEvent.keyboard("{Escape}")
		await frames()
		expect(document.activeElement).toBe(priority)
		expect(dialogOpen()).toBe(true)
		await userEvent.keyboard("{Escape}")
		await until(() => !dialogOpen(), "the next Escape closes the dialog")
	} finally {
		await dispose()
	}
})

const Search = Html.ref("PickerFocus.search", "input")
// the browser gives a popover a border, padding and a background: the popup draws those
const positioner = { style: "z-index:60;margin:0;padding:0;border:0;background:transparent;overflow:visible" }

const PickerMessage = UiSchema.TaggedEnum({
	OpenedField: { key: Schema.String },
	ClosedMenu: {},
	TypedQuery: { query: Schema.String },
	PickedChoice: { value: Schema.String },
})

/** A page's own picker: three plain buttons open one menu, the key p opens one for Priority, and the update that opens focuses the search through its ref. */
const KeyedPicker = Html.component({
	name: "KeyedPicker",
	model: Schema.Struct({ values: Schema.Record(Schema.String, Value), open: Schema.NullOr(Schema.String), query: Schema.String }),
	message: PickerMessage,
}).make({
	init: () => ({ values, open: null, query: "" }),
	update: {
		// the update that opens a field also focuses the search through the ref given to ChoicePicker
		OpenedField: ($, { key }) => $.evolve({ open: key, query: "" }).run(HtmlCommand.focus(Search, () => Component.noop)),
		ClosedMenu: ($) => ($.model.open === null ? $.model : $.evolve({ open: null })),
		TypedQuery: ($, { query }) => $.evolve({ query }),
		PickedChoice: ($, { value }) => {
			const key = $.model.open
			return key === null ? $.model : $.evolve({ open: null, values: (v) => ({ ...v, [key]: value }) })
		},
	},
	view: (h, model) => {
		const triggerId = h.id("picker")
		const field = model.open === null ? undefined : fields.find((f) => f.key === model.open)
		const items = field === undefined ? [] : pickerItems(field, model.values[field.key] ?? null)
		return Menu(h, {
			props: {
				open: field !== undefined,
				triggerId: field === undefined ? null : triggerId,
				items,
				query: model.query,
				autoHighlight: "always",
				side: "bottom",
				align: "start",
				sideOffset: 4,
			},
			onEmit: only({
				RequestedClose: () => PickerMessage.ClosedMenu(),
				RequestedQuery: ({ query }) => PickerMessage.TypedQuery({ query }),
				Picked: ({ value }) => PickerMessage.PickedChoice({ value }),
			}),
			view: (menu) =>
				h.div
					.attrs({ tabindex: "0" })
					// like a page key: p opens the Priority picker while none is open
					.on("keydown", ({ key }) => (key === "p" && model.open === null ? PickerMessage.OpenedField({ key: "priority" }) : undefined), { preventDefault: true })
					.children(
						...fields.map((property) => {
							// as PropertyPickers draws them: only the open field's button is the trigger, by the id the Menu reads there
							const element = h.button
								.key(property.key)
								.attrs({ type: "button", id: model.open === property.key ? triggerId : undefined, "aria-label": property.label })
							return (model.open === property.key ? menu.trigger({ element }) : element.on("click", PickerMessage.OpenedField({ key: property.key }))).children(
								`${property.label}: ${model.values[property.key] ?? property.empty ?? "empty"}`,
							)
						}),
						menu
							.positioner(h.div)
							.attrs(positioner)
							.children(
								menu
									.popup(h.div)
									.attrs(sx(motionStyles.popup, choicePickerStyle.popup))
									.children(
										...ChoicePicker(h, menu, {
											label: field?.label ?? "Properties",
											placeholder: field === undefined ? "" : `Change ${field.label.toLowerCase()}…`,
											ref: Search,
											items,
											none: NONE,
											empty: "No matches",
										}),
									),
							),
					),
		})
	},
})

it("gives focus back to the button a page key opened the menu from", async () => {
	const { root, dispose } = mount(KeyedPicker, {})
	try {
		const page = await find<HTMLElement>(root, '[tabindex="0"]')
		const search = await find<HTMLInputElement>(root, "[data-menu-popup] input")
		const priority = await find<HTMLButtonElement>(root, 'button[aria-label="Priority"]')
		page.focus()
		await until(() => document.activeElement === page, "the page has focus")
		// p opens Priority, as a page key, with its search focused through the ref; Lin is typed into it
		await userEvent.keyboard("pLin")
		await until(() => document.activeElement === search && search.value === "Lin", "the search has focus and the letters typed")
		await userEvent.keyboard("{Escape}")
		await frames()
		expect(root.querySelector("[data-menu-trigger]")).toBeNull()
		expect(document.activeElement).toBe(priority)
	} finally {
		await dispose()
	}
})
