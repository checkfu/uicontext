import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Outcome } from "../../src/domain/Outcome.ts"
import { Item, type Property, Value } from "../../src/domain/Record.ts"
import { RecordList } from "../../src/RecordList.ts"
import { Toaster } from "../../src/Toast.ts"
import { find, mount, spokenName, until } from "./harness.ts"

// K-LIST triage in a real browser: j and k move, x selects, s opens the Status picker for the
// selection, a pick asks once per row, and a refused row's old value comes back with a toast. Space
// peeks, and Escape gives focus back to the row it peeked at.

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
	{ key: "estimate", label: "Estimate", kind: "number" },
]

const records: ReadonlyArray<Item> = [
	{ id: "i1", prefix: "ENG-1", title: "Export drops the last row", values: { status: "todo", estimate: 3 } },
	{ id: "i2", prefix: "ENG-2", title: "Sign-in link expires early", values: { status: "todo", estimate: null } },
	{ id: "i3", prefix: "ENG-3", title: "Badges lack contrast", values: { status: "doing", estimate: 1 } },
]

const Message = UiSchema.TaggedEnum({
	RequestedEditBacklog: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
})

// answers at once: Done needs an estimate
const Host = Html.component({
	name: "ListTriageHost",
	model: Schema.Struct({ records: Schema.Array(Item), outcomes: Schema.Array(Outcome), asked: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ records, outcomes: [], asked: 0 }),
	update: {
		RequestedEditBacklog: ($, { request, item, key, value }) => {
			const row = $.model.records.find((r) => r.id === item)
			const refused = key === "status" && value === "done" && (row?.values.estimate ?? null) === null
			return refused
				? $.evolve({
						asked: (n) => n + 1,
						outcomes: (o) => [...o, { _tag: "Refused" as const, request, reason: "Done needs an estimate first." }],
					})
				: $.evolve({
						asked: (n) => n + 1,
						records: (all) => all.map((r) => (r.id === item ? { ...r, values: { ...r.values, [key]: value } } : r)),
						outcomes: (o) => [...o, { _tag: "Accepted" as const, request }],
					})
		},
	},
	view: (h, model) =>
		h.div.children(
			h.output.attrs({ id: "asked" }).children(String(model.asked)),
			Toaster(h, {
				children: [
					h.div.attrs({ style: "height: 400px; display: flex; flex-direction: column" }).children(
						RecordList(h, {
							props: {
								label: "Backlog",
								// the side sheet: these steps check it takes focus and gives it back
								peek: "sheet",
								peekButton: true,
								records: model.records,
								fields,
								shortcuts: [{ key: "s", field: "status" }],
								outcomes: model.outcomes,
							},
							onEmit: {
								RequestedNewChoice: () => undefined, RequestedMore: () => undefined,
								RequestedEdit: (e) => Message.RequestedEditBacklog(e),
								RequestedOpen: () => undefined,
								RequestedAction: () => undefined,
								RequestedReorder: () => undefined,
								RequestedCreate: () => undefined,
								RequestedView: () => undefined,
								Selected: () => undefined,
							},
						}),
					),
				],
			}),
		),
})

const titleCell = (grid: HTMLElement, prefix: string) =>
	Array.from(grid.querySelectorAll<HTMLElement>('[role="row"] [role="gridcell"]')).find(
		(cell) => cell.getAttribute("aria-label") === null && cell.textContent?.includes(prefix) === true,
	)
const statusOf = (grid: HTMLElement, prefix: string) =>
	Array.from(titleCell(grid, prefix)?.closest('[role="row"]')?.querySelectorAll('[role="gridcell"]') ?? [], spokenName).find((name) => name.startsWith("Status:"))

it("triages from the keyboard: j, x, s and a pick apply to both selected rows, and a refused one rolls back", async () => {
	const { root, dispose } = mount(Host, {})
	try {
		const grid = await find(root, '[role="treegrid"]')
		const first = titleCell(grid, "ENG-1")!
		first.focus()
		await until(() => document.activeElement === first, "the first row's title holds focus")
		await userEvent.keyboard("x")
		await userEvent.keyboard("j")
		await expect.poll(() => document.activeElement).toBe(titleCell(grid, "ENG-2"))
		await userEvent.keyboard("x")
		await expect.poll(() => grid.querySelectorAll('[role="row"][aria-selected="true"]').length).toBe(2)
		await userEvent.keyboard("k")
		await expect.poll(() => document.activeElement).toBe(first)

		await userEvent.keyboard("s")
		const input = await find<HTMLInputElement>(document, 'input[placeholder="Status for 2 records…"]')
		await expect.poll(() => document.activeElement).toBe(input)
		const done = await until(
			() =>
				Array.from(document.querySelectorAll<HTMLElement>('[role^="menuitem"]')).some((el) =>
					el.textContent?.includes("Done"),
				),
			"the picker lists Done",
		).then(() =>
			Array.from(document.querySelectorAll<HTMLElement>('[role^="menuitem"]')).find((el) =>
				el.textContent?.includes("Done"),
			)!,
		)
		done.click()

		// one request per selected row; ENG-1 is done, ENG-2 (no estimate) is refused and back to Todo
		await expect.poll(() => root.querySelector("#asked")?.textContent).toBe("2")
		await expect.poll(() => statusOf(grid, "ENG-1")).toBe("Status: Done")
		await expect.poll(() => statusOf(grid, "ENG-2")).toBe("Status: Todo")
		await expect.poll(() => root.textContent).toContain("Couldn't change Status")
		expect(root.textContent).toContain("ENG-2 Sign-in link expires early: Done needs an estimate first.")
		// the picker closed and focus went back to the row
		await expect.poll(() => document.activeElement).toBe(titleCell(grid, "ENG-1"))
	} finally {
		await dispose()
	}
})

it("peeks with Space, steps with j, and Escape gives focus back to the row", async () => {
	const { root, dispose } = mount(Host, {})
	try {
		const grid = await find(root, '[role="treegrid"]')
		const first = titleCell(grid, "ENG-1")!
		first.focus()
		await until(() => document.activeElement === first, "the first row's title holds focus")
		await userEvent.keyboard(" ")
		const dialog = await find(document, '[role="dialog"][aria-labelledby]')
		await expect.poll(() => dialog.textContent).toContain("Export drops the last row")
		await expect.poll(() => dialog.contains(document.activeElement)).toBe(true)
		await userEvent.keyboard("j")
		await expect.poll(() => document.querySelector('[role="dialog"][aria-labelledby]')?.textContent).toContain("Sign-in link expires early")
		await userEvent.keyboard("{Escape}")
		await expect.poll(() => document.querySelector('[role="dialog"][aria-labelledby]')).toBeNull()
		await expect.poll(() => document.activeElement).toBe(titleCell(grid, "ENG-2"))
	} finally {
		await dispose()
	}
})

it("peeks from a row's hover action, and closing gives focus back to that row", async () => {
	const { root, dispose } = mount(Host, {})
	try {
		const grid = await find(root, '[role="treegrid"]')
		const button = await find<HTMLButtonElement>(grid, '[aria-label="Peek at ENG-3 Badges lack contrast"]')
		button.click()
		const dialog = await find(document, '[role="dialog"][aria-labelledby]')
		await expect.poll(() => dialog.textContent).toContain("Badges lack contrast")
		await userEvent.keyboard("{Escape}")
		await expect.poll(() => document.querySelector('[role="dialog"][aria-labelledby]')).toBeNull()
		await expect.poll(() => document.activeElement).toBe(titleCell(grid, "ENG-3"))
	} finally {
		await dispose()
	}
})
