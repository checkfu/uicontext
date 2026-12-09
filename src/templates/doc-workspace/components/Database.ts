import { Command, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { filterItems } from "../../../domain/RecordQuery.ts"
import { type Item, type Property, Value, View } from "../../../domain/Record.ts"
import { accepted, Outcome, pending, refused } from "../../../domain/Outcome.ts"
import { Board } from "../../../Board.ts"
import { Button, ButtonLink } from "../../../Button.ts"
import { Calendar } from "../../../Calendar.ts"
import { DataGrid } from "../../../DataGrid.ts"
import { only } from "../../../Emit.ts"
import { ViewToolbar } from "../../../Filter.ts"
import { FormBuilder } from "../../../FormBuilder.ts"
import { FormView } from "../../../FormView.ts"
import { Gallery } from "../../../Gallery.ts"
import { InlineDatabase } from "../../../InlineDatabase.ts"
import { localeOf, localeSource } from "../../../Locale.ts"
import { RecordChart } from "../../../RecordChart.ts"
import { RecordList } from "../../../RecordList.ts"
import { Timeline } from "../../../Timeline.ts"
import { TimelineScale } from "../../../Timeline.core.ts"
import { dependenciesOf } from "../../../domain/Dependency.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, space, stroke } from "../../../tokens.stylex.ts"
import { FormConfig } from "../../../domain/Record.ts"
import { Collection, type DatabaseSchema, fieldsOf, firstMonth, formConfigOf, schemaOf, shownView, tabsOf, timelineRange, viewsOf, withView } from "../domain/Doc.ts"
import { databaseRoute, DocWorkspaceRoute, formHref } from "../routes.ts"
import { AddRecord, EditCollection, EditRecord, SubmitForm } from "../writes.ts"
import { MOST_IN_PAGE, ROW, stageHeight, viewHeight } from "./DatabaseLazy.ts"

// A database, in a page or on a screen of its own: the inline database's frame with its views as
// tabs, a toolbar that filters, sorts and picks the fields and layout of the view shown, and the
// records laid out as that view says. Each tab keeps its own query, saved on the database for
// everyone, so a change never needs a Save. `readOnly` (a public page) shows the records only: the
// tabs switch for the reader alone, and nothing is edited, added or saved.

const DatabaseMessage = UiSchema.TaggedEnum({
	PickedView: { view: Schema.String },
	ChangedView: { view: View },
	Renamed: { title: Schema.String },
	AddedRecord: {},
	EditedRecord: { item: Schema.String, key: Schema.String, value: Value },
	PickedMonth: { month: Schema.String },
	PickedRange: { from: Schema.String, to: Schema.String },
	PickedScale: { scale: TimelineScale },
	Opened: {},
	SubmittedForm: { request: Schema.String, values: Schema.Record(Schema.String, Value) },
	SettledForm: { request: Schema.String, refusal: Schema.NullOr(Schema.String) },
	ToggledBuilding: {},
	ChangedForm: { form: FormConfig },
})

const DatabaseProps = Schema.Struct({
	/** the database block's id in the page, or the database's own on its screen */
	block: Schema.String,
	/** the database's id */
	collection: Schema.String,
	found: Collection,
	/** now, to open the calendar on this month */
	now: Schema.String,
	/** the records are on their way: the count waits for them */
	loading: Schema.optional(Schema.Boolean),
	/** on a screen of its own: no Open, and the records take the room they need */
	full: Schema.optional(Schema.Boolean),
	/** why nothing can change here, for a reader with no access: "Read-only on the web" */
	readOnly: Schema.optional(Schema.String),
})

const styles = stylex.create({
	body: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0 },
	stage: { minWidth: 0 },
	height: (height: string) => ({ height }),
	formBar: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: space.sm },
	formCard: {
		width: "100%", maxWidth: 620, boxSizing: "border-box", marginInline: "auto", padding: space.xl,
		borderRadius: corner.card, backgroundColor: color.panel, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
	},
})

/** The view as the record views take it: the tab's query, with the schema's column order and widths. */
const recordView = (view: View, schema: DatabaseSchema): View => ({
	...view,
	order: view.order ?? schema.view.order,
	widths: view.widths ?? schema.view.widths,
})


export const Database = Html.component({
	name: "Database",
	props: DatabaseProps,
	/** the tab a read-only reader picked, which isn't saved */
	model: Schema.Struct({
		month: Schema.NullOr(Schema.String),
		view: Schema.NullOr(Schema.String),
		/** the answer to the form's latest response */
		formOutcome: Schema.NullOr(Outcome),
		/** the form's questions are open to edit */
		building: Schema.Boolean,
		/** the days a timeline shows, once the person moved it, and its scale */
		range: Schema.NullOr(Schema.Struct({ from: Schema.String, to: Schema.String })),
		scale: TimelineScale,
	}),
	message: DatabaseMessage,
	reads: { locale: localeSource },
}).make({
	init: () => ({ month: null, view: null, formOutcome: null, building: false, range: null, scale: "day" as const }),
	// a read-only database changes nothing but the tab it shows
	update: {
		PickedView: ($, { view }) => ($.props.readOnly !== undefined ? $.evolve({ view }) : $.run(EditCollection.make({ collection: $.props.collection, view }))),
		ChangedView: ($, { view }) => {
			if ($.props.readOnly !== undefined) return $.model
			const shown = shownView($.props.found)
			return $.run(EditCollection.make({ collection: $.props.collection, views: withView(viewsOf($.props.found), shown.id, view) }))
		},
		Renamed: ($, { title }) => $.props.readOnly !== undefined ? $.model : $.run(EditCollection.make({ collection: $.props.collection, title })),
		AddedRecord: ($) => $.props.readOnly !== undefined ? $.model : $.run(AddRecord.make({ collection: $.props.collection })),
		EditedRecord: ($, { item, key, value }) => $.props.readOnly !== undefined ? $.model : $.run(EditRecord.make({ collection: $.props.collection, item, key, value })),
		PickedMonth: ($, { month }) => $.evolve({ month }),
		PickedRange: ($, { from, to }) => $.evolve({ range: { from, to } }),
		PickedScale: ($, { scale }) => $.evolve({ scale }),
		Opened: ($) => $.run(Router.push(DocWorkspaceRoute, databaseRoute($.props.collection)).pipe(Command.asNoop)),
		SubmittedForm: ($, { request, values }) => $.evolve({ formOutcome: pending(request) }).run(SubmitForm.make({ collection: $.props.collection, view: shownView($.props.found).id, values }).pipe(Command.match({
			onSuccess: () => DatabaseMessage.SettledForm({ request, refusal: null }),
			onFailure: () => DatabaseMessage.SettledForm({ request, refusal: "This form isn’t taking responses right now." }),
		}))),
		SettledForm: ($, { request, refusal }) => $.evolve({ formOutcome: refusal === null ? accepted(request) : refused(request, refusal) }),
		ToggledBuilding: ($) => $.evolve({ building: !$.model.building }),
		ChangedForm: ($, { form }) => {
			if ($.props.readOnly !== undefined) return $.model
			const shown = shownView($.props.found)
			return $.run(EditCollection.make({ collection: $.props.collection, views: withView(viewsOf($.props.found), shown.id, { ...shown.view, form }) }))
		},
	},
	view: (h, model) => {
		const { block, full, readOnly } = h.props
		const found = readOnly !== undefined && model.view !== null ? { ...h.props.found, view: model.view } : h.props.found
		const schema = schemaOf(found)
		const saved = shownView(found)
		const create = readOnly === undefined ? { create: schema.create } : { readOnly }
		const view = recordView(saved.view, schema)
		const fields: ReadonlyArray<Property> = fieldsOf(found)
		const records: ReadonlyArray<Item> = found.items
		const shown = filterItems(records, view.filter, fields).length
		const locale = localeOf(h, undefined) ?? "en-US"
		const key = `${block}:${saved.id}:${view.layout}`
		const label = found.title
		const agentId = `doc-workspace-database:${block}`
		const edit = {
			RequestedEdit: ({ item, key, value }: { readonly item: string; readonly key: string; readonly value: Value }) => DatabaseMessage.EditedRecord({ item, key, value }),
			RequestedCreate: () => DatabaseMessage.AddedRecord(),
			// a column resized or sorted from its header stays with the tab
			RequestedView: ({ view }: { readonly view: View }) => DatabaseMessage.ChangedView({ view }),
		}
		// rows in a page take the room they need; on its own screen the grid scrolls inside the window
		const tall = (rows: number) => stageHeight("table", rows, full === true)!

		const records_ = () => {
			switch (view.layout) {
				case "board": {
					const board = Board(h, {
						key,
						props: { label, agentId, columnWidth: "narrow", records, fields, view, card: schema.card.map((k) => ({ key: k })), ...create, locale },
						onEmit: only(edit),
					})
					// a long board in a page scrolls its columns inside a fixed height, which draws only the cards that show
					return full !== true && viewHeight(found, h.props.now) >= MOST_IN_PAGE ? h.div.attrs(sx(styles.stage, styles.height(`${MOST_IN_PAGE}px`))).children(board) : board
				}
				case "list":
					return h.div.attrs(sx(styles.stage, styles.height(tall(shown)))).children(RecordList(h, {
						key,
						props: { label, agentId, records, fields, view, columns: schema.card.map((k) => ({ key: k })), ...(readOnly === undefined ? { create: schema.create } : {}), rowHeight: ROW, locale },
						onEmit: only(edit),
					}))
				case "calendar":
					return Calendar(h, {
						key,
						props: { label, agentId, records, fields, view, month: model.month ?? firstMonth(records, view, h.props.now), ...create, locale },
						onEmit: only({ ...edit, RequestedMonth: ({ month }) => DatabaseMessage.PickedMonth({ month }) }),
					})
				case "gallery":
					return h.div.attrs(sx(styles.stage, styles.height(stageHeight("gallery", shown, full === true)!))).children(Gallery(h, {
						key,
						props: { label, agentId, records, fields, view, size: "small", ...(readOnly === undefined ? { create: schema.create } : {}), locale },
						onEmit: only({ RequestedCreate: () => DatabaseMessage.AddedRecord() }),
					}))
				case "form": {
					const form = formConfigOf(view, found.title, fields)
					// a reader of a public page fills the form on its own page
					if (readOnly !== undefined) return h.div.attrs(sx(styles.formBar)).children(ButtonLink(h, formHref(h.props.collection, saved.id)).children("Fill in the form"))
					return h.div.attrs(sx(styles.body)).children(
						h.div.attrs(sx(styles.formBar)).children(
							ButtonLink(h, formHref(h.props.collection, saved.id), { emphasis: "ghost", size: "sm" }).children("Open form"),
							Button(h, { emphasis: model.building ? "solid" : "outline", size: "sm" }).attrs({ "aria-pressed": `${model.building}` }).on("click", DatabaseMessage.ToggledBuilding())
								.children(model.building ? "Done" : "Edit questions"),
						),
						model.building
							? h.div.attrs(sx(styles.formCard)).children(FormBuilder(h, { key: `${key}:build`, props: { label: saved.label, fields, form, titleLabel: schema.title }, onEmit: { RequestedForm: ({ form }) => DatabaseMessage.ChangedForm({ form }) } }))
							: FormView(h, {
								key,
								props: { label: saved.label, agentId, records, fields, view: { ...view, form }, outcome: model.formOutcome, locale },
								onEmit: only({ RequestedSubmit: ({ request, values }) => DatabaseMessage.SubmittedForm({ request, values }) }),
							}),
					)
				}
				case "timeline": {
					const range = model.range ?? timelineRange(records, view, h.props.now)
					const dependencies = schema.dependencies === undefined ? [] : dependenciesOf(records, schema.dependencies.field)
					return h.div.attrs(sx(styles.stage, styles.height(stageHeight("timeline", shown, full === true)!))).children(Timeline(h, {
						key,
						props: { label, agentId, records, fields, view, from: range.from, to: range.to, scale: model.scale, today: h.props.now.slice(0, 10), dependencies, bar: ["owner"], ...(readOnly === undefined ? {} : { readOnly }), locale },
						onEmit: only({
							RequestedEdit: edit.RequestedEdit,
							RequestedRange: ({ from, to }) => DatabaseMessage.PickedRange({ from, to }),
							RequestedScale: ({ scale }) => DatabaseMessage.PickedScale({ scale }),
						}),
					}))
				}
				case "chart":
					return RecordChart(h, {
						key,
						props: { label: `${label} · ${saved.label}`, properties: fields, items: filterItems(records, view.filter, fields), ...(view.chart === undefined ? {} : { config: view.chart }), loading: h.props.loading === true, height: full === true ? 360 : 240 },
						onEmit: only({ RequestedConfig: ({ config }) => DatabaseMessage.ChangedView({ view: { ...view, chart: config } }) }),
					})
				default:
					return h.div.attrs(sx(styles.stage, styles.height(tall(shown)))).children(DataGrid(h, {
						key,
						props: { label, agentId, records, fields, view, title: { label: schema.title, width: 260, editable: readOnly === undefined }, selectable: false, resizable: readOnly === undefined, rowHeight: ROW, ...create, calculate: readOnly === undefined, locale },
						onEmit: only(edit),
					}))
			}
		}

		return InlineDatabase(h, {
			key: block,
			props: {
				block, title: found.title, views: tabsOf(viewsOf(found)), view: saved.id, create: schema.create,
				...(found.source === undefined ? {} : { linked: found.source.title }),
				...(h.props.loading === true ? { loading: true } : {}), ...(full === true || readOnly !== undefined ? { openable: false } : {}), ...(readOnly === undefined ? {} : { can: [] }),
			},
			onEmit: only({
				RequestedView: ({ view }) => DatabaseMessage.PickedView({ view }),
				RequestedTitle: ({ title }) => DatabaseMessage.Renamed({ title }),
				RequestedCreate: () => DatabaseMessage.AddedRecord(),
				RequestedOpen: () => DatabaseMessage.Opened(),
			}),
			slots: {
				view: h.div.attrs(sx(styles.body)).children(
					readOnly === undefined && ViewToolbar(h, {
						key: `${block}:${saved.id}:toolbar`,
						props: {
							label,
							agentId: `${agentId}:view`,
							fields,
							view,
							layouts: ["table", "board", "list", "calendar", "gallery", "timeline", "chart", "form"],
							count: h.props.loading === true ? undefined : { shown, total: records.length, noun: { one: schema.title.toLowerCase(), other: `${schema.title.toLowerCase()}s` } },
							display: true,
							locale,
						},
						onEmit: only({ RequestedView: ({ view }) => DatabaseMessage.ChangedView({ view }) }),
					}),
					records_(),
				),
			},
		})
	},
})
