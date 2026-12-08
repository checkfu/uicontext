import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Value } from "../../../../domain/Record.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { FormView } from "../../../../native/FormView.ts"
import { RecordList } from "../../../../native/RecordList.ts"
import { TextField } from "../../../../native/TextField.ts"
import { Tabs } from "../../../../native/Tabs.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { listColumns, noun, TableName } from "../../domain/Base.ts"
import { ListFields } from "../../queries/ListFields.ts"
import { ListRecords } from "../../queries/ListRecords.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { recordRoute, TablesRoute, viewRoute } from "../../routes.ts"
import { ReloadTables } from "../../queries/ReloadTables.ts"
import { CreateRecord, EditRecord, RemoveRecords, responseRecord } from "../../writes.ts"

// A table on a phone: its saved views as tabs, and the view's records as a list, filtered, sorted and
// grouped as the view says, and narrowed by a search. Only the rows on screen are drawn. A tap opens
// the record over the list; a stage or an owner changes from its chip, and a long press picks rows to
// change or delete together.
// A form view asks for a new record, one question at a time down the screen.

const TableMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedView: { view: Schema.String },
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
	}),
	message: TableMessage,
	reads: { theme: themeSource },
	queries: {
		records: { query: ListRecords, args: ({ props }) => ({ table: props.table }) },
		fields: { query: ListFields, args: ({ props }) => ({ table: props.table }) },
		views: { query: ListViews, args: ({ props }) => ({ table: props.table }) },
	},
}).make({
	init: () => ({ outcomes: [], query: "", deleting: [], formOutcome: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadTables.make()),
		PickedView: ($, { view }) => {
			const first = AsyncResult.getOrElse($.queries.views, () => [])[0]?.id
			return $.run(Router.replace(TablesRoute, viewRoute($.props.table, view, first)).pipe(Command.asNoop))
		},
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
		const loaded = AsyncResult.all([h.queries.records, h.queries.fields, h.queries.views])
		const failed = AsyncResult.isFailure(loaded)
		const loading = !AsyncResult.isSuccess(h.queries.records) || !AsyncResult.isSuccess(h.queries.fields) || saved === undefined
		const all = AsyncResult.getOrElse(h.queries.records, () => [])
		const needle = model.query.trim().toLowerCase()
		const records = needle === "" ? all : all.filter((r) => r.title.toLowerCase().includes(needle))
		const [one, many] = noun[table]
		const asked = model.deleting.length

		const asking = saved?.view.layout === "form"
		const form = () =>
			h.scroll.key(`form:${saved?.id ?? ""}`).style(s.list).contentContainerStyle(s.form).keyboardShouldPersistTaps("handled").children(FormView(h, {
				key: `form:${saved?.id ?? ""}`,
				props: { label: `New ${one}`, records: all, fields: AsyncResult.getOrElse(h.queries.fields, () => []), ...(saved === undefined ? {} : { view: saved.view }), outcome: model.formOutcome },
				onEmit: only({ RequestedSubmit: ({ request, values }) => TableMessage.RequestedSubmit({ request, values }) }),
			}))
		const list = () =>
			asking && !failed && !loading
				? form()
				: failed
				? QueryView(h, loaded, { label: `Loading ${table.toLowerCase()}`, fill: true, retry: TableMessage.PressedRetry(), ready: () => null })
				: h.view.key(`list:${saved?.id ?? ""}`).style(s.list).children(RecordList(h, {
					props: {
						label: table,
						records,
						actions,
						fields: AsyncResult.getOrElse(h.queries.fields, () => []),
						...(saved === undefined ? {} : { view: saved.view }),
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
			views.length > 1 && saved !== undefined
				? Tabs(h, {
					label: "Views",
					value: saved.id,
					items: views.map((v) => ({ value: v.id, label: v.label })),
					onChange: (view) => TableMessage.PickedView({ view }),
					panelMode: "shared",
					panel: list,
				})
				: list(),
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
