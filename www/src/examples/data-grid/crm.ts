import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { View, viewOf } from "../../../../src/domain/Record.ts"
import { Item, type Property, Value } from "../../../../src/Property.ts"
import { DataGrid } from "../../../../src/DataGrid.ts"
import { sx } from "../../../../src/Sx.ts"
import { Toaster } from "../../../../src/Toast.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { only } from "../../../../src/Emit.ts"

// A CRM base of companies: money, percents, stars, links, files, a relation to contacts, a rollup
// over open deals and a formula. The pretend app refuses lowering ARR mid-contract, so the old value
// comes back and a toast says why.

const owners = [
	{ value: "maya", label: "Maya Chen", glyph: { _tag: "Person" as const, id: "maya", name: "Maya Chen", agent: false } },
	{ value: "omar", label: "Omar Haddad", glyph: { _tag: "Person" as const, id: "omar", name: "Omar Haddad", agent: false } },
	{ value: "lena", label: "Lena Fischer", glyph: { _tag: "Person" as const, id: "lena", name: "Lena Fischer", agent: false } },
]

const contacts = [
	{ value: "ct1", label: "Priya Raman" },
	{ value: "ct2", label: "Jonas Berg" },
	{ value: "ct3", label: "Sofia Alvarez" },
	{ value: "ct4", label: "Kenji Watanabe" },
	{ value: "ct5", label: "Amara Okafor" },
	{ value: "ct6", label: "Tom Hughes" },
]

export const companyFields: ReadonlyArray<Property> = [
	{
		key: "stage",
		label: "Stage",
		kind: "select",
		options: [
			{ value: "lead", label: "Lead", tone: "gray" },
			{ value: "trial", label: "Trial", tone: "blue" },
			{ value: "customer", label: "Customer", tone: "green" },
			{ value: "churned", label: "Churned", tone: "red" },
		],
	},
	{ key: "owner", label: "Owner", kind: "person", options: owners },
	{ key: "arr", label: "ARR", kind: "number", format: { style: "currency", currency: "USD", decimals: 0 } },
	{ key: "probability", label: "Win probability", kind: "number", format: { style: "percent", decimals: 0 } },
	{ key: "fit", label: "Fit", kind: "rating", max: 5 },
	{ key: "website", label: "Website", kind: "url" },
	{ key: "email", label: "Billing email", kind: "email" },
	{ key: "phone", label: "Phone", kind: "phone" },
	{ key: "files", label: "Contracts", kind: "attachment" },
	{ key: "contact", label: "Primary contact", kind: "relation", relation: { target: "Contacts", multiple: false }, options: contacts },
	{
		key: "deals",
		label: "Open deals",
		kind: "rollup",
		result: "number",
		format: { style: "integer" },
		rollup: { relation: "deals", field: "status", aggregate: "count" },
	},
	{
		key: "perSeat",
		label: "ARR per seat",
		kind: "formula",
		result: "number",
		format: { style: "currency", currency: "USD", decimals: 0 },
		formula: 'prop("ARR") / prop("Seats")',
	},
]

const company = (n: number, title: string, values: Item["values"], extra: Partial<Item> = {}): Item => ({
	id: `co-${n}`,
	title,
	values,
	...extra,
})

const companies: ReadonlyArray<Item> = [
	company(1, "Northwind Freight", { stage: "customer", owner: "maya", arr: 184000, probability: 1, fit: 5, website: "https://northwind.example", email: "ap@northwind.example", phone: "+1 415 555 0142", files: ["https://files.example/northwind-msa.pdf"], contact: ["ct1"], deals: 2, perSeat: 460 }),
	company(2, "Halcyon Health", { stage: "trial", owner: "omar", arr: 0, probability: 0.65, fit: 4, website: "https://halcyon.example", email: "billing@halcyon.example", phone: "+1 617 555 0199", files: [], contact: ["ct2"], deals: 1, perSeat: null }, {
		// one cell's own error: the formula can't divide by zero seats
		cells: { perSeat: { status: "error", note: "Seats is 0: can't divide by zero" } },
	}),
	company(3, "Bluebird Credit Union", { stage: "customer", owner: "lena", arr: 96000, probability: 1, fit: 4, website: "https://bluebird.example", email: "finance@bluebird.example", phone: "+1 312 555 0110", files: ["https://files.example/bluebird-order-form.pdf", "https://files.example/bluebird-dpa.pdf"], contact: ["ct3"], deals: 0, perSeat: 320 }),
	company(4, "Orchard Robotics", { stage: "lead", owner: "maya", arr: 0, probability: 0.2, fit: 3, website: "https://orchard.example", email: null, phone: null, files: [], contact: ["ct4"], deals: 1, perSeat: 0 }),
	company(5, "Lumen Schools", { stage: "trial", owner: "omar", arr: 42000, probability: 0.45, fit: 3, website: "https://lumen.example", email: "it@lumen.example", phone: "+44 20 7946 0321", files: [], contact: ["ct5"], deals: 3, perSeat: 140 }),
	company(6, "Kestrel Logistics", { stage: "churned", owner: "lena", arr: 0, probability: 0, fit: 2, website: "https://kestrel.example", email: "ops@kestrel.example", phone: "+1 206 555 0187", files: ["https://files.example/kestrel-msa.pdf"], contact: ["ct6"], deals: 0, perSeat: 0 }),
]

const styles = stylex.create({
	frame: { blockSize: 360, inlineSize: "100%" },
	hint: { margin: 0, marginBlockStart: space.md, color: color.muted, fontSize: font.sm },
})

const Message = UiSchema.TaggedEnum({
	RequestedEditCompany: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedCompanyView: { view: View },
})

export const CompanyGrid = Html.component({
	name: "CompanyGrid",
	model: Schema.Struct({ records: Schema.Array(Item), outcomes: Schema.Array(Outcome), view: View }),
	message: Message,
}).make({
	init: () => ({ records: companies, outcomes: [], view: viewOf({ widths: { website: 180 } }, "table") }),
	update: {
		RequestedEditCompany: ($, { request, item, key, value }) => {
			const before = $.model.records.find((r) => r.id === item)?.values.arr
			// the app's rule: ARR can't go down mid-contract. The grid puts the old value back and toasts.
			if (key === "arr" && typeof value === "number" && typeof before === "number" && value < before) {
				return $.evolve({
					outcomes: (o) => [...o.slice(-10), { _tag: "Refused", request, reason: "ARR can't go down mid-contract. Change it at renewal." }],
				})
			}
			return $.evolve({
				records: (records) =>
					records.map((r) =>
						r.id !== item ? r : key === "title" ? { ...r, title: String(value) } : { ...r, values: { ...r.values, [key]: value } },
					),
				outcomes: (o) => [...o.slice(-10), { _tag: "Accepted", request }],
			})
		},
		RequestedCompanyView: ($, { view }) => $.evolve({ view }),
	},
	view: (h, { records, outcomes, view }) =>
		Toaster(h, {
			children: [
				h.div.attrs(sx(styles.frame)).children(
					DataGrid(h, {
						props: {
							label: "Companies",
							records,
							fields: companyFields,
							view,
							title: { label: "Company", editable: true, width: 220 },
							resizable: true,
							create: "Add a company",
							outcomes,
							locale: "en-US",
						},
						onEmit: only({
							RequestedEdit: (edit) => Message.RequestedEditCompany(edit),
							RequestedView: ({ view }) => Message.RequestedCompanyView({ view }),
						}),
					}),
				),
				h.p.attrs(sx(styles.hint)).children("Try lowering Northwind Freight's ARR: the app refuses, the old value comes back and a toast says why."),
			],
		}),
})

export const example = { title: "A CRM base", description: "Companies with typed columns: links, currency, ratings and people.", order: 4, stage: "fill" }
