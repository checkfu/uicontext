import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Value } from "../../../../domain/Record.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { RecordList } from "../../../../native/RecordList.ts"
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
import { EditRecord } from "../../writes.ts"

// A table on a phone: its saved views as tabs, and the view's records as a list, filtered, sorted and
// grouped as the view says. Only the rows on screen are drawn. A tap opens the record over the list;
// a stage or an owner changes from its chip, and a long press picks rows to change together.
// Forms stay in the browser: a phone lists the records they collect.

const TableMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedView: { view: Schema.String },
	PressedRecord: { id: Schema.String },
	RequestedEdit: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	SucceededEdit: { request: Schema.String },
	FailedEdit: { request: Schema.String, reason: Schema.String },
})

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
} as const))

export const TableScreen = Native.component({
	name: "TableScreen",
	props: TableProps,
	model: Schema.Struct({ outcomes: Schema.Array(Outcome) }),
	message: TableMessage,
	reads: { theme: themeSource },
	queries: {
		records: { query: ListRecords, args: ({ props }) => ({ table: props.table }) },
		fields: { query: ListFields, args: ({ props }) => ({ table: props.table }) },
		views: { query: ListViews, args: ({ props }) => ({ table: props.table }) },
	},
}).make({
	init: () => ({ outcomes: [] }),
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
		SucceededEdit: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		// the chip goes back to the old value; the toast says why
		FailedEdit: ($, { request, reason }) =>
			$.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] })
				.send(ToastProvider, showToast({ id: `edit:${request}`, title: reason, variant: "danger" })),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { table } = h.props
		const views = AsyncResult.getOrElse(h.queries.views, () => []).filter((v) => v.view.layout !== "form")
		const saved = views.find((v) => v.id === h.props.view) ?? views[0]
		const loaded = AsyncResult.all([h.queries.records, h.queries.fields, h.queries.views])
		const failed = AsyncResult.isFailure(loaded)
		const loading = !AsyncResult.isSuccess(h.queries.records) || !AsyncResult.isSuccess(h.queries.fields) || saved === undefined

		const list = () =>
			failed
				? QueryView(h, loaded, { label: `Loading ${table.toLowerCase()}`, fill: true, retry: TableMessage.PressedRetry(), ready: () => null })
				: h.view.key(`list:${saved?.id ?? ""}`).style(s.list).children(RecordList(h, {
					props: {
						label: table,
						records: AsyncResult.getOrElse(h.queries.records, () => []),
						fields: AsyncResult.getOrElse(h.queries.fields, () => []),
						...(saved === undefined ? {} : { view: saved.view }),
						// a few fields per row, as the browser's list shows: a grid view's every column doesn't fit a phone
						columns: listColumns[table],
						outcomes: model.outcomes,
						loading,
						empty: { title: `No ${noun[table][1]} here`, hint: `${table} that match this view show here.` },
					},
					onEmit: only({
						RequestedOpen: ({ item }) => TableMessage.PressedRecord({ id: item }),
						RequestedEdit: ({ request, item, key, value }) => TableMessage.RequestedEdit({ request, item, key, value }),
					}),
				}))

		return h.view.style(s.screen).children(h.view.style(s.measure).children(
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
		))
	},
})
