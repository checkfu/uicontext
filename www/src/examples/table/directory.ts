import type { Html } from "effect/ui/html"
import { DataTable } from "../../../../src/DataTable.ts"

interface Account {
	readonly id: string
	readonly name: string
	readonly plan: string
	readonly seats: number
	readonly value: string
}

const accounts: ReadonlyArray<Account> = [
	{ id: "harbor", name: "Harbor Street Dental", plan: "Business", seats: 40, value: "$52,800" },
	{ id: "birch", name: "Birchwood Physio", plan: "Team", seats: 9, value: "$6,840" },
	{ id: "fern", name: "Fernwood Climbing", plan: "Team", seats: 15, value: "$14,400" },
]

export const Directory = <M>(h: Html.H<M>) =>
	DataTable(h, {
		label: "Accounts",
		density: "compact",
		hover: true,
		rows: accounts,
		rowKey: (a) => a.id,
		empty: "No accounts yet.",
		// on a phone the name and the value stay; plan and seats fold away
		columns: [
			{ key: "name", heading: "Name", rowHeader: true, cell: (a) => h.a.attrs({ href: `#${a.id}` }).children(a.name) },
			{ key: "plan", heading: "Plan", optional: true, cell: (a) => a.plan },
			{ key: "seats", heading: "Seats", numeric: true, optional: true, cell: (a) => String(a.seats) },
			{ key: "value", heading: "Lifetime value", numeric: true, cell: (a) => a.value },
		],
	})

export const example = { title: "Directory", description: "Tighter rows that light up under the pointer, with columns that fold away on a phone.", order: 2 }
