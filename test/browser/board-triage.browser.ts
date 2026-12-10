import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { Board } from "../../src/Board.ts"
import { Item, Outcome, type Property, Value } from "../../src/Property.ts"
import { Toaster } from "../../src/Toast.ts"
import { find, mount, until } from "./harness.ts"

// Keyboard triage on a board, as a person does it: j and k move, x selects, a shortcut's picker
// changes every selected card at once, a refused change comes back with a toast, and a peek gives
// focus back to the card.

const fields: ReadonlyArray<Property> = [
	{
		key: "status",
		label: "Status",
		kind: "select",
		options: [
			{ value: "todo", label: "Todo" },
			{ value: "doing", label: "In Progress" },
			{ value: "done", label: "Done" },
		],
	},
	{
		key: "priority",
		label: "Priority",
		kind: "select",
		empty: "No priority",
		options: [
			{ value: "high", label: "High" },
			{ value: "low", label: "Low" },
		],
	},
	{ key: "estimate", label: "Estimate", kind: "number" },
]

const records: ReadonlyArray<Item> = [
	{ id: "a", prefix: "ENG-1", title: "Export drops the last row", values: { status: "todo", priority: "low", estimate: 3 } },
	{ id: "b", prefix: "ENG-2", title: "Search flashes", values: { status: "todo", priority: "low", estimate: null } },
	{ id: "c", prefix: "ENG-3", title: "Badge contrast", values: { status: "todo", priority: null, estimate: 2 } },
	{ id: "d", prefix: "ENG-4", title: "Bulk move", values: { status: "doing", priority: "high", estimate: 1 } },
]

const Message = UiSchema.TaggedEnum({
	RequestedEditBoard: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedOpenBoard: { item: Schema.String },
})

// The app accepts every change at once, except Done without an estimate.
const Host = Html.component({
	name: "BoardTriageHost",
	model: Schema.Struct({ records: Schema.Array(Item), outcomes: Schema.Array(Outcome), opened: Schema.String }),
	message: Message,
}).make({
	init: () => ({ records, outcomes: [], opened: "" }),
	update: {
		RequestedEditBoard: ($, { request, item, key, value }) => {
			const record = $.model.records.find((r) => r.id === item)
			if (key === "status" && value === "done" && record?.values.estimate === null) {
				return $.evolve({
					outcomes: (o) => [...o, { _tag: "Refused" as const, request, reason: "Done needs an estimate first." }],
				})
			}
			return $.evolve({
				records: (all) => all.map((r) => (r.id === item ? { ...r, values: { ...r.values, [key]: value } } : r)),
				outcomes: (o) => [...o, { _tag: "Accepted" as const, request }],
			})
		},
		RequestedOpenBoard: ($, { item }) => $.evolve({ opened: item }),
	},
	view: (h, model) =>
		Toaster(h, {
			children: [
				h.div.attrs({ style: "height: 640px; display: flex; flex-direction: column" }).children(
					Board(h, {
						props: {
							label: "Backlog",
							// the side sheet: these steps check it takes focus and gives it back
							peek: "sheet",
							records: model.records,
							fields,
							view: { groupBy: "status" },
							shortcuts: [
								{ key: "s", field: "status" },
								{ key: "p", field: "priority" },
							],
							outcomes: model.outcomes,
						},
						onEmit: {
							RequestedNewChoice: () => undefined,
							RequestedColumnVisibility: () => undefined,
							RequestedEdit: (e) => Message.RequestedEditBoard(e),
							RequestedOpen: ({ item }) => Message.RequestedOpenBoard({ item }),
							RequestedCreate: () => undefined,
							RequestedAction: () => undefined,
							RequestedReorder: () => undefined,
							RequestedView: () => undefined,
							Selected: () => undefined,
						},
					}),
				),
				h.output.attrs({ id: "opened" }).children(model.opened),
			],
		}),
})

const card = (name: string) => page.getByRole("article", { name })
const focusedName = () => document.activeElement?.getAttribute("aria-label") ?? ""
const columnOf = (root: ParentNode, name: string) =>
	[...root.querySelectorAll("section")].find((s) => s.querySelector('[aria-roledescription="card"][aria-label="' + name + '"]') !== null)
		?.querySelector("h3")?.textContent ?? ""

it("moves with j and k, selects with x, and changes every selected card from a shortcut's picker", async () => {
	const { root, dispose } = mount(Host, {})
	try {
		;(await find<HTMLElement>(root, '[aria-label="ENG-1 Export drops the last row"]')).focus()
		await userEvent.keyboard("j")
		await until(() => focusedName() === "ENG-2 Search flashes", "j moves to the next card")
		await userEvent.keyboard("j")
		await until(() => focusedName() === "ENG-3 Badge contrast", "j again")
		await userEvent.keyboard("k")
		await until(() => focusedName() === "ENG-2 Search flashes", "k moves back")
		await userEvent.keyboard("k")
		await until(() => focusedName() === "ENG-1 Export drops the last row", "k to the first card")

		// x selects ENG-1, Shift+j adds ENG-2
		await userEvent.keyboard("x")
		await userEvent.keyboard("{Shift>}j{/Shift}")
		await expect.element(card("ENG-1 Export drops the last row")).toHaveAttribute("data-selected", "true")
		await expect.element(card("ENG-2 Search flashes")).toHaveAttribute("data-selected", "true")
		await expect.element(card("ENG-3 Badge contrast")).toHaveAttribute("data-selected", "false")
		await expect.element(page.getByText("2 selected")).toBeVisible()

		// p opens Priority's picker on the focused card; a pick changes both selected cards
		await userEvent.keyboard("p")
		const high = page.getByRole("menuitem", { name: "High", exact: true })
		await expect.element(high).toBeVisible()
		await high.click()
		await until(
			() => root.querySelectorAll('[aria-description*="Priority: High"]').length === 3,
			"both selected cards (and the one already high) read High",
		)
		await expect.element(card("ENG-3 Badge contrast")).not.toHaveAttribute("aria-description", expect.stringContaining("High"))
		// focus came back to the card the picker opened on
		await until(() => focusedName() === "ENG-2 Search flashes", "focus is back on the card")
	} finally {
		await dispose()
	}
})

it("sends a refused change back to its column with a toast, and keeps the accepted one", async () => {
	const { root, dispose } = mount(Host, {})
	try {
		;(await find<HTMLElement>(root, '[aria-label="ENG-1 Export drops the last row"]')).focus()
		await userEvent.keyboard("x")
		await userEvent.keyboard("{Shift>}j{/Shift}")
		await userEvent.keyboard("s")
		const done = page.getByRole("menuitem", { name: "Done", exact: true })
		await expect.element(done).toBeVisible()
		await done.click()
		// ENG-1 has an estimate and moves; ENG-2 doesn't, is refused and comes back to Todo
		await until(() => columnOf(root, "ENG-1 Export drops the last row") === "Done", "ENG-1 moves to Done")
		await until(() => columnOf(root, "ENG-2 Search flashes") === "Todo", "ENG-2 is back in Todo")
		await expect.element(page.getByText("Couldn't change Status")).toBeVisible()
		await expect.element(page.getByText("ENG-2 Search flashes: Done needs an estimate first. The old value is back.")).toBeVisible()
		// the card says why, too
		await expect.element(card("ENG-2 Search flashes").getByText("Done needs an estimate first.")).toBeVisible()
	} finally {
		await dispose()
	}
})

it("peeks with Space, steps with j, and gives focus back to the card on Escape", async () => {
	const { root, dispose } = mount(Host, {})
	try {
		;(await find<HTMLElement>(root, '[aria-label="ENG-1 Export drops the last row"]')).focus()
		await userEvent.keyboard(" ")
		const peek = await find<HTMLElement>(document, "[role='dialog'][aria-labelledby]")
		const title = () => document.getElementById(peek.getAttribute("aria-labelledby") ?? "")?.textContent ?? ""
		await until(() => title() === "Export drops the last row", "the peek shows the focused card")
		await until(() => peek.textContent?.includes("1 of 4") === true, "and where it is")
		await until(() => peek.contains(document.activeElement), "focus is in the peek")
		await userEvent.keyboard("j")
		await until(() => title() === "Search flashes", "j steps to the next card")
		await userEvent.keyboard("{Escape}")
		await until(() => !peek.isConnected || peek.getAttribute("data-open") === null || !peek.contains(document.activeElement), "Escape closes it")
		await until(() => focusedName() === "ENG-2 Search flashes", "focus returns to the card the peek ended on")
		// the hover action peeks too, and Open in the peek asks for the record
		await card("ENG-4 Bulk move").hover()
		await page.getByRole("button", { name: "Peek at ENG-4 Bulk move" }).click()
		const again = await find<HTMLElement>(document, "[role='dialog'][aria-labelledby]")
		await until(
			() => document.getElementById(again.getAttribute("aria-labelledby") ?? "")?.textContent === "Bulk move",
			"the hover action peeks at its card",
		)
		await page.getByRole("button", { name: /^Open/u }).click()
		await until(() => root.querySelector("#opened")?.textContent === "d", "Open asks for the record")
	} finally {
		await dispose()
	}
})
