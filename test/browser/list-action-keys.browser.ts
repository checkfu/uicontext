import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Item, type Property } from "../../src/domain/Record.ts"
import { RecordList } from "../../src/RecordList.ts"
import { find, mount, until } from "./harness.ts"

// K-LIST action keys: `e` runs the Done action on the focused row, or on the selection that holds it,
// and once the row leaves the list, focus stays in the same column of the row that takes its place,
// so Enter still opens rather than editing the first chip.

const fields: ReadonlyArray<Property> = [
	{ key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High" }, { value: "low", label: "Low" }] },
]
const records: ReadonlyArray<Item> = ["Export drops the last row", "Sign-in link expires early", "Badges lack contrast", "Search ignores accents"]
	.map((title, i) => ({ id: `i${i + 1}`, title, values: { priority: i % 2 === 0 ? "high" : "low" } }))

const Message = UiSchema.TaggedEnum({ Done: { items: Schema.Array(Schema.String) }, Opened: { item: Schema.String } })

const Host = Html.component({
	name: "ListActionKeysHost",
	model: Schema.Struct({ records: Schema.Array(Item), opened: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ records, opened: null }),
	update: {
		Done: ($, { items }) => $.evolve({ records: (all) => all.filter((r) => !items.includes(r.id)) }),
		Opened: ($, { item }) => $.evolve({ opened: item }),
	},
	view: (h, model) => h.div.children(
		h.output.attrs({ "data-opened": model.opened ?? "" }),
		RecordList(h, {
			key: "list",
			props: { label: "Backlog", records: model.records, fields, columns: [{ key: "priority", at: "start", iconOnly: true }], actions: [{ id: "done", label: "Done", key: "e" }] },
			onEmit: {
				RequestedNewChoice: () => undefined, RequestedMore: () => undefined,
				RequestedAction: ({ items }) => Message.Done({ items }),
				RequestedOpen: ({ item }) => Message.Opened({ item }),
				RequestedEdit: () => undefined, RequestedCreate: () => undefined, RequestedReorder: () => undefined, RequestedView: () => undefined, Selected: () => undefined,
			},
		}),
	),
})

let dispose = async () => {}
afterEach(() => dispose())

const titles = (root: HTMLElement) => [...root.querySelectorAll('[role="row"]')].map((r) => r.textContent ?? "")

it("runs an action by its key on the focused row and the selection, keeping focus on the title", async () => {
	const mounted = mount(Host, {}, { width: 700, height: 400 })
	dispose = mounted.dispose
	const root = mounted.root
	await until(() => titles(root).length === 4, "the rows render")
	;(await find<HTMLElement>(root, '[role="gridcell"][tabindex="0"]')).focus()
	await userEvent.keyboard("e")
	await until(() => !titles(root).some((t) => t.includes("Export drops")), "the focused row is done")
	// focus moved to the next row's title, not its priority chip
	await until(() => document.activeElement?.textContent?.includes("Sign-in link") === true && document.activeElement.getAttribute("aria-haspopup") === null, "focus stays on the title")
	await userEvent.keyboard("x")
	await userEvent.keyboard("j")
	await userEvent.keyboard("x")
	await userEvent.keyboard("e")
	await until(() => titles(root).length === 1, "both selected rows are done")
	await until(() => document.activeElement?.textContent?.includes("Search ignores") === true, "focus is on the last row")
	await userEvent.keyboard("{Enter}")
	await until(() => root.querySelector("[data-opened]")?.getAttribute("data-opened") === "i4", "Enter opens it")
	expect(titles(root)).toHaveLength(1)
})
