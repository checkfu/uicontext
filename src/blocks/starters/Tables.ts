import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { Button } from "../../Button.ts"
import { Dialog, DialogFooter, DialogHeader } from "../../Dialog.ts"
import { FormField, Input, Select } from "../../FormControls.ts"
import { sx } from "../../Sx.ts"
import { Detail } from "../../kit/Detail.ts"
import { Edit, Item, Sort, TITLE } from "../../kit/Property.ts"
import { Table } from "../../kit/Table.ts"
import { StarterIcon, StarterLink, StarterShell, starter } from "./StarterShell.ts"
import { companiesSeed, companyColumns, companyFields, contactColumns, contactFields, contactsSeed } from "./Tables.data.ts"

const Dataset = Schema.Literals(["Contacts", "Companies"])
const View = Schema.Literals(["all", "active", "review"])
const Message = UiSchema.TaggedEnum({
	Switched: { dataset: Dataset }, Filtered: { view: View }, Searched: { query: Schema.String },
	Sorted: { sort: Schema.NullOr(Sort) }, Grouped: {}, Opened: { item: Schema.String }, Closed: {}, StartedCreate: {},
	Drafted: { title: Schema.String }, Created: {}, Edited: Edit.fields,
})
const views = { all: "All records", active: "Active", review: "Needs review" } as const

/** Two tables in one workspace. Replace the in-memory reads and writes with your own data service. */
export const Tables = Html.component({
	name: "TablesStarter",
	model: Schema.Struct({
		data: Schema.Struct({ Contacts: Schema.Array(Item), Companies: Schema.Array(Item) }),
		dataset: Dataset, view: View, query: Schema.String, sort: Schema.NullOr(Sort), grouped: Schema.Boolean,
		next: Schema.Number, opened: Schema.NullOr(Schema.String), creating: Schema.Boolean, draft: Schema.String,
	}),
	message: Message,
	restore: false,
}).make({
	init: () => ({ data: { Contacts: contactsSeed, Companies: companiesSeed }, dataset: "Contacts", view: "all", query: "",
		sort: null, grouped: false, next: 1, opened: null, creating: false, draft: "" }),
	update: {
		Switched: ($, { dataset }) => $.evolve({ dataset, view: "all", query: "", sort: null, opened: null, creating: false }),
		Filtered: ($, { view }) => $.evolve({ view }),
		Searched: ($, { query }) => $.evolve({ query }),
		Sorted: ($, { sort }) => $.evolve({ sort }),
		Grouped: ($) => $.evolve({ grouped: !$.model.grouped }),
		Opened: ($, { item }) => $.evolve({ opened: item }),
		Closed: ($) => $.evolve({ opened: null, creating: false }),
		StartedCreate: ($) => $.evolve({ creating: true, draft: "" }),
		Drafted: ($, { title }) => $.evolve({ draft: title }),
		Created: ($) => {
			const { dataset, draft, next } = $.model
			const title = draft.trim()
			if (!$.model.creating || title === "") return $.model
			return $.evolve({ data: (data) => ({ ...data, [dataset]: [{ id: `new-${next}`, title, values: { stage: "new" } }, ...data[dataset]] }),
				creating: false, next: next + 1, view: "all", query: "" })
		},
		Edited: ($, { item, key, value }) => {
			const { dataset } = $.model
			return $.evolve({ data: (data) => ({ ...data, [dataset]: data[dataset].map((record) => {
				if (record.id !== item) return record
				return key === TITLE ? { ...record, title: String(value ?? "") } : { ...record, values: { ...record.values, [key]: value } }
			}) }) })
		},
	},
	view: (h, { data, dataset, view, query, sort, grouped, opened, creating, draft }) => {
		const rows = data[dataset]
		const selected = rows.find(({ id }) => id === opened)
		const needle = query.trim().toLowerCase()
		const contacts = dataset === "Contacts"
		const properties = contacts ? contactFields : companyFields
		const columns = contacts ? contactColumns : companyColumns
		const items = rows.filter((row) => (view === "all" || row.values["stage"] === view) &&
			[row.title, row.values["company"], row.values["email"]].some((value) => typeof value === "string" && value.toLowerCase().includes(needle)))
		return StarterShell(h, {
			name: "Fieldnotes", breadcrumb: "Customer CRM", current: dataset, tone: "pine",
			nav: Dataset.literals.map((name) => StarterLink(h, { id: name, label: name, icon: name === "Contacts" ? "person" : "building",
				active: dataset === name, select: Message.Switched({ dataset: name }), count: data[name].length })),
			actions: [Button(h, { size: "sm", tone: "primary" }).on("click", Message.StartedCreate()).children(StarterIcon(h, "plus"), "Add record")],
			children: [
				h.div.attrs(sx(starter.heading)).children(h.h2.attrs(sx(starter.title)).children(dataset),
					h.span.attrs(sx(starter.hint)).children(`${items.length} ${items.length === 1 ? "record" : "records"}`)),
				h.div.attrs(sx(starter.tools)).children(
					h.div.attrs(sx(starter.row)).children(
						h.div.attrs(sx(starter.select)).children(Select(h, { style: starter.control }).attr("aria-label", "Saved view").value(view).on("change", ({ value }) =>
							Schema.is(View)(value) ? Message.Filtered({ view: value }) : undefined).children(View.literals.map((key) =>
								h.option.key(key).attr("value", key).children(views[key])))),
						Button(h, { emphasis: grouped ? "soft" : "outline" }).attr("aria-pressed", String(grouped))
							.on("click", Message.Grouped()).children("Group by status"),
					),
					h.div.attrs(sx(starter.search)).children(Input(h, { style: starter.control }).attrs({ type: "search", "aria-label": "Search records", placeholder: "Search records…" })
						.value(query).on("input", ({ value }) => Message.Searched({ query: value }))),
				),
				h.div.attrs(sx(starter.stage)).children(Table(h, {
					key: dataset,
					props: { label: dataset, items, properties, columns, title: { label: "Name", width: 200 }, sort,
						groupBy: grouped ? "stage" : null, selectable: false, openable: true, resizable: true, create: "Add a record", rowHeight: 37 },
					onEmit: { RequestedEdit: (event) => Message.Edited(event), RequestedOpen: (event) => Message.Opened(event),
						RequestedSort: (event) => Message.Sorted(event), RequestedCreate: () => Message.StartedCreate(),
						RequestedAction: () => undefined, RequestedAddColumn: () => undefined, RequestedCellAction: () => undefined,
						RequestedColumnAction: () => undefined, ResizedColumn: () => undefined, Selected: () => undefined },
				})),
				Dialog(h, { open: creating, label: "Add record", size: "sm", onClose: Message.Closed(), children: [
					h.form.attrs(sx(starter.modal)).on("submit", Message.Created()).children(
						DialogHeader(h, { title: "Add record" }),
						FormField(h, { id: "new-record-name", label: "Name" }, (attrs) => Input(h).attrs({ ...attrs, required: "", autofocus: "" })
							.value(draft).on("input", ({ value }) => Message.Drafted({ title: value }))),
						DialogFooter(h, [Button(h).on("click", Message.Closed()).children("Cancel"), Button(h, { tone: "primary" }).attr("type", "submit").children("Create record")]),
					),
				] }),
				Dialog(h, { open: selected !== undefined, label: "Record details", size: "lg", onClose: Message.Closed(), children: [
					selected !== undefined && Detail(h, { key: selected.id, props: { item: selected, properties, titleEditable: true, trail: [dataset] },
						onEmit: { RequestedEdit: (event) => Message.Edited(event), RequestedAction: () => undefined } }),
					DialogFooter(h, [Button(h).on("click", Message.Closed()).children("Close")]),
				] }),
			],
		})
	},
})
