import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Badge } from "../../../../src/Badge.ts"
import { Table } from "../../../../src/Table.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 40rem)" },
})

const invoices = [
	{ id: "INV-2041", customer: "Harbor Supply Co.", status: "Paid", amount: 1840 },
	{ id: "INV-2042", customer: "Juniper Dental", status: "Due", amount: 620 },
	{ id: "INV-2043", customer: "Northpeak Outfitters", status: "Overdue", amount: 3275.5 },
	{ id: "INV-2044", customer: "Lumen Schools", status: "Paid", amount: 990 },
]

const tones = { Paid: "success", Due: "info", Overdue: "danger" } as const
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })

export const InvoiceTable = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		Table(h, {
			caption: "Invoices this month",
			rows: invoices,
			rowKey: (invoice) => invoice.id,
			empty: "No invoices this month.",
			columns: [
				{ key: "id", heading: "Invoice", rowHeader: true, nowrap: true, cell: (invoice) => invoice.id },
				{ key: "customer", heading: "Customer", cell: (invoice) => invoice.customer },
				{ key: "status", heading: "Status", cell: (invoice) => Badge(h, { tone: tones[invoice.status as keyof typeof tones] }).children(invoice.status) },
				// numbers line up on the right, in tabular figures
				{ key: "amount", heading: "Amount", numeric: true, cell: (invoice) => money.format(invoice.amount) },
			],
		}),
	)

export const example = { title: "Invoices", uses: "badge" }
