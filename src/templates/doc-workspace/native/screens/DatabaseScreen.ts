import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { calculate, calculationLabels, calculationOf } from "../../../../domain/Calculation.ts"
import { accepted, Outcome, pending } from "../../../../domain/Outcome.ts"
import { Value, View } from "../../../../domain/Record.ts"
import { filterItems } from "../../../../domain/RecordQuery.ts"
import { only } from "../../../../Emit.ts"
import { Board } from "../../../../native/Board.ts"
import { Calendar } from "../../../../native/Calendar.ts"
import { Gallery } from "../../../../native/Gallery.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { RecordChart } from "../../../../native/RecordChart.ts"
import { RecordList } from "../../../../native/RecordList.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { ViewToolbar } from "../../../../native/ViewToolbar.ts"
import { firstMonth, schemaOf, shownView, viewsOf, withView } from "../../domain/Doc.ts"
import { GetDatabase } from "../../queries/GetDatabase.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"
import { AddRecord, EditCollection, EditRecord } from "../../writes.ts"

// A database on a screen of its own, from a page's Open: its views as chips, Display and filters to
// change the one shown (saved on the database for everyone), and the records as that view lays them
// out. A table reads as a list on a phone; a board scrolls sideways; a calendar lists the picked
// day's records under the month. What the view adds up (a sum, the earliest date) reads above them.

const DatabaseMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedView: { view: Schema.String },
	ChangedView: { view: View },
	PressedNew: {},
	RequestedEdit: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	Settled: { request: Schema.String },
	PickedMonth: { month: Schema.String },
	PressedPage: { page: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	measure: { flex: 1, minHeight: 0, width: "100%", maxWidth: t.density.prose * 1.5, alignSelf: "center" },
	head: { gap: t.space.xs, paddingHorizontal: t.space.lg, paddingTop: t.space.md },
	title: { ...t.type.section, fontSize: t.font.xl, color: t.color.fg },
	place: { ...t.type.body, color: t.color.accent },
	records: { flex: 1, minHeight: 0 },
	summary: { flexDirection: "row", flexWrap: "wrap", columnGap: t.space.lg, rowGap: t.space.xs, paddingHorizontal: t.space.lg, paddingBottom: t.space.sm },
	calc: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted, fontVariant: ["tabular-nums"] },
} as const))

export const DatabaseScreen = Native.component({
	name: "DatabaseScreen",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({ outcomes: Schema.Array(Outcome), month: Schema.NullOr(Schema.String) }),
	message: DatabaseMessage,
	reads: { theme: themeSource },
	queries: { database: { query: GetDatabase, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({ outcomes: [], month: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		PickedView: ($, { view }) => $.run(EditCollection.make({ collection: $.props.id, view })),
		ChangedView: ($, { view }) => {
			if (!AsyncResult.isSuccess($.queries.database)) return $.model
			const found = $.queries.database.value.collection
			return $.run(EditCollection.make({ collection: $.props.id, views: withView(viewsOf(found), shownView(found).id, view) }))
		},
		PressedNew: ($) => $.run(AddRecord.make({ collection: $.props.id })),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
				.run(EditRecord.make({ collection: $.props.id, item, key, value }).pipe(Command.map(() => DatabaseMessage.Settled({ request })))),
		Settled: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		PickedMonth: ($, { month }) => $.evolve({ month }),
		PressedPage: ($, { page }) => $.run(Router.push(DocWorkspaceRoute, pageRoute(page)).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		return h.view.style(s.screen).prop("testID", `database-screen-${h.props.id}`).children(h.view.style(s.measure).children(
			QueryView(h, h.queries.database, {
				label: "Loading the database",
				fill: true,
				copy: { Unreachable: "Couldn’t load this database.", PageNotFound: "This database no longer exists." },
				retry: DatabaseMessage.PressedRetry(),
				ready: ({ collection, page }, { refreshing }) => {
					const schema = schemaOf(collection)
					const views = viewsOf(collection)
					const saved = shownView(collection)
					const view = saved.view
					const fields = schema.fields
					const records = collection.items
					const label = collection.title
					const shown = filterItems(records, view.filter, fields).length
					const noun = { one: schema.title.toLowerCase(), other: `${schema.title.toLowerCase()}s` }
					const edit = {
						RequestedEdit: ({ request, item, key, value }: { readonly request: string; readonly item: string; readonly key: string; readonly value: Value }) =>
							DatabaseMessage.RequestedEdit({ request, item, key, value }),
						RequestedCreate: () => DatabaseMessage.PressedNew(),
					}
					const key = `${saved.id}:${view.layout}`
					// what the view adds up, as the browser's grid shows under its columns
					const counted = filterItems(records, view.filter, fields)
					const summary = [{ key: "title", label: schema.title, kind: "text" as const }, ...fields].flatMap((field) => {
						const picked = calculationOf(view.calculations, field)
						const result = picked === undefined ? null : calculate(picked, field, counted)
						return picked === undefined || result === null ? [] : [{ key: field.key, words: `${field.label} · ${calculationLabels[picked].short} ${result}` }]
					})
					const laidOut = () => {
						switch (view.layout) {
							case "board":
								return Board(h, { key, props: { label, records, fields, view, card: schema.card.map((k) => ({ key: k })), create: schema.create, outcomes: model.outcomes }, onEmit: only(edit) })
							case "calendar":
								return Calendar(h, {
									key,
									props: { label, records, fields, view, month: model.month ?? firstMonth(records, view, h.props.now), today: h.props.now.slice(0, 10), create: schema.create, outcomes: model.outcomes },
									onEmit: only({ ...edit, RequestedMonth: ({ month }) => DatabaseMessage.PickedMonth({ month }) }),
								})
							case "gallery":
								return Gallery(h, { key, props: { label, records, fields, view, create: schema.create }, onEmit: only({ RequestedCreate: () => DatabaseMessage.PressedNew() }) })
							case "chart":
								return RecordChart(h, {
									key,
									props: { label: `${label} · ${saved.label}`, properties: fields, items: counted, ...(view.chart === undefined ? {} : { config: view.chart }) },
									onEmit: only({ RequestedConfig: ({ config }) => DatabaseMessage.ChangedView({ view: { ...view, chart: config } }) }),
								})
							default:
								// a table's every column doesn't fit a phone: a few fields per row, as the card shows
								return RecordList(h, {
									key,
									props: { label, records, fields, view, columns: schema.card.map((k) => ({ key: k })), create: schema.create, outcomes: model.outcomes, empty: { title: `No ${noun.other} here`, hint: `${schema.title}s that match this view show here.` } },
									onEmit: only(edit),
								})
						}
					}
					return h.view.style({ flex: 1 }).children(
						h.view.style(s.head).children(
							h.text.style(s.title).prop("role", "heading").prop("numberOfLines", 2).children(label),
							page !== null && Pressable(h, { onPress: DatabaseMessage.PressedPage({ page: page.id }), props: { pressedStyle: { opacity: 0.6 } } })
								.style({ alignSelf: "flex-start" })
								.prop("role", "link")
								.prop("accessibilityLabel", `Open ${page.title || "Untitled"}`)
								.children(h.text.style(s.place).prop("numberOfLines", 1).children(`In ${page.icon === undefined ? "" : `${page.icon} `}${page.title || "Untitled"}`)),
						),
						ViewToolbar(h, {
							key: `toolbar:${saved.id}`,
							props: { label, fields, view, views, active: saved.id, layouts: ["table", "list", "board", "calendar", "gallery", "chart"], count: refreshing && records.length === 0 ? undefined : { shown, total: records.length, noun: { one: noun.one, other: noun.other } } },
							onEmit: only({
								RequestedView: ({ view }) => DatabaseMessage.ChangedView({ view }),
								RequestedSelectView: ({ view }) => DatabaseMessage.PickedView({ view }),
							}),
						}),
						summary.length > 0 && h.view.style(s.summary).prop("accessibilityLabel", "Calculations").children(
							...summary.map(({ key, words }) => h.text.key(key).style(s.calc).children(words)),
						),
						h.view.style(s.records).children(laidOut()),
					)
				},
			}),
		))
	},
})
