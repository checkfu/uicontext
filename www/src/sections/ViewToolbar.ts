import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { accepted, Outcome, pending } from "../../../src/domain/Outcome.ts"
import { defaultView, markView, SavedView, View, ViewInput, ViewMark, viewOf, visibleFields } from "../../../src/domain/Record.ts"
import { FieldEditor, type FieldTarget } from "../../../src/FieldEditor.ts"
import { filterItems, ViewToolbar } from "../../../src/Filter.ts"
import {
	groupItems,
	type Item,
	kindGlyph,
	Property,
	readValue,
	sortItems,
	ValueView,
} from "../../../src/Property.ts"
import { sx, liveRegion } from "../../../src/Sx.ts"
import { color, corner, font, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"
import { only } from "../../../src/Emit.ts"

// View Toolbar over a CRM base of deals, with saved views kept in the section's Model as an app
// keeps them on its server. The preview under the bar applies the view (filter, sort, grouping,
// hidden fields) to the records, standing in for the record view `view.layout` names. "+ New field"
// and Edit field open the Field Editor; the section accepts the change after a short wait.

// --- a CRM base: companies and the deals with them ------------------------------------------------------

const person = (id: string, name: string) => ({ value: id, label: name, glyph: { _tag: "Person" as const, id, name, agent: false } })

export const companies = [
	{ value: "kestrel", label: "Kestrel Robotics" },
	{ value: "bluefin", label: "Bluefin Freight" },
	{ value: "orchard", label: "Orchard Health" },
	{ value: "lumen", label: "Lumen Grove" },
	{ value: "saltmarsh", label: "Saltmarsh Foods" },
	{ value: "granite", label: "Granite Peak Credit Union" },
	{ value: "copperline", label: "Copperline Studio" },
	{ value: "tidewater", label: "Tidewater Energy" },
]

/** The Companies collection, as a relation can link to it and a rollup can read it. */
export const companyTargets: ReadonlyArray<FieldTarget> = [
	{
		value: "companies",
		label: "Companies",
		fields: [
			{ key: "employees", label: "Employees", kind: "number", format: { style: "integer" } },
			{ key: "arr", label: "Annual revenue", kind: "number", format: { style: "currency", currency: "USD", decimals: 0 } },
			{ key: "founded", label: "Founded", kind: "date" },
			{ key: "industry", label: "Industry", kind: "text" },
		],
	},
	{ value: "contacts", label: "Contacts" },
	{ value: "deals", label: "Deals" },
]

export const dealFields: ReadonlyArray<Property> = [
	{
		key: "stage",
		label: "Stage",
		kind: "select",
		description: "Where the deal is in the pipeline.",
		options: [
			{ value: "lead", label: "Lead", tone: "gray" },
			{ value: "qualified", label: "Qualified", tone: "blue" },
			{ value: "proposal", label: "Proposal", tone: "indigo" },
			{ value: "negotiation", label: "Negotiation", tone: "orange" },
			{ value: "won", label: "Won", tone: "green" },
			{ value: "lost", label: "Lost", tone: "red" },
		],
	},
	{
		key: "owner",
		label: "Owner",
		kind: "person",
		options: [person("ana", "Ana Ruiz"), person("ben", "Ben Okafor"), person("chloe", "Chloé Martin"), person("dev", "Dev Patel")],
		empty: "No owner",
	},
	{ key: "value", label: "Value", kind: "number", format: { style: "currency", currency: "USD", decimals: 0 } },
	{ key: "close", label: "Close date", kind: "date" },
	{ key: "probability", label: "Probability", kind: "number", format: { style: "percent" } },
	{ key: "company", label: "Company", kind: "relation", relation: { target: "companies", multiple: false }, options: companies },
	{ key: "fit", label: "Fit", kind: "rating", max: 5 },
	{
		key: "tags",
		label: "Tags",
		kind: "multiSelect",
		options: [
			{ value: "enterprise", label: "Enterprise", tone: "purple" },
			{ value: "renewal", label: "Renewal", tone: "green" },
			{ value: "inbound", label: "Inbound", tone: "blue" },
			{ value: "partner", label: "Partner", tone: "yellow" },
		],
	},
	{ key: "email", label: "Contact email", kind: "email" },
	{ key: "phone", label: "Phone", kind: "phone" },
	{ key: "signed", label: "Contract signed", kind: "checkbox" },
	{ key: "files", label: "Files", kind: "attachment" },
	{
		key: "weighted",
		label: "Weighted value",
		kind: "formula",
		formula: 'prop("Value") * prop("Probability")',
		result: "number",
		format: { style: "currency", currency: "USD", decimals: 0 },
	},
	{
		key: "employees",
		label: "Company size",
		kind: "rollup",
		rollup: { relation: "company", field: "employees", aggregate: "sum" },
		result: "number",
		format: { style: "integer" },
	},
]

type Row = readonly [
	title: string,
	stage: string,
	owner: string | null,
	value: number,
	close: string,
	probability: number,
	company: string,
	fit: number,
	tags: ReadonlyArray<string>,
	employees: number,
]

const rows: ReadonlyArray<Row> = [
	["Fleet telemetry rollout", "negotiation", "ana", 184000, "2026-12-12", 0.7, "bluefin", 4, ["enterprise"], 2300],
	["Clinic scheduling pilot", "proposal", "chloe", 42000, "2026-12-19", 0.45, "orchard", 3, ["inbound"], 640],
	["Warehouse arm retrofit", "qualified", "ben", 96000, "2027-01-22", 0.3, "kestrel", 5, ["enterprise", "partner"], 410],
	["Member app renewal", "won", "ana", 58000, "2026-11-20", 1, "granite", 4, ["renewal"], 980],
	["Grid storage forecast", "lead", "dev", 220000, "2027-02-14", 0.1, "tidewater", 3, ["enterprise"], 5200],
	["Brand refresh retainer", "negotiation", "chloe", 36000, "2026-12-05", 0.65, "copperline", 4, ["partner"], 45],
	["Cold-chain sensors", "proposal", "ben", 74000, "2026-12-30", 0.5, "saltmarsh", 3, ["inbound"], 1200],
	["Greenhouse analytics", "lost", "dev", 28000, "2026-11-08", 0, "lumen", 2, [], 120],
	["Route optimiser seats", "qualified", "ana", 51000, "2026-12-22", 0.35, "bluefin", 4, ["renewal"], 2300],
	["Lab robotics bundle", "lead", null, 132000, "2027-03-03", 0.1, "kestrel", 2, ["inbound"], 410],
	["Patient portal phase 2", "negotiation", "chloe", 88000, "2026-12-16", 0.75, "orchard", 5, ["renewal", "enterprise"], 640],
	["Treasury dashboard", "proposal", "dev", 47000, "2027-01-09", 0.4, "granite", 3, [], 980],
]

export const deals: ReadonlyArray<Item> = rows.map(
	([title, stage, owner, value, close, probability, company, fit, tags, employees], i) => {
		const slug = title.toLowerCase().replace(/[^a-z]+/gu, "-")
		return {
			id: `deal-${i + 1}`,
			prefix: `D-${101 + i}`,
			title,
			values: {
				stage,
				owner,
				value,
				close,
				probability,
				company: [company],
				fit,
				tags: [...tags],
				email: `buyer@${company}.example`,
				phone: `+1 415 555 01${String(10 + i)}`,
				signed: stage === "won",
				files: stage === "proposal" || stage === "negotiation" ? [`https://files.example/${slug}-proposal.pdf`] : [],
				weighted: Math.round(value * probability),
				employees,
			},
		}
	},
)

export const dealViews: ReadonlyArray<SavedView> = [
	{
		id: "all",
		label: "All deals",
		shared: true,
		icon: "issues",
		view: defaultView("table", { sort: [{ key: "value", direction: "desc" }], hidden: ["email", "phone", "files", "employees"] }),
	},
	{
		id: "mine",
		label: "My open deals",
		icon: "person",
		tone: "blue",
		view: defaultView("list", {
			filter: {
				match: "all",
				conditions: [
					{ key: "owner", op: "is", value: ["ana"] },
					{ key: "stage", op: "isNot", value: ["won", "lost"] },
				],
			},
			sort: [{ key: "close", direction: "asc" }],
			hidden: ["owner", "email", "phone", "files", "employees", "signed"],
		}),
	},
	{
		id: "closing",
		label: "Closing this month",
		shared: true,
		icon: "calendar",
		tone: "orange",
		view: defaultView("board", {
			filter: {
				match: "all",
				conditions: [
					{ key: "close", op: "after", value: "2026-11-30" },
					{ key: "close", op: "before", value: "2027-01-01" },
				],
			},
			sort: [{ key: "value", direction: "desc" }],
			groupBy: "stage",
			hidden: ["email", "phone", "files", "employees", "probability"],
		}),
	},
]

// --- a read-only preview of a view over records ----------------------------------------------------------

const styles = stylex.create({
	frame: {
		overflow: "auto",
		overscrollBehavior: "contain",
		maxHeight: 420,
		borderRadius: corner.card,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
	table: { width: "100%", borderCollapse: "collapse", fontSize: font.sm, color: color.fg },
	th: {
		position: "sticky",
		top: 0,
		zIndex: 1,
		height: 32,
		paddingInline: space.md,
		backgroundColor: color.raised,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		color: color.muted,
		fontWeight: 500,
		fontSize: font.xs,
		textAlign: "start",
		whiteSpace: "nowrap",
	},
	glyph: { marginInlineEnd: space.xs, color: color.faint },
	td: {
		height: 36,
		paddingInline: space.md,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		whiteSpace: "nowrap",
		maxWidth: 240,
		overflow: "hidden",
		textOverflow: "ellipsis",
	},
	title: { fontWeight: 500 },
	prefix: { marginInlineEnd: space.sm, color: color.faint, fontVariantNumeric: "tabular-nums" },
	group: {
		height: 32,
		paddingInline: space.md,
		backgroundColor: color.app,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: 600,
		textAlign: "start",
	},
	groupCount: { marginInlineStart: space.sm, color: color.faint, fontWeight: 400, fontVariantNumeric: "tabular-nums" },
	empty: { padding: space.xxl, color: color.muted, textAlign: "center" },
	board: { display: "flex", gap: space.md, padding: space.md, overflowX: "auto", alignItems: "flex-start" },
	column: { display: "flex", flexDirection: "column", gap: space.sm, flexGrow: 0, flexShrink: 0, flexBasis: 240 },
	columnHead: { display: "flex", alignItems: "center", gap: space.sm, height: 28, color: color.muted, fontSize: font.xs, fontWeight: 600 },
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		padding: space.md,
		borderRadius: corner.control,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.raised,
	},
	cardRow: { display: "flex", alignItems: "center", gap: space.sm, minHeight: 20, overflow: "hidden" },
	subhead: { margin: 0, marginTop: space.lg, fontSize: font.sm, fontWeight: 600, color: color.muted },
})

/** The records a view shows, as a simple table (or columns for a board): filtered, sorted, grouped, with its fields. */
export const RecordPreview = <M>(
	h: Html.H<M>,
	options: {
		readonly records: ReadonlyArray<Item>
		readonly fields: ReadonlyArray<Property>
		readonly view: ViewInput
		readonly label: string
		readonly locale?: string
		/** at most this many fields as columns */
		readonly columns?: number
		/** at most this many records */
		readonly limit?: number
	},
) => {
	const view = viewOf(options.view)
	const shown = sortItems(filterItems(options.records, view.filter, options.fields), options.fields, view.sort, options.locale).slice(
		0,
		options.limit ?? Number.POSITIVE_INFINITY,
	)
	const columns = visibleFields(options.fields, view).slice(0, options.columns ?? 6)
	const groupField = view.groupBy === null ? undefined : options.fields.find((f) => f.key === view.groupBy)
	const groups = groupField === undefined ? [{ value: "", label: "", items: shown }] : groupItems(shown, groupField, {})
	const cell = (record: Item, field: Property) => ValueView(h, { property: field, value: readValue(record, field.key), locale: options.locale })
	if (shown.length === 0) {
		return h.div.attrs(sx(styles.frame)).children(h.p.attrs(sx(styles.empty)).children(`No ${options.label.toLowerCase()} match this view.`))
	}
	if (view.layout === "board" && groupField !== undefined) {
		return h.div.attrs({ role: "region", "aria-label": `${options.label} preview`, ...sx(styles.frame) }).children(
			h.div.attrs(sx(styles.board)).children(
				...groupItems(shown, groupField, { all: true }).map((group) =>
					h.section.key(group.value || "none").attrs({ "aria-label": group.label, ...sx(styles.column) }).children(
						h.div.attrs(sx(styles.columnHead)).children(group.label, h.span.attrs(sx(styles.groupCount)).children(String(group.items.length))),
						...group.items.map((record) =>
							h.article.key(record.id).attrs(sx(styles.card)).children(
								h.div.attrs(sx(styles.cardRow, styles.title)).children(record.title),
								...columns
									.filter((f) => f.key !== groupField.key)
									.slice(0, 3)
									.map((f) => h.div.key(f.key).attrs(sx(styles.cardRow)).children(cell(record, f))),
							),
						),
					),
				),
			),
		)
	}
	return h.div.attrs({ role: "region", "aria-label": `${options.label} preview`, ...sx(styles.frame) }).children(
		h.table.attrs(sx(styles.table)).children(
			h.thead.children(
				h.tr.children(
					h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Name"),
					...columns.map((f) =>
						h.th
							.key(f.key)
							.attrs({ scope: "col", ...sx(styles.th) })
							.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.glyph) }).children(kindGlyph[f.kind]), f.label),
					),
				),
			),
			...groups.map((group) =>
				h.tbody.key(group.value || "all").children(
					groupField !== undefined &&
						h.tr.children(
							h.th
								.attrs({ scope: "colgroup", colspan: String(columns.length + 1), ...sx(styles.group) })
								.children(group.label, h.span.attrs(sx(styles.groupCount)).children(String(group.items.length))),
						),
					...group.items.map((record) =>
						h.tr.key(record.id).children(
							h.td.attrs(sx(styles.td, styles.title)).children(
								record.prefix !== undefined && h.span.attrs(sx(styles.prefix)).children(record.prefix),
								record.title,
							),
							...columns.map((f) => h.td.key(f.key).attrs(sx(styles.td)).children(cell(record, f))),
						),
					),
				),
			),
		),
	)
}

// --- the section ------------------------------------------------------------------------------------------


/** The fields after the app accepts a save (a new field goes last) or a delete. */
export const fieldsAfter = (
	fields: ReadonlyArray<Property>,
	change: { readonly save: Property | null; readonly remove: string | null },
): ReadonlyArray<Property> =>
	change.save !== null
		? fields.some((f) => f.key === change.save!.key)
			? fields.map((f) => (f.key === change.save!.key ? change.save! : f))
			: [...fields, change.save]
		: fields.filter((f) => f.key !== change.remove)

const Message = UiSchema.TaggedEnum({
	RequestedViewToolbar: { view: View },
	RequestedViewPlainToolbar: { view: View },
	SelectedViewToolbar: { view: Schema.String },
	RequestedSaveViewToolbar: {
		view: Schema.NullOr(Schema.String),
		label: Schema.String,
		config: View,
		request: Schema.optional(Schema.String),
	},
	RequestedDeleteViewToolbar: { view: Schema.String },
	RequestedRenameViewToolbar: { view: Schema.String, label: Schema.String },
	RequestedShareViewToolbar: { view: Schema.String, shared: Schema.Boolean },
	RequestedMarkViewToolbar: { view: Schema.String, mark: ViewMark },
	RequestedEditFieldToolbar: { key: Schema.NullOr(Schema.String) },
	RequestedSaveFieldEditor: { request: Schema.String, field: Property },
	RequestedDeleteFieldEditor: { request: Schema.String, key: Schema.String },
	RequestedCloseFieldEditor: {},
	CompletedAnswerField: { request: Schema.String },
})

// the app takes a moment to save a field, then accepts it
const AnswerField = Command.make("AnswerField", { args: { request: Schema.String } }, (args) =>
	Effect.sleep("600 millis").pipe(Effect.as(Message.CompletedAnswerField(args))),
)

export const ViewToolbarSection = Html.component({
	name: "ViewToolbarSection",
	model: Schema.Struct({
		fields: Schema.Array(Property),
		views: Schema.Array(SavedView),
		active: Schema.NullOr(Schema.String),
		view: View,
		/** the second toolbar's view: one without saved views */
		plain: View,
		/** the field being edited: its key, "" for a new one, null when the editor is closed */
		editing: Schema.NullOr(Schema.String),
		outcome: Schema.NullOr(Outcome),
		/** the field change waiting for the app's answer */
		save: Schema.NullOr(Property),
		remove: Schema.NullOr(Schema.String),
		said: Schema.String,
	}),
	message: Message,
}).make({
	init: () => ({
		fields: dealFields,
		views: dealViews,
		active: "mine",
		// the person re-sorted My open deals by value, so it shows unsaved changes
		view: { ...dealViews[1]!.view, sort: [{ key: "value", direction: "desc" }] },
		plain: defaultView("table", { sort: [{ key: "close", direction: "asc" }], hidden: ["email", "phone", "files", "employees"] }),
		editing: null,
		outcome: null,
		save: null,
		remove: null,
		said: "",
	}),
	update: {
		RequestedViewToolbar: ($, { view }) => $.evolve({ view }),
		RequestedViewPlainToolbar: ($, { view }) => $.evolve({ plain: view }),
		SelectedViewToolbar: ($, { view }) =>
			$.evolve({ active: view, view: $.model.views.find((v) => v.id === view)?.view ?? $.model.view }),
		RequestedSaveViewToolbar: ($, { view, label, config }) => {
			if (view !== null) {
				return $.evolve({
					views: (all) => all.map((v) => (v.id === view ? { ...v, view: config } : v)),
					said: `Saved ${label}`,
				})
			}
			const id = `v${$.model.views.length + 1}`
			return $.evolve({ views: (all) => [...all, { id, label, view: config }], active: id, said: `Created ${label}` })
		},
		RequestedDeleteViewToolbar: ($, { view }) => {
			const views = $.model.views.filter((v) => v.id !== view)
			return $.evolve({
				views,
				active: $.model.active === view ? (views[0]?.id ?? null) : $.model.active,
				view: $.model.active === view && views[0] !== undefined ? views[0].view : $.model.view,
				said: "Deleted the view",
			})
		},
		RequestedRenameViewToolbar: ($, { view, label }) =>
			$.evolve({ views: (all) => all.map((v) => (v.id === view ? { ...v, label } : v)), said: `Renamed to ${label}` }),
		RequestedShareViewToolbar: ($, { view, shared }) =>
			$.evolve({
				views: (all) => all.map((v) => (v.id === view ? { ...v, shared } : v)),
				said: shared ? "Shared the view with everyone" : "Made the view private",
			}),
		RequestedMarkViewToolbar: ($, { view, mark }) =>
			$.evolve({ views: (all) => all.map((v) => (v.id === view ? markView(v, mark) : v)), said: "Changed the view’s icon and color" }),
		RequestedEditFieldToolbar: ($, { key }) => $.evolve({ editing: key ?? "", outcome: null }),
		RequestedSaveFieldEditor: ($, { request, field }) =>
			$.evolve({ outcome: pending(request), save: field, remove: null }).run(AnswerField.make({ request })),
		RequestedDeleteFieldEditor: ($, { request, key }) =>
			$.evolve({ outcome: pending(request), save: null, remove: key }).run(AnswerField.make({ request })),
		RequestedCloseFieldEditor: ($) => $.evolve({ editing: null }),
		CompletedAnswerField: ($, { request }) =>
			$.model.outcome?.request !== request
				? $.model
				: $.evolve({
						fields: fieldsAfter($.model.fields, $.model),
						outcome: accepted(request),
						save: null,
						remove: null,
						said: $.model.save !== null ? `Saved the field ${$.model.save.label}` : "Deleted the field",
					}),
	},
	view: (h, model) => {
		const shown = filterItems(deals, model.view.filter, model.fields)
		const field = model.editing === null || model.editing === "" ? null : (model.fields.find((f) => f.key === model.editing) ?? null)
		return Section(h, {
			title: "View toolbar",
			children: [
				ViewToolbar(h, {
					key: "deals",
					props: {
						label: "Deals",
						agentId: "gallery-view-toolbar",
						fields: model.fields,
						view: model.view,
						views: model.views,
						active: model.active,
						layouts: ["table", "list", "board", "calendar", "gallery", "timeline"],
						count: { shown: shown.length, total: deals.length },
						can: ["editFields", "shareViews"],
						locale: "en-US",
					},
					onEmit: {
						RequestedView: ({ view }) => Message.RequestedViewToolbar({ view }),
						RequestedSelectView: ({ view }) => Message.SelectedViewToolbar({ view }),
						RequestedSaveView: (e) => Message.RequestedSaveViewToolbar(e),
						RequestedDeleteView: ({ view }) => Message.RequestedDeleteViewToolbar({ view }),
						RequestedRenameView: (e) => Message.RequestedRenameViewToolbar(e),
						RequestedShareView: (e) => Message.RequestedShareViewToolbar(e),
						RequestedMarkView: (e) => Message.RequestedMarkViewToolbar(e),
						RequestedEditField: ({ key }) => Message.RequestedEditFieldToolbar({ key }),
						RequestedMakeDefault: () => undefined,
					},
				}),
				RecordPreview(h, { records: deals, fields: model.fields, view: model.view, label: "Deals", locale: "en-US" }),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, gallery.note) }).children(model.said !== "" ? model.said : null),
				h.h3.attrs(sx(styles.subhead)).children("Without saved views"),
				ViewToolbar(h, {
					key: "plain",
					props: {
						label: "Pipeline",
						agentId: "gallery-view-toolbar-plain",
						fields: model.fields,
						view: model.plain,
						layouts: ["table", "board", "calendar", "timeline"],
						count: { shown: filterItems(deals, model.plain.filter, model.fields).length, total: deals.length },
						locale: "en-US",
					},
					onEmit: only({
						RequestedView: ({ view }) => Message.RequestedViewPlainToolbar({ view }),
					}),
				}),
				RecordPreview(h, { records: deals, fields: model.fields, view: model.plain, label: "Pipeline", locale: "en-US", columns: 5, limit: 5 }),
				FieldEditor(h, {
					props: {
						open: model.editing !== null,
						field,
						fields: model.fields,
						targets: companyTargets,
						outcome: model.outcome,
						can: ["delete"],
						locale: "en-US",
						agentId: "gallery-view-toolbar-field-editor",
					},
					onEmit: {
						RequestedSaveField: (e) => Message.RequestedSaveFieldEditor(e),
						RequestedDeleteField: (e) => Message.RequestedDeleteFieldEditor(e),
						RequestedClose: () => Message.RequestedCloseFieldEditor(),
					},
				}),
			],
		})
	},
})
