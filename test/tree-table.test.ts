import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { descendantsOf, rollUp, TreeTable, type TreeTableRow, treeTableKey, visibleEntries } from "../src/TreeTable.ts"
import { ssr, textOf } from "./kit-harness.ts"

const rows: ReadonlyArray<TreeTableRow> = [
	{ id: "a", parent: null, cells: { name: "Assets" } },
	{ id: "a/cash", parent: "a", cells: { name: "Cash", balance: 40 } },
	{ id: "a/bank", parent: "a", cells: { name: "Bank", balance: 60 } },
	{ id: "l", parent: null, cells: { name: "Liabilities" }, hasChildren: true },
	{ id: "e", parent: null, cells: { name: "Equity", balance: 5 } },
]
const columns = [{ key: "name", label: "Account" }, { key: "balance", label: "Balance", format: "currency" as const }]

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

describe("tree table", () => {
	it("lists the open rows in order, with levels and loading", () => {
		const shown = visibleEntries(rows, ["a", "l"])
		expect(shown.map((e) => `${e.row.id}:${e.level}:${e.open}`)).toEqual(["a:1:true", "a/cash:2:null", "a/bank:2:null", "l:1:true", "e:1:null"])
		expect(shown.find((e) => e.row.id === "l")?.loading).toBe(true)
		expect(visibleEntries(rows, []).map((e) => e.row.id)).toEqual(["a", "l", "e"])
		expect(descendantsOf(rows, "a")).toEqual(["a/cash", "a/bank"])
	})

	it("adds up children into their parent", () => {
		const summed = rollUp(rows, ["balance"])
		expect(summed.find((r) => r.id === "a")?.cells["balance"]).toBe(100)
		expect(summed.find((r) => r.id === "e")?.cells["balance"]).toBe(5)
	})

	it("moves as a tree grid", () => {
		const shown = visibleEntries(rows, ["a"])
		const key = (id: string, column: number, k: string, mod = false) => treeTableKey(shown, ["a"], { id, column }, k, { columns: 2, first: "name", mod })
		expect(key("a", -1, "ArrowDown").focus).toEqual({ id: "a/cash", column: -1 })
		expect(key("a", -1, "ArrowRight").focus).toEqual({ id: "a", column: 0 })
		expect(key("a", 0, "ArrowRight").focus).toEqual({ id: "a", column: 1 })
		expect(key("a", 0, "ArrowLeft").focus).toEqual({ id: "a", column: -1 })
		expect(key("a", -1, "ArrowLeft").expanded).toEqual([])
		expect(key("a/bank", -1, "ArrowLeft").focus).toEqual({ id: "a", column: -1 })
		expect(key("l", -1, "ArrowRight").expanded).toEqual(["a", "l"])
		expect(key("a", -1, "End").focus).toEqual({ id: "e", column: -1 })
		expect(key("a", 1, "Home").focus).toEqual({ id: "a", column: 0 })
		expect(key("e", 1, "Home", true).focus).toEqual({ id: "a", column: 1 })
		expect(key("a/cash", -1, "Enter").open).toBe(true)
		expect(key("a", -1, "Enter").expanded).toEqual([])
		expect(key("a", -1, "*").expanded).toEqual(["a", "l"])
		expect(key("a", -1, "b").focus).toEqual({ id: "a/bank", column: -1 })
	})

	it("renders a treegrid with levels, sums in the reader's money, and a loading row", async () => {
		const html = await ssr(page((h) => TreeTable(h, { props: { label: "Accounts", columns, rows, expanded: ["a", "l"], selected: ["a/cash"], locale: "en-US" } })), {})
		expect(html).toContain('role="treegrid"')
		expect(html).toContain('aria-level="2"')
		expect(html).toContain('aria-expanded="true"')
		expect(html).toContain('aria-selected="true"')
		expect(textOf(html)).toContain("$40")
		expect(textOf(html)).toContain("Loading…")
	})

	it("ticks with checkboxes that say mixed, and says when it's empty", async () => {
		const html = await ssr(page((h) => TreeTable(h, { props: { label: "Accounts", columns, rows, expanded: ["a"], selected: ["a/cash"], selection: "multiple" } })), {})
		expect(html).toContain('aria-multiselectable="true"')
		expect(html).toContain('aria-checked="mixed"')
		expect(html).toContain('aria-label="Select Cash"')
		expect(textOf(await ssr(page((h) => TreeTable(h, { props: { label: "Accounts", columns, rows: [], expanded: [] } })), {}))).toContain("Nothing here yet.")
	})
})
