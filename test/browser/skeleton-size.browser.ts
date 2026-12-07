import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { expect, it } from "vitest"
import { DataGrid } from "../../src/DataGrid.ts"
import type { Item, Property } from "../../src/domain/Record.ts"
import { RecordList } from "../../src/RecordList.ts"
import { find, mount } from "./harness.ts"

// A loading list or grid holds the size of the rows it's waiting for, so they arrive without
// pushing what's below: each placeholder row is as tall as a loaded one.

const fields: ReadonlyArray<Property> = [{ key: "stage", label: "Stage", kind: "text" }]
const records: ReadonlyArray<Item> = ["Export drops the last row", "Sign-in link expires early", "Badges lack contrast", "Search ignores accents", "Draft release notes", "Bulk move issues"]
	.map((title, i) => ({ id: `i${i + 1}`, title, values: { stage: i % 2 === 0 ? "Draft" : "Review" } }))
const ignore = () => undefined
const events = { RequestedEdit: ignore, RequestedOpen: ignore, RequestedAction: ignore, RequestedCreate: ignore, RequestedView: ignore, RequestedReorder: ignore, Selected: ignore }

const Host = Html.component({
	name: "SkeletonSizeHost",
	props: Schema.Struct({ piece: Schema.Literals(["grid", "list"]), loading: Schema.Boolean }),
	model: Schema.Struct({}),
}).make({
	init: () => ({}),
	view: (h) => {
		const props = { label: "Issues", records, fields, loading: h.props.loading }
		return h.div.children(h.props.piece === "grid" ? DataGrid(h, { props, onEmit: events }) : RecordList(h, { props, onEmit: events }))
	},
})


/** The height of each row the piece draws: the table's body rows, or the list's direct rows. */
const rowHeights = async (piece: "grid" | "list", loading: boolean) => {
	const mounted = mount(Host, { piece, loading }, { width: 800, height: 600 })
	const rows = piece === "grid"
		? (await find(mounted.root, "tbody tr"), [...mounted.root.querySelectorAll("tbody tr")])
		: loading
			? (await find(mounted.root, "[aria-busy=true] > div"), [...mounted.root.querySelectorAll("[aria-busy=true] > div")])
			: (await find(mounted.root, "[role=row]"), [...mounted.root.querySelectorAll("[role=row]")])
	const heights = rows.map((row) => {
		const { height } = row.getBoundingClientRect()
		const style = getComputedStyle(row)
		// a placeholder's margins are part of the row it stands for
		return Math.round(height + Number.parseFloat(style.marginTop) + Number.parseFloat(style.marginBottom))
	})
	await mounted.dispose()
	return heights
}

it.each(["grid", "list"] as const)("a loading %s's rows are as tall as its loaded rows", async (piece) => {
	const loaded = await rowHeights(piece, false)
	const loading = await rowHeights(piece, true)
	expect(loading.length).toBeGreaterThan(0)
	expect(new Set(loading)).toEqual(new Set([loaded[0]]))
})
