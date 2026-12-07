import { Query } from "effect/ui"
import { Schema } from "effect"
import type { Actor } from "../../../domain/Actor.ts"
import { type FieldShortcut, Item, Property, type Value, View } from "../../../domain/Record.ts"
import { TITLE } from "../../../domain/RecordQuery.ts"

// The database's nouns: a base of tables, each with records, fields and saved views. This sample base
// is a small CRM: companies and the people at them, linked both ways. The rules below are the ones a
// backend enforces (relations kept in step on both sides, rollups and the formula recomputed, one
// refusal); the sample service runs them, and so should yours.

export const TableName = /* @__PURE__ */ Schema.Literals(["Companies", "Contacts"])
export type TableName = typeof TableName.Type

/** A table's URL segment and back. */
export const tableSlug = (table: TableName) => table.toLowerCase()
export const tableOf = (slug: string): TableName | undefined => TableName.literals.find((t) => tableSlug(t) === slug)

export const noun = { Companies: ["company", "companies"], Contacts: ["contact", "contacts"] } as const

/** The fields a list row shows after its title, in the browser and on a phone. */
export const listColumns = {
	Companies: [{ key: "stage" }, { key: "industry" }, { key: "health" }, { key: "owner", iconOnly: true }],
	Contacts: [{ key: "company" }, { key: "role" }, { key: "engagement" }, { key: "owner", iconOnly: true }],
} as const

/** A record with the records it links to in the other table, for its page. */
export const RecordDetail = /* @__PURE__ */ Schema.Struct({ record: Item, links: Schema.Array(Item) })
export type RecordDetail = typeof RecordDetail.Type

/** A saved view to store: a new one (id null) or a change to an existing one. */
export const ViewDraft = /* @__PURE__ */ Schema.Struct({ id: Schema.NullOr(Schema.String), label: Schema.String, view: View })
export type ViewDraft = typeof ViewDraft.Type

export { Property }

export class RecordNotFound extends Schema.TaggedError<RecordNotFound>()("RecordNotFound", { table: Schema.String, id: Schema.String }) {}

/** The backend refused a change: `reason` is the sentence to show. */
export class RecordRefused extends Schema.TaggedError<RecordRefused>()("RecordRefused", { reason: Schema.String }) {}

/** Every query of records carries this tag; a write to any record invalidates it (relations span tables). */
export const RecordsTag = Query.Tag("tables/records")
export const FieldsTag = Query.Tag("tables/fields")
export const ViewsTag = Query.Tag("tables/views")
export const AssistantTag = Query.Tag("tables/assistant")

export type Data = { readonly Companies: ReadonlyArray<Item>; readonly Contacts: ReadonlyArray<Item> }

export const linked = (value: Value | undefined): ReadonlyArray<string> =>
	Array.isArray(value) ? value : typeof value === "string" && value !== "" ? [value] : []

export const withValue = (record: Item, key: string, value: Value): Item =>
	key === TITLE ? { ...record, title: String(value ?? "") } : { ...record, values: { ...record.values, [key]: value } }

/** Each company's contacts, from each contact's company: the contact's side wins. */
export const linkCompanies = (data: Data): Data => ({
	...data,
	Companies: data.Companies.map((company) => {
		const now = data.Contacts.filter((p) => linked(p.values["company"]).includes(company.id)).map((p) => p.id)
		const kept = linked(company.values["contacts"]).filter((id) => now.includes(id))
		return withValue(company, "contacts", [...kept, ...now.filter((id) => !kept.includes(id))])
	}),
})

/** The rollups and the formula, recomputed from the values they read. */
export const compute = (data: Data): Data => ({
	Companies: data.Companies.map((company) => {
		const { arr, headcount } = company.values
		const { perSeat: _cell, ...cells } = company.cells ?? {}
		const zero = headcount === 0
		return {
			...company,
			values: {
				...company.values,
				people: linked(company.values["contacts"]).length,
				perSeat: zero || typeof arr !== "number" || typeof headcount !== "number" ? null : Math.round(arr / headcount),
			},
			cells: zero ? { ...cells, perSeat: { status: "error" as const, note: "Employees is 0, so ARR per seat divides by zero" } } : cells,
		}
	}),
	Contacts: data.Contacts.map((contact) => {
		const arrs = data.Companies.filter((c) => linked(contact.values["company"]).includes(c.id))
			.flatMap((c) => (typeof c.values["arr"] === "number" ? [c.values["arr"]] : []))
		return withValue(contact, "companyArr", arrs.length === 0 ? null : Math.max(...arrs))
	}),
})

export const applyEdit = (data: Data, table: TableName, item: string, key: string, value: Value): Data => {
	let next: Data = { ...data, [table]: data[table].map((r) => (r.id === item ? withValue(r, key, value) : r)) }
	if (table === "Companies" && key === "contacts") {
		const chosen = linked(value)
		next = { ...next, Contacts: next.Contacts.map((p) =>
			chosen.includes(p.id) ? withValue(p, "company", [item]) : linked(p.values["company"]).includes(item) ? withValue(p, "company", []) : p) }
	}
	if ((table === "Companies" && key === "contacts") || (table === "Contacts" && key === "company")) next = linkCompanies(next)
	return compute(next)
}

/** Why the base won't take this edit, or null when it will. */
export const refusal = (data: Data, table: TableName, item: string, key: string, value: Value): string | null => {
	const record = data[table].find((r) => r.id === item)
	if (table === "Companies" && key === "stage" && value === "won" && record !== undefined && linked(record.values["contracts"]).length === 0) {
		return `Attach a signed contract to ${record.title} before moving it to Won.`
	}
	return null
}

/** Fields with each relation's choices read from the records it links to, so new titles show up. */
export const fieldsWithLinks = (fields: ReadonlyArray<Property>, data: Data): ReadonlyArray<Property> =>
	fields.map((field) => {
		const target = field.relation?.target
		return field.kind === "relation" && (target === "Companies" || target === "Contacts")
			? { ...field, options: data[target].map((r) => ({ value: r.id, label: r.title })) }
			: field
	})

export const removeRecords = (data: Data, table: TableName, ids: ReadonlyArray<string>): Data => {
	const other = table === "Companies" ? "Contacts" : "Companies"
	const key = table === "Companies" ? "company" : "contacts"
	return compute({
		...data,
		[table]: data[table].filter((r) => !ids.includes(r.id)),
		[other]: data[other].map((r) => withValue(r, key, linked(r.values[key]).filter((id) => !ids.includes(id)))),
	} as Data)
}

/** A form's raw answer as a field value. */
export const asValue = (value: unknown): Value =>
	value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? value
		: Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : null

/** The records `record` links to in the other table. */
export const linksOf = (data: Data, table: TableName, record: Item): ReadonlyArray<Item> => {
	const other = table === "Companies" ? data.Contacts : data.Companies
	const ids = linked(record.values[table === "Companies" ? "contacts" : "company"])
	return other.filter((r) => ids.includes(r.id))
}

/** Single keys that change a field on the focused or selected records. */
export const shortcuts: Readonly<Record<TableName, ReadonlyArray<FieldShortcut>>> = {
	Companies: [{ key: "s", field: "stage" }, { key: "o", field: "owner" }, { key: "h", field: "health" }],
	Contacts: [{ key: "o", field: "owner" }, { key: "e", field: "engagement" }],
}

/** The base's assistant, and the person using the app. With sign-in, `crmMe` comes from the session. */
export const crmAssistant: Actor = { id: "relay", name: "Relay", kind: "agent" }
export const crmMe: Actor = { id: "iris", name: "Iris Chen", kind: "person" }
