import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import type { Item, Property } from "../../src/domain/Record.ts"
import { Edit } from "../../src/domain/RecordQuery.ts"
import { RecordList } from "../../src/RecordList.ts"
import { find, mount, until } from "./harness.ts"

// A long list sorted by priority, driven by real keys: the selection bar offers each field a key
// changes, and a change that sorts the focused row far down keeps focus on it.

const fields: ReadonlyArray<Property> = [
	{ key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High" }, { value: "low", label: "Low" }] },
]
const records: ReadonlyArray<Item> = Array.from({ length: 40 }, (_, i) => ({ id: `r${i}`, title: `Row ${i}`, values: { priority: i < 20 ? "high" : "low" } }))

const HostMessage = UiSchema.TaggedEnum({ RequestedEdit: Edit.fields })

const Host = Html.component({
	name: "SelectionKeysHost",
	props: Schema.Struct({}),
	model: Schema.Struct({ asked: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ asked: [] }),
	update: { RequestedEdit: ($, { item, key, value }) => $.evolve({ asked: [...$.model.asked, `${item}.${key}=${String(value)}`] }) },
	view: (h, model) => h.div.attrs({ style: "height:100%;display:flex;flex-direction:column" }).children(
		h.output.attrs({ "data-asked": model.asked.join(";") }),
		RecordList(h, {
			props: { label: "Issues", records, fields, selectable: true, shortcuts: [{ key: "p", field: "priority" }], noun: { one: "issue", other: "issues" }, view: { sort: [{ key: "priority", direction: "asc" }] } },
			onEmit: {
				RequestedNewChoice: () => undefined, RequestedMore: () => undefined,
				RequestedEdit: (e) => HostMessage.RequestedEdit(e),
				RequestedCreate: () => undefined, RequestedOpen: () => undefined, RequestedAction: () => undefined,
				RequestedView: () => undefined, Selected: () => undefined, RequestedReorder: () => undefined,
			},
		}),
	),
})

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

const asked = (root: HTMLElement) => root.querySelector("output")!.getAttribute("data-asked") ?? ""
const focusedRow = () => document.activeElement?.closest("[role=row]")?.textContent ?? ""

it("changes the selection's field from the selection bar", async () => {
	const mounted = mount(Host, {}, { width: 900, height: 420 })
	dispose = mounted.dispose
	const root = mounted.root
	await until(() => root.querySelector("[role=gridcell][tabindex='0']") !== null, "the list draws")
	;(root.querySelector<HTMLElement>("[role=gridcell][tabindex='0']")!).focus()
	await userEvent.keyboard("xjx")
	await until(() => root.querySelector("[role=toolbar]") !== null, "the selection bar")
	// the calm bar keeps the fields in its one Actions menu, each with its key
	const actions = [...root.querySelector("[role=toolbar]")!.querySelectorAll("button")].find((b) => b.textContent === "Actions")!
	await userEvent.click(actions)
	const priority = await find(document, "[data-menu-item='selection-bar:field:priority']")
	expect(priority.textContent).toContain("Priority")
	await userEvent.click(priority)
	await until(() => (document.activeElement as HTMLInputElement | null)?.placeholder === "Priority for 2 issues…", "the picker names the selection")
	await userEvent.keyboard("Low{Enter}")
	await until(() => asked(root) === "r0.priority=low;r1.priority=low", "both rows change")
})

it("keeps focus on a row a change sorts out of view", async () => {
	const mounted = mount(Host, {}, { width: 900, height: 420 })
	dispose = mounted.dispose
	const root = mounted.root
	await until(() => root.querySelector("[role=gridcell][tabindex='0']") !== null, "the list draws")
	;(root.querySelector<HTMLElement>("[role=gridcell][tabindex='0']")!).focus()
	await userEvent.keyboard("p")
	await userEvent.keyboard("Low{Enter}")
	await until(() => asked(root) === "r0.priority=low", "the change is asked for")
	await until(() => focusedRow().includes("Row 0"), "focus stays on Row 0, now near the end")
	await userEvent.keyboard("j")
	await until(() => focusedRow() !== "" && !focusedRow().includes("Row 0"), "j moves on from there")
})
