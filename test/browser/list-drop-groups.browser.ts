import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { commands } from "vitest/browser"
import type { Item, Property } from "../../src/domain/Record.ts"
import { Edit } from "../../src/domain/RecordQuery.ts"
import { RecordList } from "../../src/RecordList.ts"
import { find, mount, until } from "./harness.ts"

// A reorderable list grouped by status and sorted by priority: a row dragged by a real mouse into
// another group takes that group's status and its new neighbours' priority, and sits there at once.

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "done", label: "Done" }] },
	{ key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High" }, { value: "low", label: "Low" }] },
]
const records: ReadonlyArray<Item> = [
	{ id: "a", title: "Alpha", values: { status: "todo", priority: "high" } },
	{ id: "b", title: "Bravo", values: { status: "todo", priority: "low" } },
	{ id: "c", title: "Charlie", values: { status: "done", priority: "high" } },
	{ id: "d", title: "Delta", values: { status: "done", priority: "low" } },
]

const HostMessage = UiSchema.TaggedEnum({
	RequestedEdit: Edit.fields,
	RequestedReorder: { item: Schema.String, before: Schema.NullOr(Schema.String) },
})

// the host never answers, so the list shows the move from its own pending edits
const Host = Html.component({
	name: "DropGroupsHost",
	props: Schema.Struct({}),
	model: Schema.Struct({ asked: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ asked: [] }),
	update: {
		RequestedEdit: ($, { item, key, value }) => $.evolve({ asked: [...$.model.asked, `${item}.${key}=${String(value)}`] }),
		RequestedReorder: ($, { item, before }) => $.evolve({ asked: [...$.model.asked, `${item} before ${before}`] }),
	},
	view: (h, model) => h.div.attrs({ style: "height:100%;display:flex;flex-direction:column" }).children(
		h.output.attrs({ "data-asked": model.asked.join(";") }),
		RecordList(h, {
			props: { label: "Issues", records, fields, reorderable: true, view: { groupBy: "status", sort: [{ key: "priority", direction: "asc" }] } },
			onEmit: {
				RequestedNewChoice: () => undefined, RequestedMore: () => undefined,
				RequestedEdit: (e) => HostMessage.RequestedEdit(e),
				RequestedReorder: (e) => HostMessage.RequestedReorder(e),
				RequestedCreate: () => undefined, RequestedOpen: () => undefined, RequestedAction: () => undefined,
				RequestedView: () => undefined, Selected: () => undefined,
			},
		}),
	),
})

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

it("drops a row into another group with its status and its neighbours' priority", async () => {
	const mounted = mount(Host, {}, { width: 900 })
	dispose = mounted.dispose
	const grid = await find(mounted.root, '[role="treegrid"]')
	const order = () => Array.from(grid.querySelectorAll<HTMLElement>("[data-drag-item]")).map((r) => r.getAttribute("data-drag-item"))
	await until(() => order().length === 6, "two groups of two")
	expect(order()).toEqual(["g:todo", "a", "b", "g:done", "c", "d"])
	const bravo = grid.querySelector<HTMLElement>('[data-drag-item="b"]')!
	const done = grid.querySelector<HTMLElement>('[data-drag-item="g:done"]')!
	// lifting Bravo pulls the Done header up into its place; Bravo's middle just under the header's
	// lands it first in Done, above Charlie
	const middle = (el: HTMLElement) => el.getBoundingClientRect().top + el.offsetHeight / 2
	const by = Math.round(middle(done) - bravo.offsetHeight / 2 - middle(bravo))
	await commands.dragBy('[data-drag-item="b"] [data-title-cell]', 0, by, 120)
	const asked = () => mounted.root.querySelector("output")!.getAttribute("data-asked") ?? ""
	await until(() => asked().includes("b before c"), "the reorder is asked for")
	expect(asked().split(";").sort()).toEqual(["b before c", "b.priority=high", "b.status=done"])
	await until(() => order().join() === "g:todo,a,g:done,b,c,d", "Bravo sits in Done before the app answers")
})
