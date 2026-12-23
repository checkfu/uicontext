import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { DataGrid } from "../../src/DataGrid.ts"
import type { Item, Property } from "../../src/domain/Record.ts"
import { only } from "../../src/Emit.ts"
import { RecordList } from "../../src/RecordList.ts"
import { find, frames, mount, until } from "./harness.ts"

// A table or a list scrolled down and then sorted another way shows the new order from its first row, not
// wherever the row that was at the top of the view went.

let dispose = async () => {}
afterEach(() => dispose())

const fields: ReadonlyArray<Property> = [{ key: "size", label: "Size", kind: "number" }]
const records: ReadonlyArray<Item> = Array.from({ length: 400 }, (_, i) => ({ id: `r${i}`, title: `Row ${i}`, values: { size: i } }))

const rows = (direction: "asc" | "desc") => ({ label: "Rows", records, fields, view: { sort: [{ key: "size", direction }] } })

const Sorted = UiSchema.TaggedEnum({ ClickedFlip: {} })
const Host = Html.component({ name: "SortedHost", props: Schema.Struct({ list: Schema.Boolean }), model: Schema.Struct({ direction: Schema.Literals(["asc", "desc"]) }), message: Sorted }).make({
	init: () => ({ direction: "asc" as const }),
	update: { ClickedFlip: ($) => $.evolve({ direction: "desc" }) },
	view: (h, model) =>
		h.div.attrs({ style: "height:100%;display:flex;flex-direction:column" }).children(
			h.button.id("flip").on("click", Sorted.ClickedFlip()).children("Flip"),
			h.props.list ? RecordList(h, { props: rows(model.direction), onEmit: only({}) }) : DataGrid(h, { props: rows(model.direction), onEmit: only({}) }),
		),
})

it.each([["DataGrid", false], ["RecordList", true]])("%s starts at the first row of the new order", async (_, list) => {
	const mounted = mount(Host, { list }, { width: 700, height: 400 })
	dispose = mounted.dispose
	const row = (n: number) => [...mounted.root.querySelectorAll("[role=row],tr")].find((el) => new RegExp(`Row ${n}(?!\\d)`, "u").test(el.textContent ?? ""))
	await until(() => row(0) !== undefined, "the rows")
	const scroller = [...mounted.root.querySelectorAll<HTMLElement>("*")].find((el) => el.scrollHeight > el.clientHeight + 1000)!
	scroller.scrollTop = 3000
	await until(() => row(0) === undefined, "rows further down")
	;(await find<HTMLElement>(mounted.root, "#flip")).click()
	await frames(8)
	expect({ top: scroller.scrollTop, first: row(399) !== undefined }).toEqual({ top: 0, first: true })
	// asked once: scrolling on from there isn't pulled back
	scroller.scrollTop = 1500
	await frames(8)
	expect(scroller.scrollTop).toBe(1500)
})
