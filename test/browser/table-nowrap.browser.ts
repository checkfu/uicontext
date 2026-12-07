import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { Table } from "../../src/Table.ts"
import { find, mount } from "./harness.ts"

// On a phone, an id in a `nowrap` column stays on one line instead of breaking at its hyphen.

const rows = [{ id: "INV-1004", customer: "Northpeak Outfitters and Provisions", amount: "$3,275.50" }]

const Host = Html.component({ name: "Host", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		Table(h, {
			rows,
			rowKey: (row) => row.id,
			empty: "No invoices",
			columns: [
				{ key: "id", heading: "Invoice", rowHeader: true, nowrap: true, cell: (row) => row.id },
				{ key: "customer", heading: "Customer", cell: (row) => row.customer },
				{ key: "amount", heading: "Amount", numeric: true, cell: (row) => row.amount },
			],
		}),
})

let dispose = async () => {}
afterEach(() => dispose())

it("keeps a nowrap cell on one line in a narrow table", async () => {
	const mounted = mount(Host, {}, { width: 240 })
	dispose = mounted.dispose
	const id = await find<HTMLElement>(mounted.root, "th[scope='row']")
	const range = document.createRange()
	range.selectNodeContents(id)
	expect(range.getClientRects().length).toBe(1)
})
