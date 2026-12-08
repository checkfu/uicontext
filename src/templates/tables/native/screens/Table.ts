import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Property, Value, View } from "../../../../domain/Record.ts"
import { filterItems } from "../../../../domain/RecordQuery.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { Board } from "../../../../native/Board.ts"
import { Calendar } from "../../../../native/Calendar.ts"
import { sampleNow } from "../../../shared/clock.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { FieldEditor } from "../../../../native/FieldEditor.ts"
import { FormView } from "../../../../native/FormView.ts"
import { RecordList } from "../../../../native/RecordList.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { ViewToolbar } from "../../../../native/ViewToolbar.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { listColumns, noun, TableName } from "../../domain/Base.ts"
import { ListFields } from "../../queries/ListFields.ts"
import { ListRecords } from "../../queries/ListRecords.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { recordRoute, TablesRoute, viewRoute } from "../../routes.ts"
import { ReloadTables } from "../../queries/ReloadTables.ts"
import { CreateRecord, DeleteField, DeleteView, EditRecord, RemoveRecords, responseRecord, SaveField, SaveView } from "../../writes.ts"

// A table on a phone: its saved views in a toolbar, and the view's records as a list, filtered, sorted
// and grouped as the view says, and narrowed by a search. Only the rows on screen are drawn. The
// toolbar changes the view and saves it, or saves it as a new one; Display edits the table's fields.
// A tap opens the record over the list; a stage or an owner changes from its chip, and a long press
// picks rows to change or delete together.
// A form view asks for a new record, one question at a time down the screen.

const TableMessage = UiSchema.TaggedEnum({
	PickedMonth: { month: Schema.String },
	PressedRetry: {},
	PickedView: { view: Schema.String },
	ChangedView: { view: View },
	RequestedSaveView: { view: Schema.NullOr(Schema.String), label: Schema.String, config: View },
	SavedView: { id: Schema.String },
	RequestedDeleteView: { view: Schema.String },
	DeletedView: { id: Schema.String },
	RequestedEditField: { key: Schema.NullOr(Schema.String) },
	RequestedSaveField: { request: Schema.String, field: Property },
	RequestedDeleteField: { request: Schema.String, key: Schema.String },
	SettledField: { request: Schema.String },
	ClosedFieldEditor: {},
	PressedRecord: { id: Schema.String },
	RequestedEdit: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	SucceededEdit: { request: Schema.String },
	FailedEdit: { request: Schema.String, reason: Schema.String },
	TypedSearch: { query: Schema.String },
	RequestedAction: { action: Schema.String, items: Schema.Array(Schema.String) },
	CanceledDelete: {},
	ConfirmedDelete: {},
	Deleted: { count: Schema.Number },
	RequestedSubmit: { request: Schema.String, values: Schema.Record(Schema.String, Value) },
	SucceededSubmit: { request: Schema.String },
})

const actions = [{ id: "delete", label: "Delete", tone: "danger", consequential: true }] as const

// what a board's card shows, as in the browser
const cards = {
	Companies: [{ key: "arr" }, { key: "health" }, { key: "industry" }, { key: "owner", iconOnly: true }],
	Contacts: [{ key: "company" }, { key: "role" }, { key: "owner", iconOnly: true }],
} as const

const TableProps = Schema.Struct({
	table: TableName,
	/** the saved view's id; null for the table's first */
	view: Schema.NullOr(Schema.String),
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	// the views' tabs over the rows, both at the list's reading measure on a tablet
	measure: { flex: 1, minHeight: 0, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	list: { flex: 1, minHeight: 0 },
	form: { padding: t.space.xl, paddingBottom: t.space.xxl },
	search: { paddingHorizontal: t.space.md, paddingTop: t.space.md, paddingBottom: t.space.sm },
} as const))

export const TableScreen = Native.component({
	name: "TableScreen",
	props: TableProps,
	model: Schema.Struct({
		outcomes: Schema.Array(Outcome),
		query: Schema.String,
		/** the records a Delete asks about, until it's confirmed or canceled */
		deleting: Schema.Array(Schema.String),
		/** the answer to the form's latest response */
		formOutcome: Schema.NullOr(Outcome),
		/** the view as changed here, not saved yet, and the saved view it started from */
		draft: Schema.NullOr(Schema.Struct({ view: Schema.NullOr(Schema.String), value: View })),
		/** the field being edited: its key, "" for a new one; null while the editor is closed */
		editingField: Schema.NullOr(Schema.String),
		fieldOutcome: Schema.NullOr(Outcome),
		/** the month a calendar view shows; the app's month until one is picked */
		month: Schema.NullOr(Schema.String),
	}),
	message: TableMessage,
	reads: { theme: themeSource },
	queries: {
		records: { query: ListRecords, args: ({ props }) => ({ table: props.table }) },
		fields: { query: ListFields, args: ({ props }) => ({ table: props.table }) },
		views: { query: ListViews, args: ({ props }) => ({ table: props.table }) },
		/** the other table's fields, for a new relation's rollup */
		otherFields: { query: ListFields, args: ({ props }) => ({ table: props.table === "Companies" ? "Contacts" as const : "Companies" as const }) },
	},
}).make({
	init: () => ({ outcomes: [], query: "", deleting: [], formOutcome: null, draft: null, editingField: null, fieldOutcome: null, month: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadTables.make()),
		PickedMonth: ($, { month }) => $.evolve({ month }),
		PickedView: ($, { view }) => {
			const first = AsyncResult.getOrElse($.queries.views, () => [])[0]?.id
			return $.run(Router.replace(TablesRoute, viewRoute($.props.table, view, first)).pipe(Command.asNoop))
		},
		ChangedView: ($, { view }) => $.evolve({ draft: { view: $.props.view, value: view } }),
		RequestedSaveView: ($, { view, label, config }) =>
			$.run(SaveView.make({ table: $.props.table, id: view, label, view: config }).pipe(Command.map(({ id }) => TableMessage.SavedView({ id })))),
		// a new view opens; the shown one, saved, drops its changes
		SavedView: ($, { id }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => [])
			const showing = (views.find((v) => v.id === $.props.view) ?? views[0])?.id
			const cleared = $.evolve({ draft: null })
			return id === showing ? cleared : cleared.run(Router.replace(TablesRoute, viewRoute($.props.table, id, views[0]?.id)).pipe(Command.asNoop))
		},
		RequestedDeleteView: ($, { view }) =>
			$.run(DeleteView.make({ table: $.props.table, id: view }).pipe(Command.map(() => TableMessage.DeletedView({ id: view })))),
		// the shown view gone, the first one shows
		DeletedView: ($, { id }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => [])
			const showing = (views.find((v) => v.id === $.props.view) ?? views[0])?.id
			return id === showing
				? $.evolve({ draft: null }).run(Router.replace(TablesRoute, TablesRoute.Table({ params: { table: $.props.table.toLowerCase() } })).pipe(Command.asNoop))
				: $.model
		},
		RequestedEditField: ($, { key }) => $.evolve({ editingField: key ?? "", fieldOutcome: null }),
		RequestedSaveField: ($, { request, field }) =>
			$.evolve({ fieldOutcome: pending(request) }).run(SaveField.make({ table: $.props.table, field }).pipe(Command.map(() => TableMessage.SettledField({ request })))),
		RequestedDeleteField: ($, { request, key }) =>
			$.evolve({ fieldOutcome: pending(request) }).run(DeleteField.make({ table: $.props.table, key }).pipe(Command.map(() => TableMessage.SettledField({ request })))),
		SettledField: ($, { request }) => $.evolve({ fieldOutcome: accepted(request) }),
		ClosedFieldEditor: ($) => $.evolve({ editingField: null }),
		PressedRecord: ($, { id }) => $.run(Router.push(TablesRoute, recordRoute($.props.table, id)).pipe(Command.asNoop)),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(
				EditRecord.make({ table: $.props.table, id: item, key, value }).pipe(Command.match({
					onSuccess: () => TableMessage.SucceededEdit({ request }),
					onFailure: (e) => TableMessage.FailedEdit({ request, reason: e._tag === "RecordRefused" ? e.reason : "This record no longer exists." }),
				})),
			),
		TypedSearch: ($, { query }) => $.evolve({ query }),
		RequestedAction: ($, { action, items }) => (action === "delete" && items.length > 0 ? $.evolve({ deleting: items }) : $.model),
		CanceledDelete: ($) => $.evolve({ deleting: [] }),
		ConfirmedDelete: ($) => {
			const ids = $.model.deleting
			return $.evolve({ deleting: [] }).run(RemoveRecords.make({ table: $.props.table, ids }).pipe(Command.map(() => TableMessage.Deleted({ count: ids.length }))))
		},
		Deleted: ($, { count }) => {
			const [one, many] = noun[$.props.table]
			return $.send(ToastProvider, showToast({ id: `deleted:${count}`, title: `Deleted ${count === 1 ? `1 ${one}` : `${count} ${many}`}`, variant: "neutral" }))
		},
		RequestedSubmit: ($, { request, values }) =>
			$.evolve({ formOutcome: pending(request) }).run(CreateRecord.make(responseRecord($.props.table, values)).pipe(Command.map(() => TableMessage.SucceededSubmit({ request })))),
		SucceededSubmit: ($, { request }) => $.evolve({ formOutcome: accepted(request) }),
		SucceededEdit: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		// the chip goes back to the old value; the toast says why
		FailedEdit: ($, { request, reason }) =>
			$.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] })
				.send(ToastProvider, showToast({ id: `edit:${request}`, title: reason, variant: "danger" })),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { table } = h.props
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const saved = views.find((v) => v.id === h.props.view) ?? views[0]
		const draft = model.draft !== null && model.draft.view === h.props.view ? model.draft.value : undefined
		const view = draft ?? saved?.view
		const fields = AsyncResult.getOrElse(h.queries.fields, () => [])
		const editing = model.editingField === null || model.editingField === "" ? null : (fields.find((f) => f.key === model.editingField) ?? null)
		const loaded = AsyncResult.all([h.queries.records, h.queries.fields, h.queries.views])
		const failed = AsyncResult.isFailure(loaded)
		const loading = !AsyncResult.isSuccess(h.queries.records) || !AsyncResult.isSuccess(h.queries.fields) || saved === undefined
		const all = AsyncResult.getOrElse(h.queries.records, () => [])
		const needle = model.query.trim().toLowerCase()
		const records = needle === "" ? all : all.filter((r) => r.title.toLowerCase().includes(needle))
		const [one, many] = noun[table]
		const asked = model.deleting.length

		const asking = view?.layout === "form"
		const form = () =>
			h.scroll.key(`form:${saved?.id ?? ""}`).style(s.list).contentContainerStyle(s.form).keyboardShouldPersistTaps("handled").children(FormView(h, {
				key: `form:${saved?.id ?? ""}`,
				props: { label: `New ${one}`, records: all, fields, ...(view === undefined ? {} : { view }), outcome: model.formOutcome },
				onEmit: only({ RequestedSubmit: ({ request, values }) => TableMessage.RequestedSubmit({ request, values }) }),
			}))
		// a board and a calendar draw as they do in the browser, each with its own touch moves
		const opened = ({ item }: { readonly item: string }) => TableMessage.PressedRecord({ id: item })
		const edited = ({ request, item, key, value }: { readonly request: string; readonly item: string; readonly key: string; readonly value: typeof Value.Type }) => TableMessage.RequestedEdit({ request, item, key, value })
		const laidOut =
			view?.layout === "board"
				? h.view.key(`board:${saved?.id ?? ""}`).style(s.list).children(Board(h, {
					props: { label: table, records, fields, view, outcomes: model.outcomes, card: cards[table] },
					onEmit: only({ RequestedOpen: opened, RequestedEdit: edited }),
				}))
				: view?.layout === "calendar"
				? h.view.key(`calendar:${saved?.id ?? ""}`).style(s.list).children(h.scroll.style(s.list).children(Calendar(h, {
					props: { label: table, records, fields, view, month: model.month ?? sampleNow.slice(0, 7), today: sampleNow.slice(0, 10), outcomes: model.outcomes },
					onEmit: only({ RequestedOpen: opened, RequestedEdit: edited, RequestedMonth: ({ month }) => TableMessage.PickedMonth({ month }) }),
				})))
				: null
		const list = () =>
			asking && !failed && !loading
				? form()
				: !failed && !loading && laidOut !== null
				? laidOut
				: failed
				? QueryView(h, loaded, { label: `Loading ${table.toLowerCase()}`, fill: true, retry: TableMessage.PressedRetry(), ready: () => null })
				: h.view.key(`list:${saved?.id ?? ""}`).style(s.list).children(RecordList(h, {
					props: {
						label: table,
						records,
						actions,
						fields,
						...(view === undefined ? {} : { view }),
						// a few fields per row, as the browser's list shows: a grid view's every column doesn't fit a phone
						columns: listColumns[table],
						outcomes: model.outcomes,
						loading,
						empty: needle === ""
							? { title: `No ${many} here`, hint: `${table} that match this view show here.` }
							: { title: `No ${many} match “${model.query.trim()}”`, hint: "Try fewer letters, or another view." },
					},
					onEmit: only({
						RequestedAction: ({ action, items }) => TableMessage.RequestedAction({ action, items }),
						RequestedOpen: ({ item }) => TableMessage.PressedRecord({ id: item }),
						RequestedEdit: ({ request, item, key, value }) => TableMessage.RequestedEdit({ request, item, key, value }),
					}),
				}))

		return h.view.style(s.screen).children(h.view.style(s.measure).children(
			!failed && !asking && h.view.style(s.search).children(TextField(h, {
				key: "search",
				label: `Search ${many}`,
				size: "sm",
				value: model.query,
				placeholder: table === "Companies" ? "Company name" : "Name",
				onChange: (query) => TableMessage.TypedSearch({ query }),
				returnKey: "search",
				autoCapitalize: "none",
				testID: "table-search",
			})),
			!failed && view !== undefined && ViewToolbar(h, {
				key: `views:${table}`,
				props: {
					label: table,
					fields,
					view,
					views,
					active: saved?.id ?? null,
					// a phone draws a table as a list: the layout stays the view's
					layouts: [view.layout],
					can: ["editFields"],
					count: loading ? undefined : { shown: filterItems(records, view.filter, fields).length, total: all.length, noun: { one, other: many } },
				},
				onEmit: only({
					RequestedView: ({ view }) => TableMessage.ChangedView({ view }),
					RequestedSelectView: ({ view }) => TableMessage.PickedView({ view }),
					RequestedSaveView: ({ view, label, config }) => TableMessage.RequestedSaveView({ view, label, config }),
					RequestedDeleteView: ({ view }) => TableMessage.RequestedDeleteView({ view }),
					// a rename saves the view under its new name, as it was saved
					RequestedRenameView: ({ view: id, label }) => {
						const renamed = views.find((v) => v.id === id)
						return renamed === undefined ? undefined : TableMessage.RequestedSaveView({ view: id, label, config: renamed.view })
					},
					RequestedEditField: ({ key }) => TableMessage.RequestedEditField({ key }),
				}),
			}),
			list(),
			FieldEditor(h, {
				key: `fields:${table}`,
				props: {
					open: model.editingField !== null,
					field: editing,
					fields,
					outcome: model.fieldOutcome,
					can: ["delete"],
					targets: TableName.literals.map((name) => ({ value: name, label: name, fields: name === table ? fields : AsyncResult.getOrElse(h.queries.otherFields, () => []) })),
				},
				onEmit: {
					RequestedSaveField: ({ request, field }) => TableMessage.RequestedSaveField({ request, field }),
					RequestedDeleteField: ({ request, key }) => TableMessage.RequestedDeleteField({ request, key }),
					RequestedClose: () => TableMessage.ClosedFieldEditor(),
				},
			}),
			ConfirmDialog(h, {
				key: "delete",
				open: asked > 0,
				title: asked === 1 ? `Delete ${all.find((r) => r.id === model.deleting[0])?.title ?? `this ${one}`}?` : `Delete ${asked} ${many}?`,
				description: "This can’t be undone.",
				confirmLabel: "Delete",
				onCancel: TableMessage.CanceledDelete(),
				onConfirm: TableMessage.ConfirmedDelete(),
			}),
		))
	},
})
