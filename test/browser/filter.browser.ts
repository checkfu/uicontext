import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Outcome } from "../../src/domain/Outcome.ts"
import { encodeView, Property, View, viewOf } from "../../src/domain/Record.ts"
import { FieldEditor } from "../../src/FieldEditor.ts"
import { emptyFilter, FilterBar, type Filter, ViewToolbar } from "../../src/Filter.ts"
import { find, mount, spokenName, until } from "./harness.ts"

const Message = UiSchema.TaggedEnum({
	Saved: { label: Schema.String, request: Schema.optional(Schema.String) },
	Resolved: { refused: Schema.NullOr(Schema.String) },
})
const filter: Filter = { match: "all", conditions: [{ key: "name", op: "contains", value: "Q4" }] }
const Host = Html.component({
	name: "FilterHost",
	props: Schema.Struct({ trackSave: Schema.Boolean }),
	model: Schema.Struct({ saved: Schema.String, request: Schema.NullOr(Schema.String), outcome: Schema.NullOr(Outcome) }),
	message: Message,
}).make({
	init: () => ({ saved: "", request: null, outcome: null }),
	update: {
		Saved: ($, { label, request }) => $.evolve({ saved: label, request: request ?? null }),
		Resolved: ($, { refused }) =>
			$.model.request === null ? $.model : $.evolve({ outcome: refused === null ? { _tag: "Accepted", request: $.model.request } : { _tag: "Refused", request: $.model.request, reason: refused } }),
	},
	view: (h, model) =>
		h.div.children(
			FilterBar(h, {
				props: {
					label: "Projects",
					properties: [{ key: "name", label: "Name", kind: "text" }],
					filter,
					views: [
						{ id: "all", label: "All projects", view: viewOf({ filter: emptyFilter }), shared: true },
						model.outcome?._tag === "Accepted" ? { id: "saved", label: model.saved, view: viewOf({ filter }) } : null,
					].filter((view) => view !== null),
					view: model.outcome?._tag === "Accepted" ? "saved" : "all",
					outcome: h.props.trackSave ? model.outcome : undefined,
				},
				onEmit: {
					RequestedChangeFilter: () => undefined,
					RequestedSelectView: () => undefined,
					RequestedSaveView: ({ label, request }) => Message.Saved({ label, request }),
					RequestedDeleteView: () => undefined,
				},
			}),
			h.output.attrs({ "data-request": model.request ?? undefined }).children(model.saved),
			h.button.attrs({ type: "button", id: "refuse" }).on("click", Message.Resolved({ refused: "That view already exists." })),
			h.button.attrs({ type: "button", id: "accept" }).on("click", Message.Resolved({ refused: null })),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

it.each(["button", "Enter"])("submits a saved filter view using %s and closes its native popover", async (method) => {
	const mounted = mount(Host, { trackSave: false })
	dispose = mounted.dispose
	const popover = await find(mounted.root, '[aria-label="Save as a new view"]')
	const trigger = await find(mounted.root, `button[popovertarget="${CSS.escape(popover.id)}"]`)
	const input = await find<HTMLInputElement>(popover, 'input[aria-label="View name"]')
	await userEvent.click(trigger)
	await until(() => popover.matches(":popover-open"), "Save as view is open")
	await userEvent.fill(input, "Quarterly projects")
	if (method === "button") {
		await userEvent.click(await find(popover, 'button[type="submit"]'))
	} else {
		await userEvent.keyboard("{Enter}")
	}
	await until(() => mounted.root.querySelector("output")?.textContent === "Quarterly projects", "the host receives it")
	await until(() => !popover.matches(":popover-open"), "Save as view is closed")
	expect(document.activeElement).toBe(trigger)
})

it("keeps a refused draft open and closes only when the retry succeeds", async () => {
	const mounted = mount(Host, { trackSave: true })
	dispose = mounted.dispose
	const popover = await find(mounted.root, '[aria-label="Save as a new view"]')
	const trigger = await find(mounted.root, `button[popovertarget="${CSS.escape(popover.id)}"]`)
	const input = await find<HTMLInputElement>(popover, 'input[aria-label="View name"]')
	const save = await find(popover, 'button[type="submit"]')
	const output = await find(mounted.root, "output")
	expect(mounted.root.textContent).toContain("Save for everyone")
	await userEvent.click(trigger)
	await userEvent.fill(input, "Quarterly projects")
	await userEvent.click(save)
	await until(() => output.dataset["request"] !== undefined, "the host receives a correlated request")
	const first = output.dataset["request"]
	expect(popover.matches(":popover-open")).toBe(true)
	expect(save.getAttribute("aria-disabled")).toBe("true")
	;(await find(mounted.root, "#refuse")).click()
	await until(() => popover.querySelector('[role="alert"]')?.textContent === "That view already exists.", "refusal is shown")
	expect(popover.matches(":popover-open")).toBe(true)
	expect(input.value).toBe("Quarterly projects")
	await userEvent.fill(input, "Quarterly projects 2026")
	await userEvent.keyboard("{Enter}")
	await until(() => output.textContent === "Quarterly projects 2026", "the user can submit the corrected draft")
	expect(output.dataset["request"]).not.toBe(first)
	expect(popover.matches(":popover-open")).toBe(true)
	;(await find(mounted.root, "#accept")).click()
	await until(() => !popover.matches(":popover-open"), "success closes the popover")
	expect(mounted.root.textContent).not.toContain("Save for everyone")
	expect(trigger.isConnected).toBe(true)
	expect(popover.isConnected).toBe(true)
	expect(document.activeElement).toBe(trigger)
	await userEvent.click(trigger)
	expect(input.value).toBe("")
})

// --- the View Toolbar ----------------------------------------------------------------------------------

const toolbarFields: ReadonlyArray<Property> = [
	{
		key: "stage",
		label: "Stage",
		kind: "select",
		options: [
			{ value: "lead", label: "Lead" },
			{ value: "won", label: "Won" },
		],
	},
	{ key: "value", label: "Value", kind: "number" },
	{ key: "fit", label: "Fit", kind: "rating" },
]

const ToolbarMessage = UiSchema.TaggedEnum({
	RequestedViewToolbar: { view: View },
	RequestedEditFieldToolbar: { key: Schema.NullOr(Schema.String) },
})

const ToolbarHost = Html.component({
	name: "ToolbarHost",
	props: Schema.Struct({ withViews: Schema.Boolean }),
	model: Schema.Struct({ view: View, editing: Schema.String }),
	message: ToolbarMessage,
}).make({
	init: () => ({ view: viewOf({ layout: "table" }), editing: "" }),
	update: {
		RequestedViewToolbar: ($, { view }) => $.evolve({ view }),
		RequestedEditFieldToolbar: ($, { key }) => $.evolve({ editing: key ?? "new" }),
	},
	view: (h, model) =>
		h.div.children(
			ViewToolbar(h, {
				props: {
					label: "Deals",
					fields: toolbarFields,
					view: model.view,
					...(h.props.withViews
						? { views: [{ id: "all", label: "All deals", view: viewOf({ layout: "table" }), shared: true }], active: "all" }
						: {}),
					layouts: ["table", "board", "calendar"],
					can: ["editFields"],
					controls: "shown",
				},
				onEmit: {
					RequestedView: ({ view }) => ToolbarMessage.RequestedViewToolbar({ view }),
					RequestedSelectView: () => undefined,
					RequestedSaveView: () => undefined,
					RequestedDeleteView: () => undefined,
					RequestedRenameView: () => undefined,
					RequestedShareView: () => undefined,
					RequestedMarkView: () => undefined,
					RequestedEditField: ({ key }) => ToolbarMessage.RequestedEditFieldToolbar({ key }),
					RequestedMakeDefault: () => undefined,
				},
			}),
			h.output.attrs({ "data-editing": model.editing }).children(encodeView(model.view)),
		),
})

const shownView = (root: HTMLElement) => JSON.parse(root.querySelector("output")?.textContent ?? "{}") as View
const visible = (element: Element) => element.getClientRects().length > 0
const buttonIn = (root: ParentNode, name: RegExp) =>
	[...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => visible(b) && name.test(b.textContent ?? ""))
const menuItem = async (name: string) => {
	const pick = () =>
		[...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find((i) => visible(i) && i.textContent?.includes(name))
	await until(() => pick() !== undefined, `the menu item ${name}`)
	return pick()!
}

it("switches the layout from the segmented control, and from a menu when narrow", async () => {
	const wide = mount(ToolbarHost, { withViews: false }, { width: 900 })
	dispose = wide.dispose
	await until(() => [...wide.root.querySelectorAll('[role="radio"]')].some(visible), "the segmented control shows")
	const board = [...wide.root.querySelectorAll<HTMLElement>('[role="radio"]')].find((r) => r.textContent?.includes("Board"))!
	await userEvent.click(board)
	await until(() => shownView(wide.root).layout === "board", "the host shows the board")
	await wide.dispose()

	const narrow = mount(ToolbarHost, { withViews: false }, { width: 390 })
	dispose = narrow.dispose
	await until(() => buttonIn(narrow.root, /Table/) !== undefined, "the layout menu shows")
	expect([...narrow.root.querySelectorAll('[role="radio"]')].some(visible)).toBe(false)
	await userEvent.click(buttonIn(narrow.root, /Table/)!)
	await userEvent.click(await menuItem("Calendar"))
	await until(() => shownView(narrow.root).layout === "calendar", "the menu picks a layout")
})

it("sorts, hides a field and asks for a new field from its menus", async () => {
	const mounted = mount(ToolbarHost, { withViews: true }, { width: 1100 })
	dispose = mounted.dispose
	await until(() => buttonIn(mounted.root, /^Sort/) !== undefined, "the Sort menu")
	await userEvent.click(buttonIn(mounted.root, /^Sort/)!)
	// the Sort panel adds a level from its "Add a sort" list
	await until(() => document.querySelector('select[aria-label="Add a sort"]') !== null, "the Sort panel")
	await userEvent.selectOptions(document.querySelector<HTMLSelectElement>('select[aria-label="Add a sort"]')!, "value")
	await until(() => shownView(mounted.root).sort[0]?.key === "value", "sorted by value")
	await userEvent.keyboard("{Escape}")
	await until(() => buttonIn(mounted.root, /^Sort: Value/) !== undefined, "the button shows the sort")
	// the saved view now has unsaved changes
	await find(mounted.root, '[aria-label="unsaved changes"]')
	await userEvent.click(buttonIn(mounted.root, /^Fields/)!)
	await userEvent.click(await menuItem("Fit"))
	await until(() => shownView(mounted.root).hidden.includes("fit"), "Fit is hidden")
	await userEvent.click(await menuItem("New field"))
	await until(() => mounted.root.querySelector("output")?.dataset["editing"] === "new", "asks for a new field")
})

// --- the Field Editor ----------------------------------------------------------------------------------

const EditorMessage = UiSchema.TaggedEnum({
	RequestedSaveFieldEditor: { request: Schema.String, field: Property },
	RequestedCloseFieldEditor: {},
	CompletedAnswer: { request: Schema.String, refused: Schema.NullOr(Schema.String) },
})

// the app answers after a moment: a field named Region is refused, any other is accepted
const Answer = Command.make(
	"Answer",
	{ args: { request: Schema.String, refused: Schema.NullOr(Schema.String) } },
	(args) => Effect.sleep("400 millis").pipe(Effect.as(EditorMessage.CompletedAnswer(args))),
)

const EditorHost = Html.component({
	name: "EditorHost",
	model: Schema.Struct({ open: Schema.Boolean, outcome: Schema.NullOr(Outcome), saved: Schema.String }),
	message: EditorMessage,
}).make({
	init: () => ({ open: true, outcome: null, saved: "" }),
	update: {
		RequestedSaveFieldEditor: ($, { request, field }) =>
			$.evolve({ outcome: { _tag: "Pending", request }, saved: `${field.key}:${field.kind}` }).run(
				Answer.make({ request, refused: field.label === "Region" ? "Someone just added Region." : null }),
			),
		RequestedCloseFieldEditor: ($) => $.evolve({ open: false }),
		CompletedAnswer: ($, { request, refused }) =>
			$.evolve({
				outcome: refused === null ? { _tag: "Accepted", request } : { _tag: "Refused", request, reason: refused },
			}),
	},
	view: (h, model) =>
		h.div.children(
			FieldEditor(h, {
				props: { open: model.open, field: null, fields: toolbarFields, outcome: model.outcome },
				onEmit: {
					RequestedSaveField: (e) => EditorMessage.RequestedSaveFieldEditor(e),
					RequestedDeleteField: () => undefined,
					RequestedClose: () => EditorMessage.RequestedCloseFieldEditor(),
				},
			}),
			h.output.attrs({ "data-open": String(model.open) }).children(model.saved),
		),
})

it("creates a field: checks the name, is busy while pending, shows a refusal, closes when accepted", async () => {
	const mounted = mount(EditorHost, {})
	dispose = mounted.dispose
	const dialog = await find<HTMLElement>(mounted.root, "[data-dialog-portal]")
	await until(() => dialog.matches(":popover-open"), "the editor is open")
	const name = await find<HTMLInputElement>(dialog, 'input[placeholder="Field name"]')
	const submit = await find<HTMLButtonElement>(dialog, 'button[type="submit"]')
	const output = await find(mounted.root, "output")
	await userEvent.click(submit)
	await until(() => dialog.textContent?.includes("Give the field a name.") === true, "the name is required")
	await userEvent.fill(name, "value")
	await userEvent.click(submit)
	await until(() => dialog.textContent?.includes("There's already a field named value.") === true, "names differ")
	await userEvent.fill(name, "Region")
	await userEvent.keyboard("{Enter}")
	await until(() => output.textContent === "region:text", "the host gets the field")
	await until(() => spokenName(submit) === "Saving…", "busy while pending")
	await until(() => dialog.querySelector('[role="alert"]')?.textContent === "Someone just added Region.", "the refusal shows")
	expect(dialog.matches(":popover-open")).toBe(true)
	expect(name.value).toBe("Region")
	await userEvent.fill(name, "Sales region")
	await userEvent.click(submit)
	await until(() => output.textContent === "salesRegion:text", "the retry goes out")
	await until(() => output.dataset["open"] === "false", "accepted closes the editor")
	await until(() => !dialog.matches(":popover-open"), "the dialog closes")
})

// a board's toolbar on a phone, filtered and counting: one row, with Clear and the count in More
const FilteredHost = Html.component({
	name: "FilteredToolbarHost",
	props: Schema.Struct({}),
	model: Schema.Struct({ view: View }),
	message: ToolbarMessage,
}).make({
	init: () => ({ view: viewOf({ layout: "board", filter: { match: "all", conditions: [{ key: "stage", op: "isNot", value: ["lead", "won"] }] } }) }),
	update: {
		RequestedViewToolbar: ($, { view }) => $.evolve({ view }),
		RequestedEditFieldToolbar: ($) => $.model,
	},
	view: (h, model) =>
		h.div.children(
			ViewToolbar(h, {
				props: { label: "Deals", fields: toolbarFields, view: model.view, layouts: ["table", "board"], display: true, count: { shown: 84, total: 111, noun: { one: "deal", other: "deals" } } },
				onEmit: {
					RequestedView: ({ view }) => ToolbarMessage.RequestedViewToolbar({ view }),
					RequestedSelectView: () => undefined,
					RequestedSaveView: () => undefined,
					RequestedDeleteView: () => undefined,
					RequestedRenameView: () => undefined,
					RequestedShareView: () => undefined,
					RequestedMarkView: () => undefined,
					RequestedEditField: () => undefined,
					RequestedMakeDefault: () => undefined,
				},
			}),
			h.output.children(encodeView(model.view)),
		),
})

it("keeps a filtered toolbar to one row on a phone, with Clear and the count in More", async () => {
	const mounted = mount(FilteredHost, {}, { width: 390 })
	dispose = mounted.dispose
	await until(() => buttonIn(mounted.root, /Filter/) !== undefined, "the toolbar shows")
	const chip = [...mounted.root.querySelectorAll<HTMLElement>("button")].find((b) => visible(b) && /Stage/.test(b.textContent ?? ""))!
	const display = mounted.root.querySelector<HTMLElement>('[aria-label="Display options"]')!
	const more = mounted.root.querySelector<HTMLElement>('[aria-label="More"]')!
	const rows = new Set([buttonIn(mounted.root, /Filter/)!, chip, display, more].map((e) => Math.round(e.getBoundingClientRect().top / 8)))
	expect(rows.size).toBe(1)
	expect(buttonIn(mounted.root, /^Clear$/)).toBeUndefined()
	expect(visible(mounted.root.querySelector('[role="status"]')!) && mounted.root.querySelector<HTMLElement>('[role="status"]')!.getBoundingClientRect().width > 1).toBe(false)
	await userEvent.click(more)
	await until(() => [...document.querySelectorAll<HTMLElement>('[role="menu"] *')].some((e) => visible(e) && e.textContent === "84 of 111 deals"), "More says the count")
	await userEvent.click(await menuItem("Clear filters"))
	await until(() => shownView(mounted.root).filter.conditions.length === 0, "More clears the filter")
})
