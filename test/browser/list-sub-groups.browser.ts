import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import type { Item, Property } from "../../src/domain/Record.ts"
import { RecordList } from "../../src/RecordList.ts"
import { find, mount, until } from "./harness.ts"

// A RecordList grouped by one field and sub-grouped by another nests a header per sub-group inside each
// group; a sub-group folds on its own, and its + starts a record with both values.

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "done", label: "Done" }] },
	{ key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High" }, { value: "low", label: "Low" }] },
]
const records: ReadonlyArray<Item> = [
	{ id: "a", title: "Alpha", values: { status: "todo", priority: "high" } },
	{ id: "b", title: "Bravo", values: { status: "todo", priority: "low" } },
	{ id: "c", title: "Charlie", values: { status: "done", priority: "high" } },
]

const HostMessage = UiSchema.TaggedEnum({ RequestedCreateIssue: { request: Schema.String } })

// writes the last create request where the test can read it
const Host = Html.component({
	name: "SubGroupHost",
	props: Schema.Struct({}),
	model: Schema.Struct({ created: Schema.String }),
	message: HostMessage,
}).make({
	init: () => ({ created: "" }),
	update: { RequestedCreateIssue: ($, { request }) => $.evolve({ created: request }) },
	view: (h, model) => h.div.attrs({ style: "height:100%;display:flex;flex-direction:column" }).children(
		h.output.attrs({ "data-created": model.created }),
		RecordList(h, {
			props: { label: "Issues", records, fields, create: "New issue", view: { groupBy: "status", subGroupBy: "priority" } },
			onEmit: {
				RequestedNewChoice: () => undefined, RequestedMore: () => undefined,
				RequestedCreate: (e) => HostMessage.RequestedCreateIssue({ request: JSON.stringify(e) }),
				RequestedEdit: () => undefined, RequestedOpen: () => undefined, RequestedAction: () => undefined,
				RequestedReorder: () => undefined, RequestedView: () => undefined, Selected: () => undefined,
			},
		}),
	),
})

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

it("nests sub-groups inside groups, folds one alone, and creates into both", async () => {
	const mounted = mount(Host, {}, { width: 900 })
	dispose = mounted.dispose
	const grid = await find(mounted.root, '[role="treegrid"]')
	const headers = () => Array.from(grid.querySelectorAll<HTMLElement>('[role="row"][aria-expanded]')).map((r) => `${r.getAttribute("aria-level")}:${r.textContent?.replace(/[\d+▾]/gu, "").trim()}`)
	await until(() => headers().length === 5, "two groups and three sub-groups")
	expect(headers()).toEqual(["1:Todo", "2:High", "2:Low", "1:Done", "2:High"])
	const low = Array.from(grid.querySelectorAll<HTMLElement>('[role="row"][aria-level="2"]')).find((r) => r.textContent?.includes("Low"))!
	await userEvent.click(low.querySelector<HTMLElement>('[role="gridcell"]')!)
	await until(() => !(grid.textContent ?? "").includes("Bravo"), "the Low sub-group folds")
	expect(grid.textContent).toContain("Alpha")
	const add = Array.from(grid.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.getAttribute("aria-label") === "New issue in High")!
	add.click()
	const output = await find(mounted.root, "output")
	await until(() => (output.getAttribute("data-created") ?? "") !== "", "a create request")
	expect(JSON.parse(output.getAttribute("data-created")!)).toMatchObject({ group: "todo", values: { priority: "high" } })
})
