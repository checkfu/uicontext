import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { buttonStyle } from "../../../Button.ts"
import { accepted, Outcome, pending, refused } from "../../../domain/Outcome.ts"
import { type Item, Value, View, viewOf } from "../../../domain/Record.ts"
import { Input } from "../../../FormControls.ts"
import { Edit } from "../../../Property.ts"
import { QueryView } from "../../../QueryView.ts"
import { DataGrid } from "../../../DataGrid.ts"
import { sx } from "../../../Sx.ts"
import { space } from "../../../tokens.stylex.ts"
import { frame, PageBar, FrameIcon } from "../../../AppFrame.ts"
import { companyFields, companyItem, CrmTag, personFields, personItem, RecordKind } from "../domain/Crm.ts"
import { ListCompanies } from "../queries/ListCompanies.ts"
import { ListDeals } from "../queries/ListDeals.ts"
import { ListPeople } from "../queries/ListPeople.ts"
import { ReloadCrm } from "../queries/ReloadCrm.ts"
import { companyHref, CrmRoute, personHref, SIDEBAR } from "../routes.ts"
import { Crm, CrmLive } from "../services/Crm.ts"
import { only } from "../../../Emit.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// The companies or the people, in a grid: search, sort by any column, edit in place, and open one
// on its own page. Enrichment's columns say where their values came from.

export const RecordListMessage = UiSchema.TaggedEnum({
	SearchedRecords: { query: Schema.String },
	RequestedView: { view: View },
	RequestedEdit: Edit.fields,
	SucceededEditRecord: { request: Schema.String },
	FailedEditRecord: { request: Schema.String, reason: Schema.String },
	RequestedOpen: { item: Schema.String },
	ClickedRetry: {},
})

export class EditRecord extends Command.Service<EditRecord>()("crm/EditRecord", {
	args: { request: Schema.String, kind: RecordKind, id: Schema.String, key: Schema.String, value: Value },
	success: RecordListMessage,
	mode: "queue",
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ request, kind, id, key, value }) =>
		crm.update({ kind, id, key, value }).pipe(Effect.match({
			onSuccess: () => RecordListMessage.SucceededEditRecord({ request }),
			onFailure: (error) => RecordListMessage.FailedEditRecord({ request, reason: error._tag === "CrmRefused" ? error.reason : "This record no longer exists." }),
		}))))
}

const styles = stylex.create({
	search: { width: "min(100%, 15rem)", minWidth: 0 },
	stage: { position: "relative", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflow: "hidden", paddingTop: space.xs },
	label: { display: { default: "inline", "@container (max-width: 560px)": "none" } },
})

const RecordListProps = Schema.Struct({ kind: Schema.Literals(["company", "person"]) })

export const RecordListNoDeps = Html.component({
	name: "RecordList",
	props: RecordListProps,
	model: Schema.Struct({ query: Schema.String, view: Schema.NullOr(View), outcomes: Schema.Array(Outcome) }),
	message: RecordListMessage,
	reads: { locale: localeSource },
	queries: {
		companies: { query: ListCompanies, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
		deals: { query: ListDeals, args: () => ({}) },
	},
	restore: (model) => ({ ...model, outcomes: [] }),
}).make({
	init: () => ({ query: "", view: null, outcomes: [] }),
	update: {
		SearchedRecords: ($, { query }) => $.evolve({ query }),
		RequestedView: ($, { view }) => $.evolve({ view }),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
				.run(EditRecord.make({ request, kind: $.props.kind, id: item, key, value }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededEditRecord: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEditRecord: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		RequestedOpen: ($, { item }) => $.run(Router.push(CrmRoute, $.props.kind === "company" ? CrmRoute.Company({ params: { id: item } }) : CrmRoute.Person({ params: { id: item } })).pipe(Command.asNoop)),
		ClickedRetry: ($) => $.run(ReloadCrm.make()),
	},
	view: (h, model) => {
		const { kind } = h.props
		const companies = AsyncResult.getOrElse(h.queries.companies, () => [])
		const people = AsyncResult.getOrElse(h.queries.people, () => [])
		const deals = AsyncResult.getOrElse(h.queries.deals, () => [])
		const primary: AsyncResult.AsyncResult<unknown, unknown> = kind === "company" ? h.queries.companies : h.queries.people
		const loading = !AsyncResult.isSuccess(primary)
		const needle = model.query.trim().toLowerCase()
		const headcount = new Map<string, number>()
		for (const p of people) if (p.company !== null) headcount.set(p.company, (headcount.get(p.company) ?? 0) + 1)
		const companyName = new Map(companies.map((c) => [c.id, c.name]))
		const records: ReadonlyArray<Item> = kind === "company"
			? companies.filter((c) => needle === "" || `${c.name} ${c.domain} ${c.industry}`.toLowerCase().includes(needle))
				.map((c) => companyItem(c, companyHref(c.id), deals, headcount.get(c.id) ?? 0))
			: people.filter((p) => needle === "" || `${p.name} ${p.email} ${p.title} ${companyName.get(p.company ?? "") ?? ""}`.toLowerCase().includes(needle))
				.map((p) => personItem(p, personHref(p.id)))
		const fields = kind === "company" ? companyFields : personFields(companies)
		const noun = kind === "company" ? "Companies" : "People"
		const view = model.view ?? viewOf({ sort: [{ key: kind === "company" ? "openDeals" : "lastTouch", direction: "desc" }] })
		const table = () => DataGrid(h, {
			key: kind,
			props: {
				label: noun, agentId: `crm-${kind}-table`, records, fields, view, outcomes: model.outcomes,
				title: { label: kind === "company" ? "Company" : "Name", width: 240, editable: true }, openable: true, resizable: true, hideable: true,
				density: "comfortable", selectable: false, loading, locale: localeOf(h, undefined) ?? "en-US",
				empty: needle === "" ? { title: kind === "company" ? "No companies yet" : "No people yet", hint: kind === "company" ? "Companies appear as you add deals." : "Import contacts from a spreadsheet to start." }
					: { title: `No ${noun.toLowerCase()} match “${model.query.trim()}”`, hint: "Try a name, an email or a domain." },
			},
			onEmit: only({
				RequestedEdit: (e) => RecordListMessage.RequestedEdit(e),
				RequestedOpen: ({ item }) => RecordListMessage.RequestedOpen({ item }),
				RequestedView: ({ view }) => RecordListMessage.RequestedView({ view }),
			}),
		})
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR,
				trail: [{ label: "Sales", href: CrmRoute.print(CrmRoute.Pipeline()) }, { label: noun }],
				actions: [
					h.div.attrs(sx(styles.search)).children(Input(h, { style: frame.control }).attrs({ type: "search", "aria-label": `Search ${noun.toLowerCase()}`, placeholder: `Search ${noun.toLowerCase()}…` })
						.value(model.query).on("input", ({ value }) => RecordListMessage.SearchedRecords({ query: value }))),
					kind === "person" && h.a.attrs({ href: CrmRoute.print(CrmRoute.Import()), "aria-label": "Import contacts", ...sx(...buttonStyle({ size: "sm" })) })
						.children(FrameIcon(h, "upload"), h.span.attrs(sx(styles.label)).children("Import")),
				],
			}),
			h.div.attrs(sx(styles.stage)).children(QueryView(h, primary, {
				label: `Loading ${noun.toLowerCase()}`,
				loading: () => table(),
				copy: { Unreachable: `Couldn’t load ${noun.toLowerCase()}.` },
				retry: RecordListMessage.ClickedRetry(),
				ready: () => table(),
			})),
		)
	},
})

export const RecordList = RecordListNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListCompanies.layer, ListPeople.layer, ListDeals.layer, EditRecord.layer).pipe(Layer.provide(CrmLive)),
))
