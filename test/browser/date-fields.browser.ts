import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Detail } from "../../src/Detail.ts"
import { Item, type Property, Value } from "../../src/domain/Record.ts"
import { RecordList } from "../../src/RecordList.ts"
import { find, mount, until } from "./harness.ts"

// A date field in a list's cell or a record's panel opens the kit's calendar beside it: a quick pick,
// a typed day or a click on the grid sets it, Clear empties it, and Escape puts focus back where it
// was.

const due: Property = { key: "due", label: "Due date", kind: "date", presets: [{ label: "Tomorrow", words: "tomorrow" }] }
const today = "2026-12-10"
const records: ReadonlyArray<Item> = [
	{ id: "a", title: "Ship the export fix", values: { due: "2026-12-14" } },
	{ id: "b", title: "Write the release note", values: { due: null } },
]

const Message = UiSchema.TaggedEnum({ Edited: { item: Schema.String, value: Value } })
const Model = Schema.Struct({ records: Schema.Array(Item) })
const edited = ($: { readonly model: typeof Model.Type }, item: string, value: Value) => ({
	records: $.model.records.map((r) => (r.id === item ? { ...r, values: { ...r.values, due: value } } : r)),
})

const ListHost = Html.component({ name: "DateCellHost", model: Model, message: Message }).make({
	init: () => ({ records }),
	update: { Edited: ($, { item, value }) => $.evolve(edited($, item, value)) },
	view: (h, model) =>
		RecordList(h, {
			key: "list",
			props: { label: "Plans", records: model.records, fields: [due], today, locale: "en-US" },
			onEmit: {
				RequestedEdit: ({ item, value }) => Message.Edited({ item, value }),
				RequestedNewChoice: () => undefined, RequestedMore: () => undefined, RequestedAction: () => undefined, RequestedOpen: () => undefined,
				RequestedCreate: () => undefined, RequestedReorder: () => undefined, RequestedView: () => undefined, Selected: () => undefined,
			},
		}),
})

const DetailHost = Html.component({ name: "DateFieldHost", model: Model, message: Message }).make({
	init: () => ({ records }),
	update: { Edited: ($, { item, value }) => $.evolve(edited($, item, value)) },
	view: (h, model) =>
		Detail(h, {
			props: { record: model.records[0]!, fields: [due], today, locale: "en-US" },
			onEmit: {
				RequestedEdit: ({ item, value }) => Message.Edited({ item, value }),
				RequestedNewChoice: () => undefined, RequestedOpen: () => undefined, RequestedAction: () => undefined,
			},
		}),
})

let dispose = async () => {}
afterEach(() => dispose())

const calendar = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="Due date"]:popover-open')
const cell = (root: HTMLElement, row: string) => root.querySelector<HTMLElement>(`[role="row"][data-key="r:${row}"] [role="gridcell"][aria-haspopup="dialog"]`)!

it("sets a list's date cell from a quick pick, then by typing, and clears it", async () => {
	const mounted = mount(ListHost, {}, { width: 900, height: 400 })
	dispose = mounted.dispose
	const root = mounted.root
	await until(() => root.textContent?.includes("Write the release note") === true, "the rows render")
	await userEvent.click(cell(root, "b"))
	await until(() => calendar() !== null, "the calendar opens beside the cell")
	await userEvent.click([...calendar()!.querySelectorAll("button")].find((b) => b.textContent === "Tomorrow")!)
	await until(() => calendar() === null, "a pick closes it")
	await until(() => cell(root, "b").textContent?.includes("Dec 11") === true, "the cell shows tomorrow")
	await until(() => document.activeElement === cell(root, "b"), "focus is back on the cell")
	// Enter opens it again; a typed day and Enter set it
	await userEvent.keyboard("{Enter}")
	await until(() => calendar() !== null, "Enter opens it")
	await userEvent.click(await find<HTMLInputElement>(calendar()!, 'input[type="text"]'))
	await userEvent.keyboard("Dec 24{Enter}")
	await until(() => cell(root, "b").textContent?.includes("Dec 24") === true, "the typed day is set")
	await userEvent.click(cell(root, "b"))
	await until(() => calendar() !== null, "it opens again")
	await userEvent.click([...calendar()!.querySelectorAll("button")].find((b) => b.textContent === "Clear")!)
	await until(() => cell(root, "b").textContent?.includes("Dec") === false, "Clear empties it")
})

it("picks a day on a record's date field, and Escape leaves it as it was", async () => {
	const mounted = mount(DetailHost, {}, { width: 900, height: 600 })
	dispose = mounted.dispose
	const root = mounted.root
	const field = () => root.querySelector<HTMLElement>('button[aria-haspopup="dialog"]')!
	await until(() => field() !== null && field().textContent?.includes("Dec 14") === true, "the field shows its day")
	await userEvent.click(field())
	await until(() => calendar() !== null, "the calendar opens")
	await userEvent.keyboard("{Escape}")
	await until(() => calendar() === null, "Escape closes it")
	await until(() => document.activeElement === field(), "focus is back on the field")
	expect(field().textContent).toContain("Dec 14")
	await userEvent.click(field())
	await until(() => calendar() !== null, "it opens again")
	await userEvent.click([...calendar()!.querySelectorAll<HTMLButtonElement>("td button")].find((b) => b.textContent === "18")!)
	await until(() => field().textContent?.includes("Dec 18") === true, "the picked day is set")
})
