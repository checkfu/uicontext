import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { RecordList } from "../../../../native/RecordList.ts"
import { Tabs } from "../../../../native/Tabs.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { companyFields, companyItem, dealFields, dealItem, personFields, personItem } from "../../domain/Crm.ts"
import { ListCompanies } from "../../queries/ListCompanies.ts"
import { ListDeals } from "../../queries/ListDeals.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadCrm } from "../../queries/ReloadCrm.ts"
import { companyHref, CrmRoute, dealHref, dealsViewRoute, personHref } from "../../routes.ts"

// The deals, the companies or the people on a phone: a record list that draws only the rows on
// screen, so a long book of business scrolls as fast as a short one. Deals carry their saved views
// as tabs. A tap opens the record over the list.

export const RecordsKind = Schema.Literals(["deal", "company", "person"])

const RecordsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedView: { view: Schema.String },
	PressedRecord: { id: Schema.String },
})

const RecordsProps = Schema.Struct({
	kind: RecordsKind,
	/** the deals' saved view; null for the first */
	view: Schema.NullOr(Schema.String),
})

// a few fields a row can show on a phone; the browser's grid has room for every column
const phoneColumns = {
	deal: [{ key: "amount" }, { key: "company" }, { key: "closeDate" }, { key: "owner", iconOnly: true }],
	company: [{ key: "industry" }, { key: "location" }, { key: "openDeals" }, { key: "owner", iconOnly: true }],
	person: [{ key: "role" }, { key: "company" }, { key: "owner", iconOnly: true }],
} as const

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1, padding: t.space.lg },
} as const))

const open = (kind: typeof RecordsKind.Type, id: string) =>
	kind === "deal" ? CrmRoute.Deal({ params: { id } }) : kind === "company" ? CrmRoute.Company({ params: { id } }) : CrmRoute.Person({ params: { id } })

export const Records = Native.component({
	name: "Records",
	props: RecordsProps,
	model: Schema.Struct({}),
	message: RecordsMessage,
	reads: { theme: themeSource },
	queries: {
		deals: { query: ListDeals, args: () => ({}) },
		companies: { query: ListCompanies, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadCrm.make()),
		// the tabs swap the view in place, so Back leaves the list rather than walking its tabs
		PickedView: ($, { view }) => {
			const first = AsyncResult.getOrElse($.queries.views, () => [])[0]?.id
			return $.run(Router.replace(CrmRoute, dealsViewRoute(view, first)).pipe(Command.asNoop))
		},
		PressedRecord: ($, { id }) => $.run(Router.push(CrmRoute, open($.props.kind, id)).pipe(Command.asNoop)),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const { kind } = h.props
		const deals = AsyncResult.getOrElse(h.queries.deals, () => [])
		const companies = AsyncResult.getOrElse(h.queries.companies, () => [])
		const people = AsyncResult.getOrElse(h.queries.people, () => [])
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const saved = views.find((v) => v.id === h.props.view) ?? views[0]
		const shownResult: AsyncResult.AsyncResult<unknown, unknown> = kind === "deal" ? h.queries.deals : kind === "company" ? h.queries.companies : h.queries.people
		const loading = AsyncResult.isInitial(shownResult)
		// a failure says so, where an empty list would otherwise show
		if (AsyncResult.isFailure(shownResult)) return h.view.style(s.screen).children(QueryView(h, shownResult, { label: "Loading records", fill: true, retry: RecordsMessage.PressedRetry(), ready: () => null }))

		const list = () =>
			h.view.style(s.list).children(
				kind === "deal"
					? RecordList(h, {
						key: "deals",
						props: {
							label: "Deals",
							records: deals.map((d) => dealItem(d, dealHref(d.id), null)),
							fields: dealFields(companies),
							columns: phoneColumns.deal,
							...(saved === undefined ? {} : { view: { ...saved.view, groupBy: saved.view.groupBy ?? "stage" } }),
							loading,
							empty: { title: "No deals here", hint: "Deals that match this view show here." },
						},
						onEmit: only({ RequestedOpen: ({ item }) => RecordsMessage.PressedRecord({ id: item }) }),
					})
					: kind === "company"
						? RecordList(h, {
							key: "companies",
							props: {
								label: "Companies",
								records: companies.map((c) => companyItem(c, companyHref(c.id), deals, people.filter((p) => p.company === c.id).length)),
								fields: companyFields,
								columns: phoneColumns.company,
								view: { sort: [{ key: "title", direction: "asc" }] },
								loading,
								empty: { title: "No companies yet" },
							},
							onEmit: only({ RequestedOpen: ({ item }) => RecordsMessage.PressedRecord({ id: item }) }),
						})
						: RecordList(h, {
							key: "people",
							props: {
								label: "People",
								records: people.map((p) => personItem(p, personHref(p.id))),
								fields: personFields(companies),
								columns: phoneColumns.person,
								view: { sort: [{ key: "title", direction: "asc" }] },
								loading,
								empty: { title: "No people yet" },
							},
							onEmit: only({ RequestedOpen: ({ item }) => RecordsMessage.PressedRecord({ id: item }) }),
						}),
			)

		return h.view.style(s.screen).children(
			kind === "deal" && views.length > 1 && saved !== undefined
				? Tabs(h, {
					label: "Views",
					value: saved.id,
					items: views.map((v) => ({ value: v.id, label: v.label })),
					onChange: (view) => RecordsMessage.PickedView({ view }),
					panelMode: "shared",
					panel: list,
				})
				: list(),
		)
	},
})
