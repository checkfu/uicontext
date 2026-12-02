import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Button } from "../../../src/Button.ts"
import { type FieldShortcut, View, type ViewInput, viewOf } from "../../../src/domain/Record.ts"
import { Item, Outcome, type Property, Value } from "../../../src/kit/Property.ts"
import { collectionKeymap, KeymapLegend } from "../../../src/kit/RecordKeys.ts"
import { Table } from "../../../src/kit/Table.ts"
import { SegmentedControl } from "../../../src/SegmentedControl.ts"
import { sx } from "../../../src/Sx.ts"
import { Toaster } from "../../../src/Toast.ts"
import { color, font, radius, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

// The Data Grid over a CRM base: five hundred companies with a field of every kind. A pretend
// server answers each edit after a moment and refuses one rule (a won company can't be marked
// lost), so the cell goes back and a toast says why. "Run agent" fills a cell after a pause.

const TableSectionMessage = UiSchema.TaggedEnum({
	RequestedEditTable: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	CompletedAnswerEditTable: {
		request: Schema.String,
		item: Schema.String,
		key: Schema.String,
		value: Value,
		refused: Schema.NullOr(Schema.String),
	},
	RequestedViewTable: { view: View },
	RequestedCellActionTable: { item: Schema.String, key: Schema.String },
	CompletedAgentRun: { item: Schema.String, key: Schema.String },
	RequestedActionTable: { action: Schema.String, items: Schema.Array(Schema.String) },
	RequestedCreateTable: { group: Schema.optional(Schema.String) },
	ChoseTableGrouping: { group: Schema.String },
	ClickedShowAllFields: {},
	ClickedTableLoading: {},
	ClickedTableReadOnly: {},
})

const AnswerEditTable = Command.make(
	"AnswerEditTable",
	{
		args: {
			request: Schema.String,
			item: Schema.String,
			key: Schema.String,
			value: Value,
			refused: Schema.NullOr(Schema.String),
		},
	},
	(args) => Effect.sleep("450 millis").pipe(Effect.as(TableSectionMessage.CompletedAnswerEditTable(args))),
)

const RunAgent = Command.make("RunAgent", { args: { item: Schema.String, key: Schema.String } }, (args) =>
	Effect.sleep("1400 millis").pipe(Effect.as(TableSectionMessage.CompletedAgentRun(args))),
)

// --- the sample base -------------------------------------------------------------------------------

const owners = [
	["maya", "Maya Okafor"],
	["jonas", "Jonas Lindqvist"],
	["priya", "Priya Raman"],
	["theo", "Theo Marchetti"],
	["ana", "Ana Ribeiro"],
] as const

const contactNames = [
	"Mina Park",
	"Owen Diaz",
	"Leah Whitford",
	"Samir Haddad",
	"Clara Novak",
	"Dev Malhotra",
	"Ines Carvalho",
	"Tomás Herrera",
	"Hana Sato",
	"Elliot Brandt",
	"Rosa Delgado",
	"Kofi Mensah",
	"Freya Holm",
	"Arjun Iyer",
	"Lucia Moretti",
	"Ben Adler",
]

const fields: ReadonlyArray<Property> = [
	{
		key: "stage",
		label: "Stage",
		kind: "select",
		description: "Where the account is in the pipeline",
		options: [
			{ value: "lead", label: "Lead", tone: "gray" },
			{ value: "qualified", label: "Qualified", tone: "blue" },
			{ value: "trial", label: "Trial", tone: "purple" },
			{ value: "negotiation", label: "Negotiation", tone: "orange" },
			{ value: "won", label: "Won", tone: "green" },
			{ value: "lost", label: "Lost", tone: "red" },
		],
	},
	{
		key: "owner",
		label: "Owner",
		kind: "person",
		options: owners.map(([value, label]) => ({
			value,
			label,
			glyph: { _tag: "Person" as const, id: value, name: label, agent: false },
		})),
	},
	{ key: "arr", label: "ARR", kind: "number", format: { style: "currency", currency: "USD", decimals: 0 } },
	{ key: "probability", label: "Win probability", kind: "number", format: { style: "percent", decimals: 0 } },
	{ key: "rating", label: "Rating", kind: "rating", max: 5 },
	{ key: "website", label: "Website", kind: "url" },
	{ key: "email", label: "Email", kind: "email" },
	{ key: "phone", label: "Phone", kind: "phone" },
	{ key: "files", label: "Contract files", kind: "attachment" },
	{
		key: "contact",
		label: "Primary contact",
		kind: "relation",
		relation: { target: "Contacts", multiple: false },
		options: contactNames.map((label, i) => ({ value: `ct${i + 1}`, label })),
	},
	{
		key: "deals",
		label: "Open deals",
		kind: "rollup",
		result: "number",
		format: { style: "integer" },
		rollup: { relation: "deals", field: "status", aggregate: "count" },
	},
	{
		key: "health",
		label: "Health",
		kind: "formula",
		result: "text",
		formula: 'if(prop("Win probability") > 0.6, "Healthy", if(prop("ARR") > 0, "Watch", "At risk"))',
	},
	{ key: "summary", label: "Account summary", kind: "text" },
	{ key: "renewal", label: "Renewal", kind: "date" },
	{ key: "champion", label: "Champion", kind: "checkbox" },
]

const companyNames = [
	"Northwind Labs",
	"Bluefin Freight",
	"Harbor & Pine",
	"Quartzline Health",
	"Copperleaf Studio",
	"Meridian Analytics",
	"Alder Robotics",
	"Saltmarsh Foods",
	"Brightwater Energy",
	"Kestrel Logistics",
	"Juniper Learning",
	"Ironbark Supply",
	"Lumen Optics",
	"Fernhill Insurance",
	"Tidewell Marine",
	"Granite Peak Legal",
	"Oriole Payments",
	"Cobalt Ridge Mining",
	"Willowmere Hotels",
	"Pinecrest Clinics",
]

const summaries = [
	"Expanding to three regions next quarter; procurement wants a security review first.",
	"Champion moved teams. New sponsor is the VP of Operations.",
	"Pilot with the data team went well; asking for SSO before rollout.",
]

const stages = ["lead", "qualified", "trial", "negotiation", "won", "lost"]
const files = ["master-services-agreement.pdf", "order-form-2026.pdf", "security-review.docx", "pricing.xlsx"]

const slug = (name: string) =>
	name
		.toLowerCase()
		.replace(/&/gu, "and")
		.replace(/[^a-z0-9]+/gu, "-")
		.replace(/^-|-$/gu, "")

const companies = (count: number): ReadonlyArray<Item> =>
	Array.from({ length: count }, (_, i) => {
		const n = i + 1
		const base = companyNames[i % companyNames.length]!
		const name = i < companyNames.length ? base : `${base} ${["West", "East", "North", "South", "Europe", "APAC"][Math.floor(i / companyNames.length) % 6]!}`
		const stage = stages[(i * 7) % stages.length]!
		const site = slug(base)
		const probability = stage === "won" ? 1 : stage === "lost" ? 0 : ((i * 13) % 9) / 10 + 0.1
		const summary =
			i % 5 === 0
				? { value: summaries[i % 3]!, cell: { setBy: { label: "Account agent", agent: true } } }
				: i % 5 === 1
					? { value: null, cell: { action: { id: "run", label: "Run agent" } } }
					: i % 5 === 2
						? {
								value: summaries[(i + 1) % 3]!,
								cell: { setBy: { label: "Account agent", agent: true }, status: "outdated" as const, note: "New call notes" },
							}
						: i % 5 === 3
							? { value: null, cell: { status: "error" as const, note: "No credits left", action: { id: "run", label: "Retry" } } }
							: { value: "Renewal owner confirmed on the last call.", cell: { note: "Edited by a person: automatic runs skip this cell" } }
		return {
			id: `co${n}`,
			prefix: `CO-${n}`,
			title: name,
			values: {
				stage,
				owner: owners[i % owners.length]![0],
				arr: i % 11 === 6 ? null : ((i * 37) % 90) * 2500 + 12000,
				probability,
				rating: (i * 3) % 6,
				website: i % 4 === 3 ? null : `https://${site}.example.com`,
				email: `accounts@${site}.example.com`,
				phone: `+1 (415) 555-${String(1000 + ((i * 271) % 9000)).padStart(4, "0")}`,
				files: i % 3 === 0 ? [] : files.slice(i % 2, (i % 2) + 1 + (i % 3)).map((f) => `https://files.example.com/${site}/${f}`),
				contact: i % 9 === 4 ? null : `ct${(i % contactNames.length) + 1}`,
				deals: (i * 5) % 4,
				health: probability > 0.6 ? "Healthy" : probability > 0 ? "Watch" : "At risk",
				summary: summary.value,
				renewal: `2027-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`,
				champion: i % 3 === 1,
			},
			cells: Object.fromEntries(
				[
					["summary", summary.cell],
					// a formula that can't compute for this row
					i % 17 === 8 && ["health", { status: "error", note: "Division by zero: ARR is empty" }],
					i % 7 === 0 && ["owner", { setBy: { label: "Imported from the CSV", agent: false } }],
					i === 3 && ["arr", { locked: "Only Maya can edit ARR" }],
				].filter((e) => e !== false),
			),
		}
	})

const sample = companies(500)
const sampleById = new Map(sample.map((i) => [i.id, i]))

/** The sample with the demo's edits applied; the same array while nothing changed. */
const rowsOf = (() => {
	let last: { edited: unknown; added: unknown; rows: ReadonlyArray<Item> } | null = null
	return (edited: Readonly<Record<string, Item>>, added: ReadonlyArray<Item>) => {
		if (last !== null && last.edited === edited && last.added === added) return last.rows
		const rows = [...sample.map((i) => edited[i.id] ?? i), ...added.map((i) => edited[i.id] ?? i)]
		last = { edited, added, rows }
		return rows
	}
})()

const editRow = (
	model: { readonly edited: Readonly<Record<string, Item>>; readonly added: ReadonlyArray<Item> },
	item: string,
	change: (row: Item) => Item,
): Readonly<Record<string, Item>> => {
	const row = model.edited[item] ?? sampleById.get(item) ?? model.added.find((i) => i.id === item)
	return row === undefined ? model.edited : { ...model.edited, [item]: change(row) }
}

const shortcuts: ReadonlyArray<FieldShortcut & { readonly label: string }> = [
	{ key: "s", field: "stage", label: "Stage" },
	{ key: "o", field: "owner", label: "Owner" },
]

const initialView: ViewInput = {
	sort: [],
	hidden: ["phone", "renewal"],
	widths: { title: 210, summary: 260, probability: 140, deals: 140 },
}

const styles = stylex.create({
	frame: {
		height: 500,
		overflow: "hidden",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
	toolbar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md },
	spacer: { flexGrow: 1 },
	status: { color: color.muted, fontSize: font.sm },
	keys: { maxWidth: 560 },
})

export const TableSection = Html.component({
	name: "TableSection",
	model: Schema.Struct({
		/** the rows the person changed, by id (added rows included); the rest come from the sample */
		edited: Schema.Record(Schema.String, Item),
		/** the rows the person added, after the sample's, as first made */
		added: Schema.Array(Item),
		outcomes: Schema.Array(Outcome),
		view: View,
		ran: Schema.String,
		loading: Schema.Boolean,
		readOnly: Schema.Boolean,
	}),
	message: TableSectionMessage,
}).make({
	init: () => ({
		edited: {},
		added: [],
		outcomes: [],
		view: viewOf(initialView),
		ran: "",
		loading: false,
		readOnly: false,
	}),
	update: {
		RequestedEditTable: ($, { request, item, key, value }) => {
			const row = $.model.edited[item] ?? sampleById.get(item) ?? $.model.added.find((i) => i.id === item)
			// the server's one rule
			const refused =
				key === "stage" && value === "lost" && row?.values.stage === "won"
					? "A won company can't be marked Lost; reopen its deal first."
					: null
			return $.run(AnswerEditTable.make({ request, item, key, value, refused }))
		},
		CompletedAnswerEditTable: ($, { request, item, key, value, refused }) =>
			refused === null
				? $.evolve({
						edited: editRow($.model, item, (i) => {
							if (key === "title") return { ...i, title: String(value ?? "") }
							// typing in an agent's cell makes it a person's
							const cells =
								key === "summary"
									? { ...i.cells, summary: { note: "Edited by a person: automatic runs skip this cell" } }
									: (i.cells ?? {})
							return { ...i, values: { ...i.values, [key]: value }, cells }
						}),
						outcomes: (o) => [...o.slice(-20), { _tag: "Accepted" as const, request }],
					})
				: $.evolve({ outcomes: (o) => [...o.slice(-20), { _tag: "Refused" as const, request, reason: refused }] }),
		RequestedViewTable: ($, { view }) => $.evolve({ view }),
		RequestedCellActionTable: ($, { item, key }) =>
			$.evolve({
				edited: editRow($.model, item, (i) => ({ ...i, cells: { ...i.cells, [key]: { status: "generating" as const } } })),
			}).run(RunAgent.make({ item, key })),
		CompletedAgentRun: ($, { item, key }) =>
			$.evolve({
				edited: editRow($.model, item, (i) => ({
					...i,
					values: { ...i.values, [key]: summaries[i.title.length % 3]! },
					cells: { ...i.cells, [key]: { setBy: { label: "Account agent", agent: true }, changed: "Account agent" } },
				})),
			}),
		RequestedActionTable: ($, { action, items }) =>
			$.evolve({ ran: items.length === 0 ? action : `${action} on ${items.length} ${items.length === 1 ? "company" : "companies"}` }),
		RequestedCreateTable: ($, { group }) =>
			$.evolve({
				added: (added) => [
					...added,
					{
						id: `new${sample.length + added.length}`,
						prefix: `CO-${sample.length + added.length + 1}`,
						title: "",
						values: group === undefined || $.model.view.groupBy === null ? {} : { [$.model.view.groupBy]: group },
					},
				],
				ran: group === undefined ? "Added a company at the end" : `Added a company in ${group === "" ? "the empty group" : group}`,
			}),
		ChoseTableGrouping: ($, { group }) => $.evolve({ view: (v) => ({ ...v, groupBy: group === "" ? null : group }) }),
		ClickedShowAllFields: ($) => $.evolve({ view: (v) => ({ ...v, hidden: [] }) }),
		ClickedTableLoading: ($) => $.evolve({ loading: (l) => !l }),
		ClickedTableReadOnly: ($) => $.evolve({ readOnly: (r) => !r }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Data Grid",
			children: [
				h.div.attrs(sx(styles.toolbar)).children(
					SegmentedControl(h, {
						label: "Group by",
						size: "sm",
						value: model.view.groupBy ?? "",
						options: [
							{ value: "", label: "No grouping" },
							{ value: "stage", label: "Stage" },
							{ value: "owner", label: "Owner" },
						],
						onPick: (group) => TableSectionMessage.ChoseTableGrouping({ group }),
					}),
					model.view.hidden.length > 0 &&
						Button(h, { size: "sm", emphasis: "ghost" })
							.on("click", TableSectionMessage.ClickedShowAllFields())
							.children(`Show ${model.view.hidden.length} hidden ${model.view.hidden.length === 1 ? "field" : "fields"}`),
					h.span.attrs(sx(styles.spacer)),
					Button(h, { size: "sm", emphasis: "outline" })
						.on("click", TableSectionMessage.ClickedTableLoading())
						.children(model.loading ? "Show rows" : "Show loading"),
					Button(h, { size: "sm", emphasis: "outline" })
						.on("click", TableSectionMessage.ClickedTableReadOnly())
						.children(model.readOnly ? "Make editable" : "View as a viewer"),
				),
				model.ran !== "" && h.p.attrs({ role: "status", ...sx(gallery.note, styles.status) }).children(`Requested: ${model.ran}`),
				Toaster(h, {
					children: [
						h.div.attrs(sx(styles.frame)).children(
							Table(h, {
								props: {
									label: "Companies",
									agentId: "gallery-companies",
									records: rowsOf(model.edited, model.added),
									fields,
									view: model.view,
									shortcuts,
									title: { label: "Company", editable: true },
									actions: [
										{ id: "assign", label: "Assign owner" },
										{ id: "archive", label: "Archive", tone: "danger", consequential: true },
									],
									create: "Add a company",
									openable: true,
									resizable: true,
									hideable: true,
									addColumn: "Add a field",
									columnActions: [
										{ id: "edit", label: "Edit field" },
										{ id: "delete", label: "Delete field", tone: "danger", consequential: true },
									],
									loading: model.loading,
									outcomes: model.outcomes,
									readOnly: model.readOnly ? "You can view this base, not edit it." : undefined,
								},
								onEmit: {
									RequestedEdit: (e) => TableSectionMessage.RequestedEditTable(e),
									RequestedView: ({ view }) => TableSectionMessage.RequestedViewTable({ view }),
									RequestedCellAction: ({ item, key }) => TableSectionMessage.RequestedCellActionTable({ item, key }),
									RequestedAction: ({ action, items }) => TableSectionMessage.RequestedActionTable({ action, items }),
									RequestedCreate: ({ group }) =>
										TableSectionMessage.RequestedCreateTable(group === undefined ? {} : { group }),
									RequestedOpen: ({ item }) =>
										TableSectionMessage.RequestedActionTable({ action: `Open ${item}`, items: [] }),
									RequestedReorder: () => undefined,
									RequestedAddColumn: () => TableSectionMessage.RequestedActionTable({ action: "Add a field", items: [] }),
									RequestedColumnAction: ({ key, action }) =>
										TableSectionMessage.RequestedActionTable({ action: `${action} ${key}`, items: [] }),
									Selected: () => undefined,
								},
							}),
						),
					],
				}),
				h.div.attrs(sx(styles.keys)).children(
					KeymapLegend(
						h,
						collectionKeymap(shortcuts).map((entry) =>
							entry.keys.includes("enter") ? { keys: ["enter", "F2"], does: "Edit the cell; on a read-only title, open the record" } : entry,
						),
						"Data Grid keyboard shortcuts",
					),
				),
			],
		}),
})
