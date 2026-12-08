import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { RecordList } from "../../../../native/RecordList.ts"
import { ViewToolbar } from "../../../../native/ViewToolbar.ts"
import { View } from "../../../../domain/Record.ts"
import { filterItems } from "../../../../domain/RecordQuery.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { TextField } from "../../../../native/TextField.ts"
import { Button } from "../../../../native/Button.ts"
import { DateRangePicker } from "../../../../native/DateRangePicker.ts"
import { DateRange } from "../../../../dates/DateMath.ts"
import { localDate } from "../../components/format.ts"
import { companyFields, companyItem, dealFields, dealItem, personFields, personItem } from "../../domain/Crm.ts"
import { ListCompanies } from "../../queries/ListCompanies.ts"
import { ListDeals } from "../../queries/ListDeals.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadCrm } from "../../queries/ReloadCrm.ts"
import { companyHref, CrmRoute, dealHref, dealsViewRoute, personHref } from "../../routes.ts"
import { DeleteDealView, SaveDealView } from "../../writes.ts"

// The deals, the companies or the people on a phone: a record list that draws only the rows on
// screen, so a long book of business scrolls as fast as a short one. Deals carry their saved views
// in a toolbar: filter, sort and group, then save the change, save it as a new view, or rename,
// duplicate and delete a view from its sheet. A tap opens the record over the list.

export const RecordsKind = Schema.Literals(["deal", "company", "person"])

const RecordsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedView: { view: Schema.String },
	ChangedView: { view: View },
	RequestedSaveView: { view: Schema.NullOr(Schema.String), label: Schema.String, config: View },
	SavedView: { id: Schema.String },
	RequestedDeleteView: { view: Schema.String },
	DeletedView: { id: Schema.String },
	PressedRecord: { id: Schema.String },
	Pulled: {},
	Refreshed: {},
	TypedSearch: { query: Schema.String },
	PickedRange: { range: DateRange },
	ClearedRange: {},
})

const RecordsModel = Schema.Struct({
	/** the deals' view as changed here, not saved yet, and the saved view it started from */
	draft: Schema.NullOr(Schema.Struct({ view: Schema.NullOr(Schema.String), value: View })),
	/** pulled down: the book reloads */
	refreshing: Schema.Boolean,
	/** the search over the list: names, and the company, email or domain with them */
	query: Schema.String,
	/** deals closing in this period, or any */
	range: Schema.NullOr(DateRange),
})

const RecordsProps = Schema.Struct({
	kind: RecordsKind,
	/** the deals' saved view; null for the first */
	view: Schema.NullOr(Schema.String),
	now: Schema.String,
})

// a few fields a row can show on a phone; the browser's grid has room for every column
const phoneColumns = {
	deal: [{ key: "amount" }, { key: "company" }, { key: "closeDate" }, { key: "owner", iconOnly: true }],
	company: [{ key: "industry" }, { key: "location" }, { key: "openDeals" }, { key: "owner", iconOnly: true }],
	person: [{ key: "role" }, { key: "company" }, { key: "owner", iconOnly: true }],
} as const

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1, padding: t.space.lg, paddingTop: t.space.sm },
	search: { paddingHorizontal: t.space.lg, paddingTop: t.space.md },
	range: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.lg, paddingTop: t.space.sm },
	rangeField: { flex: 1, minWidth: 0 },
} as const))

const open = (kind: typeof RecordsKind.Type, id: string) =>
	kind === "deal" ? CrmRoute.Deal({ params: { id } }) : kind === "company" ? CrmRoute.Company({ params: { id } }) : CrmRoute.Person({ params: { id } })

export const Records = Native.component({
	name: "Records",
	props: RecordsProps,
	model: RecordsModel,
	message: RecordsMessage,
	reads: { theme: themeSource },
	queries: {
		deals: { query: ListDeals, args: () => ({}) },
		companies: { query: ListCompanies, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
	},
}).make({
	init: () => ({ draft: null, refreshing: false, query: "", range: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadCrm.make()),
		Pulled: ($) => ($.model.refreshing ? $.model : $.evolve({ refreshing: true }).run(ReloadCrm.make().pipe(Command.map(() => RecordsMessage.Refreshed())))),
		Refreshed: ($) => $.evolve({ refreshing: false }),
		TypedSearch: ($, { query }) => $.evolve({ query }),
		PickedRange: ($, { range }) => $.evolve({ range }),
		ClearedRange: ($) => $.evolve({ range: null }),
		// a view swaps in place, so Back leaves the list rather than walking its views
		PickedView: ($, { view }) => {
			const first = AsyncResult.getOrElse($.queries.views, () => [])[0]?.id
			return $.run(Router.replace(CrmRoute, dealsViewRoute(view, first)).pipe(Command.asNoop))
		},
		ChangedView: ($, { view }) => $.evolve({ draft: { view: $.props.view, value: view } }),
		RequestedSaveView: ($, { view, label, config }) =>
			$.run(SaveDealView.make({ id: view, label, view: config }).pipe(Command.map(({ id }) => RecordsMessage.SavedView({ id })))),
		// a new view opens; the shown one, saved, drops its changes
		SavedView: ($, { id }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => [])
			const showing = (views.find((v) => v.id === $.props.view) ?? views[0])?.id
			return id === showing
				? $.evolve({ draft: null })
				: $.evolve({ draft: null }).run(Router.replace(CrmRoute, dealsViewRoute(id, views[0]?.id)).pipe(Command.asNoop))
		},
		RequestedDeleteView: ($, { view }) => $.run(DeleteDealView.make({ id: view }).pipe(Command.map(() => RecordsMessage.DeletedView({ id: view })))),
		// the shown view gone, the first one shows
		DeletedView: ($, { id }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => [])
			const showing = (views.find((v) => v.id === $.props.view) ?? views[0])?.id
			return id === showing || id === $.props.view ? $.evolve({ draft: null }).run(Router.replace(CrmRoute, CrmRoute.Deals()).pipe(Command.asNoop)) : $.model
		},
		PressedRecord: ($, { id }) => $.run(Router.push(CrmRoute, open($.props.kind, id)).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { kind } = h.props
		const deals = AsyncResult.getOrElse(h.queries.deals, () => [])
		const companies = AsyncResult.getOrElse(h.queries.companies, () => [])
		const people = AsyncResult.getOrElse(h.queries.people, () => [])
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const saved = views.find((v) => v.id === h.props.view) ?? views[0]
		const draft = model.draft !== null && model.draft.view === h.props.view ? model.draft.value : undefined
		const shownView = draft ?? saved?.view
		const shownResult: AsyncResult.AsyncResult<unknown, unknown> = kind === "deal" ? h.queries.deals : kind === "company" ? h.queries.companies : h.queries.people
		const loading = AsyncResult.isInitial(shownResult)
		// a failure says so, where an empty list would otherwise show
		if (AsyncResult.isFailure(shownResult)) return h.view.style(s.screen).children(QueryView(h, shownResult, { label: "Loading records", fill: true, retry: RecordsMessage.PressedRetry(), ready: () => null }))

		const fields = dealFields(companies)
		// the browser's search: a deal by its name or company, a company by name, domain or industry,
		// a person by name, email, title or company
		const needle = model.query.trim().toLowerCase()
		const found = (text: string) => needle === "" || text.toLowerCase().includes(needle)
		const companyName = new Map(companies.map((c) => [c.id, c.name]))
		const inRange = (date: string) => model.range === null || (date >= model.range.start && date <= model.range.end)
		const dealRecords = kind === "deal" ? deals.filter((d) => inRange(d.closeDate) && found(`${d.name} ${companyName.get(d.company) ?? ""}`)).map((d) => dealItem(d, dealHref(d.id), null)) : []
		const noun = kind === "deal" ? "deals" : kind === "company" ? "companies" : "people"
		const noMatch = { title: `No ${noun} match “${model.query.trim()}”`, hint: "Try a name, an email or a domain." }
		const list = () =>
			h.view.style(s.list).children(
				kind === "deal"
					? RecordList(h, {
						key: "deals",
						props: {
							label: "Deals",
							records: dealRecords,
							fields,
							columns: phoneColumns.deal,
							...(shownView === undefined ? {} : { view: shownView }),
							loading,
							refreshing: model.refreshing,
							empty: needle === "" ? { title: "No deals here", hint: "Deals that match this view show here." } : noMatch,
						},
						onEmit: only({ RequestedOpen: ({ item }) => RecordsMessage.PressedRecord({ id: item }), RequestedRefresh: () => RecordsMessage.Pulled() }),
					})
					: kind === "company"
						? RecordList(h, {
							key: "companies",
							props: {
								label: "Companies",
								records: companies.filter((c) => found(`${c.name} ${c.domain} ${c.industry}`)).map((c) => companyItem(c, companyHref(c.id), deals, people.filter((p) => p.company === c.id).length)),
								fields: companyFields,
								columns: phoneColumns.company,
								view: { sort: [{ key: "title", direction: "asc" }] },
								loading,
							refreshing: model.refreshing,
								empty: needle === "" ? { title: "No companies yet" } : noMatch,
							},
							onEmit: only({ RequestedOpen: ({ item }) => RecordsMessage.PressedRecord({ id: item }), RequestedRefresh: () => RecordsMessage.Pulled() }),
						})
						: RecordList(h, {
							key: "people",
							props: {
								label: "People",
								records: people.filter((p) => found(`${p.name} ${p.email} ${p.title} ${companyName.get(p.company ?? "") ?? ""}`)).map((p) => personItem(p, personHref(p.id))),
								fields: personFields(companies),
								columns: phoneColumns.person,
								view: { sort: [{ key: "title", direction: "asc" }] },
								loading,
							refreshing: model.refreshing,
								empty: needle === "" ? { title: "No people yet" } : noMatch,
							},
							onEmit: only({ RequestedOpen: ({ item }) => RecordsMessage.PressedRecord({ id: item }), RequestedRefresh: () => RecordsMessage.Pulled() }),
						}),
			)

		return h.view.style(s.screen).children(
			kind === "deal" && shownView !== undefined && ViewToolbar(h, {
				key: "views",
				props: {
					label: "Deals",
					fields,
					view: shownView,
					views,
					active: saved?.id ?? null,
					layouts: ["table"],
					count: loading ? undefined : { shown: filterItems(dealRecords, shownView.filter, fields).length, total: deals.length, noun: { one: "deal", other: "deals" } },
				},
				onEmit: only({
					RequestedView: ({ view }) => RecordsMessage.ChangedView({ view }),
					RequestedSelectView: ({ view }) => RecordsMessage.PickedView({ view }),
					RequestedSaveView: ({ view, label, config }) => RecordsMessage.RequestedSaveView({ view, label, config }),
					RequestedDeleteView: ({ view }) => RecordsMessage.RequestedDeleteView({ view }),
					RequestedRenameView: ({ view: id, label }) => {
						const renamed = views.find((v) => v.id === id)
						return renamed === undefined ? undefined : RecordsMessage.RequestedSaveView({ view: id, label, config: renamed.view })
					},
				}),
			}),
			h.view.style(s.search).children(TextField(h, {
				key: "search", label: `Search ${noun}`, value: model.query, placeholder: kind === "deal" ? "Deal or company" : kind === "company" ? "Name, domain or industry" : "Name, email or company",
				onChange: (query) => RecordsMessage.TypedSearch({ query }), returnKey: "search", autoCapitalize: "none", size: "sm", testID: "records-search",
			})),
			kind === "deal" && h.view.style(s.range).children(
				h.view.style(s.rangeField).children(DateRangePicker(h, {
					key: "close-dates",
					props: { label: "Close date", hideLabel: true, value: model.range, today: localDate(h.props.now), placeholder: "Any close date", presets: ["this-month", "last-month", "this-quarter", "last-quarter", "last-30"] },
					onEmit: { RequestedChange: ({ value }) => RecordsMessage.PickedRange({ range: value }) },
				})),
				model.range !== null && Button(h, { label: "Clear", size: "sm", emphasis: "ghost", onPress: RecordsMessage.ClearedRange(), testID: "records-range-clear" }),
			),
			list(),
		)
	},
})
