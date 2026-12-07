import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { addDays, DateRange, formatRange } from "../../../../dates/DateMath.ts"
import { DateRangePicker } from "../../../../DateRangePicker.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { type Item, type SavedView, Value, View } from "../../../../domain/Record.ts"
import { Input } from "../../../../FormControls.ts"
import { filterItems, ViewToolbar } from "../../../../Filter.ts"
import { Edit } from "../../../../Property.ts"
import { QueryView } from "../../../../QueryView.ts"
import { DataGrid } from "../../../../DataGrid.ts"
import { sx, liveRegion } from "../../../../Sx.ts"
import { showToast, ToastProvider } from "../../../../Toast.ts"
import { color, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar, FrameIcon } from "../../../../AppFrame.ts"
import { toCsv } from "../../components/csv.ts"
import { localDate, moneyShort } from "../../components/format.ts"
import { NewDealDialog } from "../../components/NewDeal.ts"
import { type Company, CrmTag, type Deal, dealFields, dealItem, me, NewDeal, stageLabel, teammateName, ViewsTag } from "../../domain/Crm.ts"
import { ListCompanies } from "../../queries/ListCompanies.ts"
import { ListDeals } from "../../queries/ListDeals.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadCrm } from "../../queries/ReloadCrm.ts"
import { CrmRoute, dealHref, dealsViewRoute, SIDEBAR } from "../../routes.ts"
import { Crm, CrmLive } from "../../services/Crm.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/deals` and `/deals/views/:view`: every deal in a grid, on a saved view. The toolbar filters,
// sorts and groups, and a change can be saved as a new view; the close-date range narrows any view
// to a period, such as this quarter. Cells edit in place; the stats above the grid add up what's
// shown. Export downloads what's shown as CSV.

export const DealsPageMessage = UiSchema.TaggedEnum({
	RequestedView: { view: View },
	SelectedView: { view: Schema.String },
	RequestedSaveView: { view: Schema.NullOr(Schema.String), label: Schema.String, config: View },
	RequestedDeleteView: { view: Schema.String },
	SucceededSaveView: { id: Schema.String },
	SucceededDeleteView: { id: Schema.String },
	SearchedDeals: { query: Schema.String },
	PickedRange: { range: DateRange },
	ClearedRange: {},
	RequestedEdit: Edit.fields,
	SucceededUpdateDeal: { request: Schema.String },
	FailedUpdateDeal: { request: Schema.String, reason: Schema.String },
	RequestedOpen: { item: Schema.String },
	RequestedNewDeal: {},
	ClosedNewDeal: {},
	SubmittedNewDeal: { deal: NewDeal },
	SucceededCreateDeal: { id: Schema.String, name: Schema.String },
	FailedCreateDeal: { reason: Schema.String },
	ClickedExport: {},
	ClickedRetry: {},
})

export class UpdateDeal extends Command.Service<UpdateDeal>()("crm/UpdateDeal", {
	args: { request: Schema.String, id: Schema.String, key: Schema.String, value: Value },
	success: DealsPageMessage,
	mode: "queue",
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ request, id, key, value }) =>
		crm.update({ kind: "deal", id, key, value }).pipe(Effect.match({
			onSuccess: () => DealsPageMessage.SucceededUpdateDeal({ request }),
			onFailure: (error) => DealsPageMessage.FailedUpdateDeal({ request, reason: error._tag === "CrmRefused" ? error.reason : "This deal no longer exists." }),
		}))))
}

export class AddDeal extends Command.Service<AddDeal>()("crm/AddDeal", {
	args: { deal: NewDeal },
	success: DealsPageMessage,
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ deal }) =>
		crm.createDeal(deal).pipe(Effect.match({
			onSuccess: (created) => DealsPageMessage.SucceededCreateDeal({ id: created.id, name: created.name }),
			onFailure: ({ reason }) => DealsPageMessage.FailedCreateDeal({ reason }),
		}))))
}

export class SaveDealView extends Command.Service<SaveDealView>()("crm/SaveDealView", {
	args: { id: Schema.NullOr(Schema.String), label: Schema.String, view: View },
	success: DealsPageMessage,
	invalidates: () => [ViewsTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => (draft) => Effect.map(crm.saveView(draft), ({ id }) => DealsPageMessage.SucceededSaveView({ id }))))
}

export class DeleteDealView extends Command.Service<DeleteDealView>()("crm/DeleteDealView", {
	args: { id: Schema.String },
	success: DealsPageMessage,
	invalidates: () => [ViewsTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ id }) => Effect.as(crm.deleteView(id), DealsPageMessage.SucceededDeleteView({ id }))))
}

/** Hands the deals on screen to the browser as a CSV file. */
const DownloadDeals = Command.make("crm/DownloadDeals", { args: { name: Schema.String, csv: Schema.String } }, ({ name, csv }) =>
	HtmlFiles.download(new File([csv], name, { type: "text/csv" })).pipe(Effect.as(Component.noop)))

const narrow = "@container (max-width: 640px)"
const styles = stylex.create({
	toolbar: { paddingInline: { default: space.xl, [narrow]: space.lg }, paddingTop: space.md, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	filters: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm, paddingInline: { default: space.xl, [narrow]: space.lg }, paddingBlock: space.sm,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	summary: { display: "flex", alignItems: "baseline", flexWrap: "wrap", columnGap: space.lg, rowGap: space.xs, marginInlineStart: "auto", color: color.muted, fontSize: font.sm },
	figure: { color: color.fg, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums" },
	search: { width: "min(100%, 14rem)", minWidth: 0 },
	stage: { position: "relative", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflow: "hidden" },
	label: { display: { default: "inline", "@container (max-width: 560px)": "none" } },
})

const DealsPageModel = Schema.Struct({
	config: Schema.NullOr(Schema.Struct({ view: Schema.NullOr(Schema.String), value: View })),
	query: Schema.String,
	range: Schema.NullOr(DateRange),
	outcomes: Schema.Array(Outcome),
	creating: Schema.NullOr(Schema.Struct({ error: Schema.NullOr(Schema.String), busy: Schema.Boolean, key: Schema.Number })),
	opened: Schema.Number,
})
type DealsPageModel = typeof DealsPageModel.Type
const DealsPageProps = Schema.Struct({ view: Schema.NullOr(Schema.String), now: Schema.String })
type DealsPageProps = typeof DealsPageProps.Type

const savedView = (views: ReadonlyArray<SavedView>, id: string | null) => (id === null ? views[0] : views.find((v) => v.id === id))
const draftOf = (model: DealsPageModel, props: DealsPageProps) => (model.config !== null && model.config.view === props.view ? model.config.value : undefined)
const push = (route: CrmRoute) => Router.push(CrmRoute, route).pipe(Command.asNoop)

const DealsAgent = Agent.contract({
	component: "DealsPage",
	message: DealsPageMessage,
	id: () => "crm-deals",
	label: (_model: DealsPageModel, props: DealsPageProps) => `Deals${props.view === null ? "" : ` (${props.view} view)`}`,
	snapshot: {
		schema: Schema.Struct({ view: Schema.NullOr(Schema.String), search: Schema.String, closeDates: Schema.NullOr(DateRange) }),
		from: (model, props) => ({ view: props.view, search: model.query, closeDates: model.range }),
	},
	actions: {
		SearchedDeals: { description: "Search deals by name" },
		PickedRange: { description: "Show deals closing between two dates, as { start, end } ISO dates" },
		ClearedRange: { description: "Show deals with any close date" },
		RequestedEdit: { description: "Change one field of one deal: stage, amount, owner, closeDate, source or nextStep" },
		SelectedView: { description: "Show a saved view by its id" },
		ClickedExport: { description: "Download the deals on screen as a CSV file" },
	},
})

export const DealsPageNoDeps = Html.component({
	name: "DealsPage",
	props: DealsPageProps,
	model: DealsPageModel,
	message: DealsPageMessage,
	queries: {
		deals: { query: ListDeals, args: () => ({}) },
		companies: { query: ListCompanies, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
	},
	restore: (model) => ({ ...model, outcomes: [], creating: null }),
	reads: { locale: localeSource, toast: { owner: ToastProvider, optional: true } },
}).make({
	init: () => ({ config: null, query: "", range: null, outcomes: [], creating: null, opened: 0 }),
	subscriptions: ($) => [DealsAgent($)],
	update: {
		RequestedView: ($, { view }) => $.evolve({ config: { view: $.props.view, value: view } }),
		SelectedView: ($, { view }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => [])
			return views.some((v) => v.id === view) ? $.run(push(dealsViewRoute(view, views[0]?.id))) : $.model
		},
		RequestedSaveView: ($, { view, label, config }) => $.run(SaveDealView.make({ id: view, label, view: config }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededSaveView: ($, { id }) => {
			const views = AsyncResult.getOrElse($.queries.views, () => [])
			const showing = savedView(views, $.props.view)?.id
			return id === showing ? $.evolve({ config: null }) : $.evolve({ config: null }).run(push(dealsViewRoute(id, views[0]?.id)))
		},
		RequestedDeleteView: ($, { view }) => $.run(DeleteDealView.make({ id: view }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededDeleteView: ($, { id }) => (id === $.props.view ? $.run(push(CrmRoute.Deals())) : $.model),
		SearchedDeals: ($, { query }) => $.evolve({ query }),
		PickedRange: ($, { range }) => $.evolve({ range }),
		ClearedRange: ($) => $.evolve({ range: null }),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
				.run(UpdateDeal.make({ request, id: item, key, value }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededUpdateDeal: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedUpdateDeal: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		RequestedOpen: ($, { item }) => $.run(push(CrmRoute.Deal({ params: { id: item } }))),
		RequestedNewDeal: ($) => $.model.creating !== null ? $.model : $.evolve({ creating: { error: null, busy: false, key: $.model.opened + 1 }, opened: (n) => n + 1 }),
		ClosedNewDeal: ($) => $.evolve({ creating: null }),
		SubmittedNewDeal: ($, { deal }) => $.evolve({ creating: (c) => (c === null ? c : { ...c, busy: true, error: null }) })
			.run(AddDeal.make({ deal }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededCreateDeal: ($, { id, name }) => $.send(ToastProvider, showToast({ id: `created:${id}`, title: `Added ${name}`, variant: "success" })).evolve({ creating: null, query: "" }),
		FailedCreateDeal: ($, { reason }) => $.evolve({ creating: (c) => (c === null ? c : { ...c, busy: false, error: reason }) }),
		ClickedExport: ($) => {
			const { shown, label } = shownDeals($.model, $.props, $.queries)
			const companies = new Map(AsyncResult.getOrElse($.queries.companies, () => []).map((c) => [c.id, c.name]))
			const csv = toCsv(["Deal", "Company", "Stage", "Amount", "Weighted", "Owner", "Close date", "Source", "Next step"], shown.map((item) => [
				item.title, companies.get(String(item.values["company"])) ?? "", stageLabel(String(item.values["stage"])), item.values["amount"] as number | null,
				item.values["weighted"] as number | null, teammateName(String(item.values["owner"])), String(item.values["closeDate"] ?? ""),
				String(item.values["source"] ?? ""), (item.values["nextStep"] as string | null) ?? "",
			]))
			return $.run(DownloadDeals.make({ name: `deals-${label.toLowerCase().replace(/[^a-z0-9]+/gu, "-")}.csv`, csv }))
		},
		ClickedRetry: ($) => $.run(ReloadCrm.make()),
	},
	view: (h, model) => {
		const today = localDate(h.props.now)
		const deals = AsyncResult.getOrElse(h.queries.deals, () => [])
		const companies = AsyncResult.getOrElse(h.queries.companies, () => [])
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const loading = !AsyncResult.isSuccess(h.queries.deals) || !AsyncResult.isSuccess(h.queries.views)
		const saved = savedView(views, h.props.view)
		const view = draftOf(model, h.props) ?? saved?.view
		const fields = dealFields(companies)
		const { records, shown, label } = shownDeals(model, h.props, h.queries)
		const total = shown.reduce((s, i) => s + ((i.values["amount"] as number | null) ?? 0), 0)
		const weightedTotal = shown.reduce((s, i) => s + ((i.values["weighted"] as number | null) ?? 0), 0)
		const creating = model.creating
		const table = () => DataGrid(h, {
			key: `deals:${saved?.id ?? "unsaved"}`,
			props: {
				label: "Deals", agentId: "crm-deals-table", records, fields, view: view ?? {}, outcomes: model.outcomes,
				title: { label: "Deal", width: 260, editable: true }, openable: true, resizable: true, hideable: true, create: "New deal", density: "comfortable",
				shortcuts: [{ key: "s", field: "stage" }, { key: "o", field: "owner" }], loading, locale: localeOf(h, undefined) ?? "en-US",
				empty: model.query !== "" || model.range !== null
					? { title: "No deals match", hint: "Clear the search or the close dates." }
					: { title: "No deals in this view", hint: "Change the filter, or add a deal." },
			},
			onEmit: only({
				RequestedEdit: (e) => DealsPageMessage.RequestedEdit(e),
				RequestedOpen: ({ item }) => DealsPageMessage.RequestedOpen({ item }),
				RequestedCreate: () => DealsPageMessage.RequestedNewDeal(),
				RequestedView: ({ view }) => DealsPageMessage.RequestedView({ view }),
			}),
		})
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR,
				trail: [{ label: "Sales", href: CrmRoute.print(CrmRoute.Pipeline()) }, { label: "Deals", href: CrmRoute.print(CrmRoute.Deals()) }, { label }],
				actions: [
					h.div.attrs(sx(styles.search)).children(Input(h, { style: frame.control }).attrs({ type: "search", "aria-label": "Search deals", placeholder: "Search deals…" })
						.value(model.query).on("input", ({ value }) => DealsPageMessage.SearchedDeals({ query: value }))),
					Button(h, { size: "sm" }).attrs({ "aria-label": "Export CSV", title: "Download what’s shown as CSV" }).on("click", DealsPageMessage.ClickedExport())
						.children(FrameIcon(h, "download"), h.span.attrs(sx(styles.label)).children("Export")),
					Button(h, { tone: "primary", size: "sm" }).attrs({ "aria-label": "New deal" }).on("click", DealsPageMessage.RequestedNewDeal())
						.children(FrameIcon(h, "plus"), h.span.attrs(sx(styles.label)).children("New deal")),
				],
			}),
			view !== undefined && h.div.attrs(sx(styles.toolbar)).children(ViewToolbar(h, {
				props: { label: "Deals", agentId: "crm-deals-view", fields, view, views, active: saved?.id ?? null, layouts: ["table"],
					count: loading ? undefined : { shown: shown.length, total: deals.length, noun: { one: "deal", other: "deals" } }, locale: localeOf(h, undefined) ?? "en-US" },
				onEmit: only({
					RequestedView: ({ view }) => DealsPageMessage.RequestedView({ view }),
					RequestedSelectView: ({ view }) => DealsPageMessage.SelectedView({ view }),
					RequestedSaveView: ({ view, label, config }) => DealsPageMessage.RequestedSaveView({ view, label, config }),
					RequestedDeleteView: ({ view }) => DealsPageMessage.RequestedDeleteView({ view }),
					RequestedRenameView: ({ view: id, label }) => {
						const renamed = views.find((v) => v.id === id)
						return renamed === undefined ? undefined : DealsPageMessage.RequestedSaveView({ view: id, label, config: renamed.view })
					},
				}),
			})),
			h.div.attrs(sx(styles.filters)).children(
				DateRangePicker(h, {
					props: { label: "Close date", hideLabel: true, value: model.range, today, locale: localeOf(h, undefined) ?? "en-US", placeholder: "Any close date",
						presets: ["this-month", "last-month", "this-quarter", "last-quarter", "last-30"] },
					onEmit: { RequestedChange: ({ value }) => DealsPageMessage.PickedRange({ range: value }) },
				}),
				model.range !== null && Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Clear close dates ${formatRange(model.range, localeOf(h, undefined) ?? "en-US")}` })
					.on("click", DealsPageMessage.ClearedRange()).children("Clear"),
				h.p.attrs({ "aria-live": "polite", ...sx(liveRegion.quiet, styles.summary) }).children(
					!loading ? [h.span.children(h.span.attrs(sx(styles.figure)).children(moneyShort(total, localeOf(h, undefined) ?? "en-US")), " total"),
					weightedTotal > 0 && h.span.children(h.span.attrs(sx(styles.figure)).children(moneyShort(weightedTotal, localeOf(h, undefined) ?? "en-US")), " weighted")] : null,
				),
			),
			h.div.attrs(sx(styles.stage)).children(QueryView(h, AsyncResult.all({ deals: h.queries.deals, views: h.queries.views }), {
				label: "Loading deals",
				fill: true,
				loading: () => table(),
				copy: { Unreachable: "Couldn’t load deals." },
				retry: DealsPageMessage.ClickedRetry(),
				ready: () => view === undefined
					? h.p.attrs(sx(frame.hint)).children("This view doesn’t exist. Pick another in the sidebar.")
					: table(),
			})),
			creating !== null && NewDealDialog(h, {
				key: `new-deal:${creating.key}`,
				props: { stage: "lead", companies: companies.map((c) => ({ id: c.id, name: c.name })), closeDate: addDays(today, 30), today, owner: me.id, error: creating.error, busy: creating.busy },
				onEmit: { RequestedSubmit: ({ deal }) => DealsPageMessage.SubmittedNewDeal({ deal }), RequestedClose: () => DealsPageMessage.ClosedNewDeal() },
			}),
		)
	},
})

/** The deals the grid shows: the search and the close dates first, then the view's filter. */
const shownDeals = (
	model: DealsPageModel,
	props: DealsPageProps,
	queries: { readonly deals: AsyncResult.AsyncResult<ReadonlyArray<Deal>, unknown>; readonly companies: AsyncResult.AsyncResult<ReadonlyArray<Company>, unknown>; readonly views: AsyncResult.AsyncResult<ReadonlyArray<SavedView>, unknown> },
) => {
	const deals = AsyncResult.getOrElse(queries.deals, () => [])
	const companies = AsyncResult.getOrElse(queries.companies, () => [])
	const views = AsyncResult.getOrElse(queries.views, () => [])
	const saved = savedView(views, props.view)
	const view = draftOf(model, props) ?? saved?.view
	const needle = model.query.trim().toLowerCase()
	const companyName = new Map(companies.map((c) => [c.id, c.name]))
	const records: ReadonlyArray<Item> = deals
		.filter((d) => model.range === null || (d.closeDate >= model.range.start && d.closeDate <= model.range.end))
		.filter((d) => needle === "" || `${d.name} ${companyName.get(d.company) ?? ""}`.toLowerCase().includes(needle))
		.map((d) => dealItem(d, dealHref(d.id), null))
	const shown = view === undefined ? records : filterItems(records, view.filter, dealFields(companies))
	const label = saved?.label ?? (AsyncResult.isSuccess(queries.views) ? "View not found" : "Deals")
	return { records, shown, label }
}

/** The page with its queries and Commands, over the root's `Crm`. */
export const DealsPage = DealsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListDeals.layer, ListCompanies.layer, ListViews.layer, UpdateDeal.layer, AddDeal.layer, SaveDealView.layer, DeleteDealView.layer).pipe(Layer.provide(CrmLive)),
))
