import type { Html } from "effect/ui/html"
import { TreeTable, type TreeTableRow } from "../../../../src/TreeTable.ts"

const rows: ReadonlyArray<TreeTableRow> = [
	{ id: "assets", parent: null, cells: { name: "Assets", balance: 182_400 } },
	{ id: "cash", parent: "assets", cells: { name: "Cash", balance: 64_900 } },
	{ id: "receivable", parent: "assets", cells: { name: "Accounts receivable", balance: 117_500 } },
]

export const Accounts = <M>(h: Html.H<M>, expanded: ReadonlyArray<string>, selected: ReadonlyArray<string>, open: (expanded: ReadonlyArray<string>) => M, pick: (selected: ReadonlyArray<string>) => M, show: (id: string) => M) =>
	TreeTable(h, {
		props: {
			label: "Accounts",
			columns: [{ key: "name", label: "Account" }, { key: "balance", label: "Balance", format: "currency" }],
			rows,
			expanded,
			selected,
		},
		onEmit: {
			RequestedExpanded: ({ expanded }) => open(expanded),
			RequestedChange: ({ selected }) => pick(selected),
			RequestedOpen: ({ id }) => show(id),
		},
	})
