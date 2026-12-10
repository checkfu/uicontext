import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { Item, Outcome, type Property, Value } from "../../src/Property.ts"
import { DataGrid } from "../../src/DataGrid.ts"
import { Toaster } from "../../src/Toast.ts"
import { find, mount, until } from "./harness.ts"

// Keyboard triage in the Data Grid: j and k move, x selects, a field's shortcut opens its picker
// on the focused row and the pick applies to every selected row; a refusal puts the old value back
// with a toast; Space peeks and Escape returns focus to the row's cell.

const fields: ReadonlyArray<Property> = [
	{
		key: "stage",
		label: "Stage",
		kind: "select",
		options: [
			{ value: "lead", label: "Lead", tone: "gray" },
			{ value: "trial", label: "Trial", tone: "blue" },
			{ value: "won", label: "Won", tone: "green" },
			{ value: "lost", label: "Lost", tone: "red" },
		],
	},
	{ key: "arr", label: "ARR", kind: "number", format: { style: "currency", currency: "USD", decimals: 0 } },
	{ key: "rating", label: "Rating", kind: "rating" },
]

const start: ReadonlyArray<Item> = [
	{ id: "c1", prefix: "CO-1", title: "Northwind Labs", values: { stage: "lead", arr: 120000, rating: 3 } },
	{ id: "c2", prefix: "CO-2", title: "Bluefin Freight", values: { stage: "lead", arr: 48000, rating: 2 } },
	{ id: "c3", prefix: "CO-3", title: "Harbor & Pine", values: { stage: "trial", arr: 230000, rating: 4 } },
]

const Message = UiSchema.TaggedEnum({
	RequestedEdit: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
})

const Host = Html.component({
	name: "GridTriage",
	model: Schema.Struct({
		records: Schema.Array(Item),
		outcomes: Schema.Array(Outcome),
		heard: Schema.Array(Schema.String),
	}),
	message: Message,
}).make({
	init: () => ({ records: start, outcomes: [], heard: [] }),
	update: {
		// the pretend server: a deal that was won can't be marked lost
		RequestedEdit: ($, { request, item, key, value }) => {
			const heard = (all: ReadonlyArray<string>) => [...all, `${item}.${key}=${String(value)}`]
			const record = $.model.records.find((r) => r.id === item)
			return value === "lost" && record?.values.stage === "won"
				? $.evolve({
						heard,
						outcomes: (o) => [...o, { _tag: "Refused" as const, request, reason: "A won deal can't be marked lost." }],
					})
				: $.evolve({
						heard,
						records: (all) => all.map((r) => (r.id === item ? { ...r, values: { ...r.values, [key]: value } } : r)),
						outcomes: (o) => [...o, { _tag: "Accepted" as const, request }],
					})
		},
	},
	view: (h, model) =>
		Toaster(h, {
			children: [
				h.div.attrs({ style: "height: 360px" }).children(
					DataGrid(h, {
						props: {
							label: "Companies",
							title: { label: "Company", editable: true },
							records: model.records,
							fields,
							outcomes: model.outcomes,
							// the side sheet: j and k step through rows in it, and Escape gives focus back
							peek: "sheet",
							shortcuts: [
								{ key: "s", field: "stage" },
								{ key: "r", field: "rating" },
							],
						},
						onEmit: {
							RequestedEdit: (e) => Message.RequestedEdit(e),
							RequestedOpen: () => undefined,
							RequestedAction: () => undefined,
							RequestedCreate: () => undefined,
							RequestedView: () => undefined,
							RequestedReorder: () => undefined,
							RequestedCellAction: () => undefined,
							RequestedAddColumn: () => undefined,
							RequestedColumnAction: () => undefined,
							Selected: () => undefined,
						},
					}),
				),
				h.output.children(model.heard.join(" ")),
			],
		}),
})

let dispose = async () => {}
afterEach(() => dispose())

/** Peek's dialog, while it shows a record. */
const peekDialog = () =>
	Array.from(document.querySelectorAll<HTMLElement>("[role='dialog'][aria-labelledby]")).find((d) => d.closest(":popover-open") !== null && (d.textContent ?? "") !== "")
const peeked = () => peekDialog()?.textContent ?? undefined

const cell = (root: HTMLElement, row: number, column: number) =>
	find(root, `tbody tr:nth-child(${row}) [aria-colindex="${column}"]`)

describe("Data Grid keyboard triage", () => {
	it("moves with j and k, selects with x, and a shortcut's pick edits every selected row", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const root = mounted.root
		const first = await cell(root, 1, 2)
		first.focus()
		await until(() => document.activeElement === first, "the first title cell has focus")
		await userEvent.keyboard("x")
		await until(() => first.closest("tr")?.getAttribute("aria-selected") === "true", "x selects the first row")
		await userEvent.keyboard("j")
		const second = await cell(root, 2, 2)
		await until(() => document.activeElement === second, "j moves down a row")
		await userEvent.keyboard("k")
		await until(() => document.activeElement === first, "k moves back up")
		await userEvent.keyboard("j")
		await until(() => document.activeElement === second, "j moves down again")
		await userEvent.keyboard("x")
		await until(() => second.closest("tr")?.getAttribute("aria-selected") === "true", "x selects the second row")
		// typing j, k or x never started an edit
		expect(root.querySelector("tbody input:not([type=checkbox])")).toBeNull()

		await userEvent.keyboard("s")
		const won = page.getByRole("menuitem", { name: "Won" })
		await expect.element(won).toBeVisible()
		// the picker sits on the focused row's Stage cell
		const trigger = await find(root, 'button[aria-label="Stage for 2 rows"]')
		expect(trigger.closest("tr")).toBe(second.closest("tr"))
		await won.click()
		const output = await find(root, "output")
		await until(() => output.textContent === "c1.stage=won c2.stage=won", "one edit per selected row")
		await until(() => document.activeElement === second, "focus goes back to the row's cell")
		expect((await cell(root, 1, 3)).textContent).toContain("Won")
		expect((await cell(root, 2, 3)).textContent).toContain("Won")
	})

	it("opens a shortcut's picker right after a title edit", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const root = mounted.root
		const first = await cell(root, 1, 2)
		first.focus()
		await until(() => document.activeElement === first, "the first title cell has focus")
		await userEvent.keyboard("{Enter}")
		const input = await find<HTMLInputElement>(root, 'tbody input[aria-label="Company"]')
		await until(() => document.activeElement === input, "Enter edits the title")
		await userEvent.keyboard(" Co{Enter}")
		await until(() => (root.querySelector("output")?.textContent ?? "") === "c1.title=Northwind Labs Co", "the title edit is requested")
		// Enter saves and moves down a row, as a spreadsheet does
		const second = await cell(root, 2, 2)
		await until(() => document.activeElement === second, "focus moves to the next row's title cell")
		await userEvent.keyboard("s")
		await expect.element(page.getByRole("menuitem", { name: "Won" })).toBeVisible()
		await page.getByRole("menuitem", { name: "Won" }).click()
		await until(() => (root.querySelector("output")?.textContent ?? "").endsWith("c2.stage=won"), "the pick edits that row")
	})

	it("a click that brings focus back to the edited title cell selects it and doesn't edit it again", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const root = mounted.root
		const first = await cell(root, 1, 2)
		await userEvent.dblClick(first)
		const input = await find<HTMLInputElement>(root, 'tbody input[aria-label="Company"]')
		await until(() => document.activeElement === input, "a double click edits the title")
		await userEvent.keyboard(" Co")
		// clicking away saves the title and takes focus out of the grid
		const away = document.createElement("button")
		away.textContent = "Elsewhere"
		root.append(away)
		await userEvent.click(away)
		await until(() => (root.querySelector("output")?.textContent ?? "") === "c1.title=Northwind Labs Co", "the title edit is requested")
		await until(() => !root.querySelector("table")!.contains(document.activeElement), "focus left the grid")
		// one click on the same cell brings focus back, as it does on any other cell
		await userEvent.click(first)
		await until(() => document.activeElement === first, "the click focuses the title cell")
		expect(root.querySelector('tbody input[aria-label="Company"]')).toBeNull()
		await userEvent.keyboard("s")
		await expect.element(page.getByRole("menuitem", { name: "Won" })).toBeVisible()
	})

	it("puts the old value back with a toast when the app refuses", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const root = mounted.root
		const first = await cell(root, 1, 2)
		first.focus()
		await userEvent.keyboard("s")
		await page.getByRole("menuitem", { name: "Won" }).click()
		await until(() => (root.querySelector("output")?.textContent ?? "") === "c1.stage=won", "the first pick is accepted")
		await until(() => document.activeElement === first, "focus is back on the title")
		await userEvent.keyboard("s")
		await page.getByRole("menuitem", { name: "Lost" }).click()
		const stage = await cell(root, 1, 3)
		await until(() => stage.getAttribute("aria-invalid") === "true", "the refused cell is marked")
		expect(stage.textContent).toContain("Won")
		await expect.element(page.getByText("Couldn't change Stage")).toBeVisible()
		await expect.element(page.getByText(/CO-1 Northwind Labs: A won deal can't be marked lost/u)).toBeVisible()
	})

	it("peeks with Space and gives focus back to the row's cell on Escape", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const root = mounted.root
		const arr = await cell(root, 2, 4)
		arr.focus()
		await until(() => document.activeElement === arr, "the ARR cell has focus")
		await userEvent.keyboard(" ")
		await until(() => peeked()?.includes("Bluefin Freight") === true, "Space opens Peek on the row")
		expect(peeked()).toContain("$48,000")
		await until(() => peekDialog()?.contains(document.activeElement) === true, "focus moves into Peek")
		// j works at once, with focus still on the sheet's close button where it lands on open
		await userEvent.keyboard("j")
		await until(() => peeked()?.includes("Harbor & Pine") === true, "j steps Peek to the next row")
		await userEvent.keyboard("{Escape}")
		await until(() => peeked() === undefined, "Escape closes Peek")
		const third = await cell(root, 3, 4)
		await until(() => document.activeElement === third, "focus is on the peeked row's ARR cell")
	})

	it("opens Peek from a row's hover button", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const button = await find<HTMLButtonElement>(mounted.root, 'button[aria-label="Peek at Harbor & Pine"]')
		button.click()
		await until(() => peeked()?.includes("Harbor & Pine") === true, "the button opens Peek")
		await userEvent.keyboard("{Escape}")
		await until(() => peeked() === undefined, "Escape closes Peek")
		const title = await cell(mounted.root, 3, 2)
		await until(() => document.activeElement === title, "focus is on the row's title")
	})
})
