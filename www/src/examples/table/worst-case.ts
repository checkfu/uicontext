import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Badge } from "../../../../src/Badge.ts"
import { Table } from "../../../../src/Table.ts"
import { sx } from "../../../../src/Sx.ts"
import { christopher, germanLabel, longEmail, xiuying } from "../_shared/worst-data.ts"

const styles = stylex.create({ frame: { inlineSize: "min(100%, 40rem)" } })

// the hard rows first, then enough plain ones to make 10,000, so the table scrolls in its own box and draws only what's in view
const hard = [
	{ customer: `${christopher.name}, Northwind Industries Holdings (Registered No. 0918273645)`, contact: longEmail, status: "Overdue", amount: 9_999_999_999.99 },
	{ customer: germanLabel, contact: null, status: "Paid", amount: 0 },
	{ customer: "شركة الخليج للتوريدات", contact: "info@example.com", status: "Due", amount: 620 },
	{ customer: `${xiuying.name} 🍵`, contact: "wang@example.com", status: "Paid", amount: -1284 },
	{ customer: "J", contact: null, status: "Due", amount: 0.01 },
] as const

const invoices = Array.from({ length: 10_000 }, (_, i) => {
	const row = i < hard.length ? hard[i]! : { customer: `Acme account ${i + 1}`, contact: `billing+${i + 1}@example.com`, status: (["Paid", "Due", "Overdue"] as const)[i % 3]!, amount: 100 + ((i * 7919) % 5000) }
	return { id: `INV-${String(i + 1).padStart(6, "0")}`, ...row }
})

const tones = { Paid: "success", Due: "info", Overdue: "danger" } as const
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })

export const TableWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		Table(h, {
			caption: "Invoices this year, every account, including the ones moved to collections",
			rows: invoices,
			rowKey: (invoice) => invoice.id,
			empty: "No invoices this year.",
			density: "compact",
			hover: true,
			columns: [
				{ key: "id", heading: "Invoice", rowHeader: true, nowrap: true, cell: (invoice) => invoice.id },
				{ key: "customer", heading: "Customer", cell: (invoice) => h.bdi.children(invoice.customer) },
				{ key: "contact", heading: "Billing contact", optional: true, cell: (invoice) => invoice.contact ?? "—" },
				{ key: "status", heading: "Status", cell: (invoice) => Badge(h, { tone: tones[invoice.status] }).children(invoice.status) },
				{ key: "amount", heading: "Amount", numeric: true, cell: (invoice) => money.format(invoice.amount) },
			],
		}),
	)

export const example = { title: "Worst case", uses: "badge" }
