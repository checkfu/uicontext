import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { Toggle } from "../../../../Toggle.ts"
import { Dialog, DialogBody } from "../../../../Dialog.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { type Item, Property, type SavedView, Value, View } from "../../../../domain/Record.ts"
import { FormField, Input } from "../../../../FormControls.ts"
import { Board } from "../../../../Board.ts"
import { Calendar } from "../../../../Calendar.ts"
import { FieldEditor } from "../../../../FieldEditor.ts"
import { filterItems, ViewToolbar } from "../../../../Filter.ts"
import { FormView } from "../../../../FormView.ts"
import { RecordList } from "../../../../RecordList.ts"
import { Edit } from "../../../../Property.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { DataGrid } from "../../../../DataGrid.ts"
import { sx } from "../../../../Sx.ts"
import { Toaster } from "../../../../Toast.ts"
import { color, corner, space, stroke } from "../../../../tokens.stylex.ts"
import { frame, PageBar, FrameIcon } from "../../../../AppFrame.ts"
import { FieldsTag, noun, RecordsTag, shortcuts, TableName, ViewsTag } from "../../domain/Base.ts"
import { ListFields } from "../../queries/ListFields.ts"
import { ListRecords } from "../../queries/ListRecords.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { recordRoute, SIDEBAR, tableHref, TablesRoute, viewRoute } from "../../routes.ts"
import { Base, BaseLive } from "../../services/Base.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/tables/:table` and `/tables/:table/views/:view`: one table through one saved view. The View
// Toolbar holds the saved views, the layout switcher (table, board, list, calendar, form), Sort,
// Group, Fields and the filter chips; whichever record view the layout names draws the same records
// below it. Every write is a Command here: the record views show a change at once and settle from
// its outcome, so a refusal from the backend (Won needs a contract) puts the old value back and
// posts a toast.

export const TablePageMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	SearchedRecords: { query: Schema.String },
	RequestedView: { view: View },
	SelectedView: { view: Schema.String },
	RequestedSaveView: { view: Schema.NullOr(Schema.String), label: Schema.String, config: View, request: Schema.optional(Schema.String) },
	RequestedDeleteView: { view: Schema.String },
	RequestedEditField: { key: Schema.NullOr(Schema.String) },
	RequestedSaveField: { request: Schema.String, field: Property },
	RequestedDeleteField: { request: Schema.String, key: Schema.String },
	ClosedFieldEditor: {},
	RequestedEdit: Edit.fields,
	RequestedAction: { action: Schema.String, items: Schema.Array(Schema.String) },
	RequestedOpen: { item: Schema.String },
	RequestedCreate: { group: Schema.optional(Schema.String) },
	RequestedSubmit: { request: Schema.String, values: Schema.Record(Schema.String, Schema.Unknown) },
	ChoseMonth: { month: Schema.String },
	ClosedDialog: {},
	DraftedTitle: { title: Schema.String },
	SubmittedCreate: {},
	ClickedAssistant: {},
	SucceededUpdateRecord: { request: Schema.String },
	FailedUpdateRecord: { request: Schema.String, reason: Schema.String },
	SucceededCreateRecord: { id: Schema.String },
	SucceededSubmitForm: { request: Schema.String },
	SucceededDeleteRecords: {},
	SucceededSaveView: { id: Schema.String },
	SucceededDeleteView: { id: Schema.String },
	SucceededSaveField: { request: Schema.String },
})
type TablePageMessage = typeof TablePageMessage.Type

export const TablePageEvents = UiSchema.TaggedEnum({ RequestedToggleAssistant: {} })

const settle = (outcomes: ReadonlyArray<Outcome>, outcome: Outcome) => [...outcomes.filter((o) => o.request !== outcome.request).slice(-40), outcome]

/** Asks again for what the page shows, after a load failed. */
const ReloadTable = Command.make("tables/ReloadTable", { args: { table: TableName } }, ({ table }) =>
	Effect.as(Effect.all([ListRecords.invalidate({ table }), ListFields.invalidate({ table }), ListViews.invalidate({ table })]), Component.noop))

export class UpdateRecord extends Command.Service<UpdateRecord>()("tables/UpdateRecord", {
	args: { table: TableName, request: Schema.String, id: Schema.String, key: Schema.String, value: Value },
	success: TablePageMessage,
	mode: "queue",
	invalidates: () => [RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, request, id, key, value }) =>
		base.update(table, { id, key, value }).pipe(Effect.match({
			onSuccess: () => TablePageMessage.SucceededUpdateRecord({ request }),
			onFailure: (error) => TablePageMessage.FailedUpdateRecord({ request, reason: error._tag === "RecordRefused" ? error.reason : "This record no longer exists." }),
		}))))
}

export class CreateRecord extends Command.Service<CreateRecord>()("tables/CreateRecord", {
	args: { table: TableName, title: Schema.String, values: Schema.Record(Schema.String, Value) },
	success: TablePageMessage,
	invalidates: () => [RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, title, values }) =>
		Effect.map(base.create(table, { title, values }), ({ id }) => TablePageMessage.SucceededCreateRecord({ id }))))
}

export class SubmitForm extends Command.Service<SubmitForm>()("tables/SubmitForm", {
	args: { table: TableName, request: Schema.String, values: Schema.Record(Schema.String, Schema.Unknown) },
	success: TablePageMessage,
	invalidates: () => [RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, request, values }) => {
		const { title, ...rest } = values
		return Effect.as(base.create(table, { title: typeof title === "string" ? title : "", values: rest }), TablePageMessage.SucceededSubmitForm({ request }))
	}))
}

export class DeleteRecords extends Command.Service<DeleteRecords>()("tables/DeleteRecords", {
	args: { table: TableName, ids: Schema.Array(Schema.String) },
	success: TablePageMessage,
	invalidates: () => [RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, ids }) => Effect.as(base.remove(table, ids), TablePageMessage.SucceededDeleteRecords())))
}

export class SaveView extends Command.Service<SaveView>()("tables/SaveView", {
	args: { table: TableName, id: Schema.NullOr(Schema.String), label: Schema.String, view: View },
	success: TablePageMessage,
	invalidates: () => [ViewsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, ...draft }) =>
		Effect.map(base.saveView(table, draft), ({ id }) => TablePageMessage.SucceededSaveView({ id }))))
}

export class DeleteView extends Command.Service<DeleteView>()("tables/DeleteView", {
	args: { table: TableName, id: Schema.String },
	success: TablePageMessage,
	invalidates: () => [ViewsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, id }) => Effect.as(base.deleteView(table, id), TablePageMessage.SucceededDeleteView({ id }))))
}

export class SaveField extends Command.Service<SaveField>()("tables/SaveField", {
	args: { table: TableName, request: Schema.String, field: Property },
	success: TablePageMessage,
	invalidates: () => [FieldsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, request, field }) => Effect.as(base.saveField(table, field), TablePageMessage.SucceededSaveField({ request }))))
}

export class DeleteField extends Command.Service<DeleteField>()("tables/DeleteField", {
	args: { table: TableName, request: Schema.String, key: Schema.String },
	success: TablePageMessage,
	invalidates: () => [FieldsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, request, key }) => Effect.as(base.deleteField(table, key), TablePageMessage.SucceededSaveField({ request }))))
}

const stacked = "@container (max-width: 640px)"
const styles = stylex.create({
	search: { width: "14rem", maxWidth: "30vw", display: { default: "block", "@container (max-width: 860px)": "none" } },
	bar: { paddingInline: { default: space.xl, [stacked]: space.lg }, paddingTop: space.md, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	stage: { position: "relative", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflow: "hidden" },
	scroll: { overflowY: "auto", overscrollBehavior: "contain" },
	loading: { padding: space.xl },
	form: { paddingBlock: space.xl, paddingInline: space.lg, backgroundColor: color.app },
	formCard: { width: "100%", maxWidth: 620, boxSizing: "border-box", marginInline: "auto", borderRadius: corner.card, backgroundColor: color.panel, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	label: { display: { default: "inline", [stacked]: "none" } },
})

const listColumns = {
	Companies: [{ key: "stage" }, { key: "industry" }, { key: "health" }, { key: "owner", compact: true }],
	Contacts: [{ key: "company" }, { key: "role" }, { key: "engagement" }, { key: "owner", compact: true }],
} as const
const cards = {
	Companies: [{ key: "arr" }, { key: "health" }, { key: "industry" }, { key: "renewal" }, { key: "owner", compact: true }],
	Contacts: [{ key: "company" }, { key: "role" }, { key: "engagement" }, { key: "owner", compact: true }],
} as const
const actions = [{ id: "delete", label: "Delete", tone: "danger", consequential: true }] as const

const TablePageProps = Schema.Struct({
	table: TableName,
	/** the saved view the route names; null for the table's first */
	view: Schema.NullOr(Schema.String),
	assistantOpen: Schema.Boolean,
	/** the app's clock, for the calendar's Today */
	now: Schema.String,
})
type TablePageProps = typeof TablePageProps.Type

const TablePageModel = Schema.Struct({
	/** the view as changed in the toolbar and not saved yet, and the saved view it was changed from */
	config: Schema.NullOr(Schema.Struct({ view: Schema.NullOr(Schema.String), value: View })),
	query: Schema.String,
	month: Schema.NullOr(Schema.String),
	outcomes: Schema.Array(Outcome),
	/** the field in the editor: its key, "" for a new one, null when closed */
	editingField: Schema.NullOr(Schema.String),
	fieldOutcome: Schema.NullOr(Outcome),
	formOutcome: Schema.NullOr(Outcome),
	/** the New record dialog: the group it was asked from, or null when closed */
	creating: Schema.NullOr(Schema.Struct({ group: Schema.optional(Schema.String) })),
	draft: Schema.String,
})
type TablePageModel = typeof TablePageModel.Type

const savedView = (views: ReadonlyArray<SavedView>, id: string | null) => (id === null ? views[0] : views.find((v) => v.id === id))
const draftOf = (model: TablePageModel, props: TablePageProps) => (model.config !== null && model.config.view === props.view ? model.config.value : undefined)
const push = (route: TablesRoute) => Router.push(TablesRoute, route).pipe(Command.asNoop)

const TablePageAgent = Agent.contract({
	component: "TablePage",
	message: TablePageMessage,
	id: (props: TablePageProps) => `tables-page:${props.table}`,
	label: (_model: TablePageModel, props) => `${props.table} table`,
	snapshot: {
		schema: Schema.Struct({ table: Schema.String, view: Schema.NullOr(Schema.String), search: Schema.String }),
		from: (model, props) => ({ table: props.table, view: props.view, search: model.query }),
	},
	actions: {
		RequestedEdit: { description: "Change one field of one record" },
		SearchedRecords: { description: "Search the table's records by title" },
		SelectedView: { description: "Show a saved view by its id" },
		RequestedOpen: { description: "Open a record's page by its id" },
	},
})

export const TablePageNoDeps = Html.component({
	name: "TablePage",
	props: TablePageProps,
	model: TablePageModel,
	message: TablePageMessage,
	events: TablePageEvents,
	reads: { locale: localeSource },
	queries: {
		records: { query: ListRecords, args: ({ props }) => ({ table: props.table }) },
		fields: { query: ListFields, args: ({ props }) => ({ table: props.table }) },
		views: { query: ListViews, args: ({ props }) => ({ table: props.table }) },
		/** the other table's fields, for a new relation's rollup */
		otherFields: { query: ListFields, args: ({ props }) => ({ table: props.table === "Companies" ? "Contacts" as const : "Companies" as const }) },
	},
	restore: (model) => ({ ...model, creating: null, outcomes: [], editingField: null, fieldOutcome: null, formOutcome: null }),
}).make({
	init: () => ({ config: null, query: "", month: null, outcomes: [], editingField: null, fieldOutcome: null, formOutcome: null, creating: null, draft: "" }),
	subscriptions: ($) => [TablePageAgent($)],
	update: {
		SearchedRecords: ($, { query }) => $.evolve({ query }),
		RequestedView: ($, { view }) => $.evolve({ config: { view: $.props.view, value: view } }),
		SelectedView: ($, { view }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => [])
			return views.some((v) => v.id === view) ? $.evolve({ formOutcome: null }).run(push(viewRoute($.props.table, view, views[0]?.id))) : $.model
		},
		RequestedSaveView: ($, { view, label, config }) =>
			$.run(SaveView.make({ table: $.props.table, id: view, label, view: config }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededSaveView: ($, { id }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => [])
			const showing = savedView(views, $.props.view)?.id
			const cleared = $.evolve({ config: null })
			return id === showing ? cleared : cleared.run(push(viewRoute($.props.table, id, views[0]?.id)))
		},
		RequestedDeleteView: ($, { view }) => $.run(DeleteView.make({ table: $.props.table, id: view }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededDeleteView: ($, { id }) =>
			id === $.props.view ? $.run(push(TablesRoute.Table({ params: { table: $.props.table.toLowerCase() } }))) : $.model,
		RequestedEditField: ($, { key }) => $.evolve({ editingField: key ?? "", fieldOutcome: null }),
		RequestedSaveField: ($, { request, field }) =>
			$.evolve({ fieldOutcome: pending(request) }).run(SaveField.make({ table: $.props.table, request, field }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedDeleteField: ($, { request, key }) =>
			$.evolve({ fieldOutcome: pending(request) }).run(DeleteField.make({ table: $.props.table, request, key }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededSaveField: ($, { request }) => $.evolve({ fieldOutcome: accepted(request) }),
		ClosedFieldEditor: ($) => $.evolve({ editingField: null }),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => settle(o, pending(request)) })
				.run(UpdateRecord.make({ table: $.props.table, request, id: item, key, value }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededUpdateRecord: ($, { request }) => $.evolve({ outcomes: (o) => settle(o, accepted(request)) }),
		FailedUpdateRecord: ($, { request, reason }) => $.evolve({ outcomes: (o) => settle(o, refused(request, reason)) }),
		RequestedAction: ($, { action, items }) =>
			action === "delete" ? $.run(DeleteRecords.make({ table: $.props.table, ids: items }).pipe(Command.afterRefetch("3 seconds"))) : $.model,
		SucceededDeleteRecords: ($) => $.model,
		RequestedOpen: ($, { item }) => $.run(push(recordRoute($.props.table, item))),
		RequestedCreate: ($, { group }) => $.evolve({ creating: group === undefined ? {} : { group }, draft: "" }),
		RequestedSubmit: ($, { request, values }) =>
			$.evolve({ formOutcome: pending(request) }).run(SubmitForm.make({ table: $.props.table, request, values }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededSubmitForm: ($, { request }) => $.evolve({ formOutcome: accepted(request) }),
		ChoseMonth: ($, { month }) => $.evolve({ month }),
		ClosedDialog: ($) => $.evolve({ creating: null }),
		DraftedTitle: ($, { title }) => $.evolve({ draft: title }),
		SubmittedCreate: ($) => {
			const { draft, creating } = $.model
			const title = draft.trim()
			if (creating === null || title === "") return $.model
			const view = draftOf($.model, $.props) ?? savedView(AsyncResult.getOrElse($.queries.views, () => []), $.props.view)?.view
			const group = creating.group !== undefined && view?.groupBy != null ? { [view.groupBy]: creating.group } : {}
			const values = $.props.table === "Companies" ? { stage: "lead", ...group } : group
			return $.run(CreateRecord.make({ table: $.props.table, title, values }).pipe(Command.afterRefetch("3 seconds")))
		},
		SucceededCreateRecord: ($) => $.evolve({ creating: null, draft: "", query: "" }),
		ClickedAssistant: ($) => $.emit(TablePageEvents.RequestedToggleAssistant()),
		ClickedRetry: ($) => $.run(ReloadTable.make({ table: $.props.table })),
	},
	view: (h, model) => {
		const { table } = h.props
		const { query, outcomes, creating, draft } = model
		const month = model.month ?? h.props.now.slice(0, 7)
		const all: ReadonlyArray<Item> = AsyncResult.getOrElse(h.queries.records, () => [])
		const fields = AsyncResult.getOrElse(h.queries.fields, () => [])
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const saved = savedView(views, h.props.view)
		const view = draftOf(model, h.props) ?? saved?.view
		const loaded = AsyncResult.all({ records: h.queries.records, fields: h.queries.fields, views: h.queries.views })
		const needle = query.trim().toLowerCase()
		const records = needle === "" ? all : all.filter((r) => r.title.toLowerCase().includes(needle))
		const one = noun[table][0]
		const editing = model.editingField === null || model.editingField === "" ? null : (fields.find((f) => f.key === model.editingField) ?? null)
		const common = {
			RequestedEdit: (e: Edit) => TablePageMessage.RequestedEdit(e),
			RequestedOpen: ({ item }: { readonly item: string }) => TablePageMessage.RequestedOpen({ item }),
			RequestedCreate: ({ group }: { readonly group?: string | undefined }) => TablePageMessage.RequestedCreate(group === undefined ? {} : { group }),
			RequestedAction: ({ action, items }: { readonly action: string; readonly items: ReadonlyArray<string> }) => TablePageMessage.RequestedAction({ action, items }),
			RequestedReorder: () => undefined,
			RequestedView: ({ view }: { readonly view: View }) => TablePageMessage.RequestedView({ view }),
			Selected: () => undefined,
		}
		const key = `${table}:${saved?.id ?? "unsaved"}:${view?.layout ?? "none"}`
		const agentId = `tables:${key}`
		const recordView = () => QueryView(h, loaded, {
			label: `Loading ${noun[table][1]}`,
			fill: true,
			loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: `Loading ${noun[table][1]}`, shape: "rows", count: 9 })),
			copy: { Unreachable: `Couldn’t load ${noun[table][1]}.` },
			retry: TablePageMessage.ClickedRetry(),
			ready: () => readyView(),
		})
		const readyView = () => {
			if (view === undefined) return EmptyState(h, { title: "This view doesn’t exist", hint: "It may have been deleted. Pick another view above." })
			switch (view.layout) {
				case "board":
					return Board(h, { key, props: { label: table, agentId, records, fields, view, shortcuts: shortcuts[table], outcomes, actions,
						card: cards[table], create: `New ${one}` }, onEmit: common })
				case "list":
					return RecordList(h, { key, props: { label: table, agentId, records, fields, view, shortcuts: shortcuts[table], outcomes, actions,
						columns: listColumns[table], create: `New ${one}`,
						empty: { title: `No ${noun[table][1]} match this view`, hint: "Change the filter or clear the search." } }, onEmit: common })
				case "calendar":
					return h.div.attrs(sx(styles.stage)).children(
						Calendar(h, { key, props: { label: table, agentId, records, fields, view, month, locale: localeOf(h, undefined) ?? "en-US" },
							onEmit: { ...common, RequestedMonth: ({ month }) => TablePageMessage.ChoseMonth({ month }) } }),
					)
				case "form":
					return h.div.attrs(sx(styles.stage, styles.scroll, styles.form)).children(h.div.attrs(sx(styles.formCard)).children(
						FormView(h, { key, props: { label: `New ${one}`, agentId, records, fields, view, outcome: model.formOutcome, locale: localeOf(h, undefined) ?? "en-US" },
							onEmit: { ...common, RequestedSubmit: ({ request, values }) => TablePageMessage.RequestedSubmit({ request, values }) } }),
					))
				default:
					return DataGrid(h, { key, props: { label: table, agentId, records, fields, view, shortcuts: shortcuts[table], outcomes, actions,
						title: { label: table === "Companies" ? "Company" : "Name", width: 200, editable: true },
						create: `New ${one}`, openable: true, resizable: true, hideable: true, addColumn: "Add a field", rowHeight: 36,
						columnActions: [{ id: "edit", label: "Edit field" }] },
					onEmit: only({ ...common,
						RequestedAddColumn: () => TablePageMessage.RequestedEditField({ key: null }),
						RequestedColumnAction: ({ key }) => TablePageMessage.RequestedEditField({ key }) }) })
			}
		}
		// the record view keeps one parent element whatever the layout, and whether the assistant is open
		const framed = view?.layout === "calendar" || view?.layout === "form" ? recordView() : h.div.attrs(sx(styles.stage)).children(recordView())
		return h.div.attrs(sx(frame.page)).children(Toaster(h, { style: frame.page, children: [h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR,
				trail: [{ label: "Customer CRM", href: TablesRoute.print(TablesRoute.Home()) }, { label: table, href: tableHref(table) }, { label: saved?.label ?? "View" }],
				actions: [
					h.div.attrs(sx(styles.search)).children(Input(h, { style: frame.control }).attrs({ type: "search", "aria-label": `Search ${noun[table][1]}`,
						placeholder: `Search ${noun[table][1]}…` }).value(query).on("input", ({ value }) => TablePageMessage.SearchedRecords({ query: value }))),
					Toggle(h, { pressed: h.props.assistantOpen, size: "sm" }).attrs({ "aria-label": "Assistant" }).on("click", TablePageMessage.ClickedAssistant())
						.children(FrameIcon(h, "chat"), h.span.attrs(sx(styles.label)).children("Assistant")),
					Button(h, { size: "sm", tone: "primary" }).attrs({ "aria-label": `New ${one}` }).on("click", TablePageMessage.RequestedCreate({}))
						.children(FrameIcon(h, "plus"), h.span.attrs(sx(styles.label)).children(`New ${one}`)),
				],
			}),
			view !== undefined && h.div.attrs(sx(styles.bar)).children(ViewToolbar(h, {
				key: table,
				props: { label: table, agentId: `tables-view:${table}`, fields, view, views, active: saved?.id ?? null, layouts: ["table", "board", "list", "calendar", "form"],
					count: { shown: filterItems(records, view.filter, fields).length, total: all.length, noun: { one, other: noun[table][1] } }, can: ["editFields"], locale: localeOf(h, undefined) ?? "en-US" },
				onEmit: only({
					RequestedView: ({ view }) => TablePageMessage.RequestedView({ view }),
					RequestedSelectView: ({ view }) => TablePageMessage.SelectedView({ view }),
					RequestedSaveView: (e) => TablePageMessage.RequestedSaveView(e),
					RequestedDeleteView: ({ view }) => TablePageMessage.RequestedDeleteView({ view }),
					// a rename saves the view under its new name, as it was saved
					RequestedRenameView: ({ view: id, label }) => {
						const renamed = views.find((v) => v.id === id)
						return renamed === undefined ? undefined : TablePageMessage.RequestedSaveView({ view: id, label, config: renamed.view })
					},
					RequestedEditField: ({ key }) => TablePageMessage.RequestedEditField({ key }),
				}),
			})),
			framed,
			FieldEditor(h, {
				props: { open: model.editingField !== null, agentId: `tables-field-editor:${table}`, field: editing, fields, outcome: model.fieldOutcome, can: ["delete"], locale: localeOf(h, undefined) ?? "en-US",
					targets: TableName.literals.map((name) => ({ value: name, label: name, fields: name === table ? fields : AsyncResult.getOrElse(h.queries.otherFields, () => []) })) },
				onEmit: {
					RequestedSaveField: (e) => TablePageMessage.RequestedSaveField(e),
					RequestedDeleteField: (e) => TablePageMessage.RequestedDeleteField(e),
					RequestedClose: () => TablePageMessage.ClosedFieldEditor(),
				},
			}),
			Dialog(h, { open: creating !== null, title: `New ${one}`, onSubmit: TablePageMessage.SubmittedCreate(), size: "sm", onOpenChange: () => TablePageMessage.ClosedDialog(), children: [
				DialogBody(h, [FormField(h, { id: "new-record-name", label: table === "Companies" ? "Company name" : "Full name" }, (attrs) =>
						Input(h).attrs({ ...attrs, required: "", autofocus: "" }).value(draft).on("input", ({ value }) => TablePageMessage.DraftedTitle({ title: value })))]),
			], footer: [Button(h).attr("type", "button").on("click", TablePageMessage.ClosedDialog()).children("Cancel"),
						Button(h, { tone: "primary" }).attr("type", "submit").children(`Create ${one}`)] }),
		)] }))
	},
})

/** The page with its queries and Commands, over the root's `Base`. */
export const TablePage = TablePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListRecords.layer, ListFields.layer, ListViews.layer, UpdateRecord.layer, CreateRecord.layer, SubmitForm.layer,
		DeleteRecords.layer, SaveView.layer, DeleteView.layer, SaveField.layer, DeleteField.layer).pipe(Layer.provide(BaseLive)),
))
