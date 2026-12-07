import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { RecordList } from "../../../../native/RecordList.ts"
import { Tabs } from "../../../../native/Tabs.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { listColumns, noun, TableName } from "../../domain/Base.ts"
import { ListFields } from "../../queries/ListFields.ts"
import { ListRecords } from "../../queries/ListRecords.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { recordRoute, TablesRoute, viewRoute } from "../../routes.ts"

// A table on a phone: its saved views as tabs, and the view's records as a list, filtered, sorted and
// grouped as the view says. Only the rows on screen are drawn. A tap opens the record over the list.
// Forms stay in the browser: a phone lists the records they collect.

const TableMessage = UiSchema.TaggedEnum({
	PickedView: { view: Schema.String },
	PressedRecord: { id: Schema.String },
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
	model: Schema.Struct({}),
	message: TableMessage,
	reads: { theme: themeSource },
	queries: {
		records: { query: ListRecords, args: ({ props }) => ({ table: props.table }) },
		fields: { query: ListFields, args: ({ props }) => ({ table: props.table }) },
		views: { query: ListViews, args: ({ props }) => ({ table: props.table }) },
	},
}).make({
	init: () => ({}),
	update: {
		PickedView: ($, { view }) => {
			const first = AsyncResult.getOrElse($.queries.views, () => [])[0]?.id
			return $.run(Router.replace(TablesRoute, viewRoute($.props.table, view, first)).pipe(Command.asNoop))
		},
		PressedRecord: ($, { id }) => $.run(Router.push(TablesRoute, recordRoute($.props.table, id)).pipe(Command.asNoop)),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const { table } = h.props
		const views = AsyncResult.getOrElse(h.queries.views, () => []).filter((v) => v.view.layout !== "form")
		const saved = views.find((v) => v.id === h.props.view) ?? views[0]
		const failed = AsyncResult.isFailure(h.queries.records) || AsyncResult.isFailure(h.queries.fields) || AsyncResult.isFailure(h.queries.views)
		const loading = !AsyncResult.isSuccess(h.queries.records) || !AsyncResult.isSuccess(h.queries.fields) || saved === undefined

		const list = () =>
			failed
				? EmptyState(h, { title: `Couldn't load ${table.toLowerCase()}`, hint: "Check your connection and try again." })
				: h.view.key(`list:${saved?.id ?? ""}`).style(s.list).children(RecordList(h, {
					props: {
						label: table,
						records: AsyncResult.getOrElse(h.queries.records, () => []),
						fields: AsyncResult.getOrElse(h.queries.fields, () => []),
						...(saved === undefined ? {} : { view: saved.view }),
						// a few fields per row, as the browser's list shows: a grid view's every column doesn't fit a phone
						columns: listColumns[table],
						selectable: false,
						loading,
						empty: { title: `No ${noun[table][1]} here`, hint: `${table} that match this view show here.` },
					},
					onEmit: only({ RequestedOpen: ({ item }) => TableMessage.PressedRecord({ id: item }) }),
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
