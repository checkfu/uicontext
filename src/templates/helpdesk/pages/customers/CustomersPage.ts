import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Avatar } from "../../../../Avatar.ts"
import { Input } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { DirectoryTable, directory } from "../../components/Directory.ts"
import { since } from "../../../shared/clock.ts"
import { count } from "../../components/format.ts"
import { isActive } from "../../domain/Helpdesk.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ListOrgs } from "../../queries/ListOrgs.ts"
import { ListTickets } from "../../queries/ListTickets.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { customerHref, orgHref, SIDEBAR } from "../../routes.ts"
import { HelpdeskLive } from "../../services/Helpdesk.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/customers`: everyone who has written in, with their organization, how many of their tickets are
// open and when they last wrote. Searched by name, email or organization.

const CustomersPageMessage = UiSchema.TaggedEnum({ SearchedCustomers: { query: Schema.String }, ClickedRetry: {} })

const CustomersPageAgent = Agent.contract({
	component: "CustomersPage", message: CustomersPageMessage, id: () => "helpdesk-customers", label: () => "Customers",
	snapshot: { schema: Schema.Struct({ search: Schema.String }), from: (model: { readonly query: string }) => ({ search: model.query }) },
	actions: { SearchedCustomers: { description: "Search customers by name, email or organization" } },
})

export const CustomersPageNoDeps = Html.component({
	name: "CustomersPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ query: Schema.String }),
	message: CustomersPageMessage,
	reads: { locale: localeSource },
	queries: {
		customers: { query: ListCustomers, args: () => ({}) },
		orgs: { query: ListOrgs, args: () => ({}) },
		tickets: { query: ListTickets, args: () => ({}) },
	},
}).make({
	init: () => ({ query: "" }),
	subscriptions: ($) => [CustomersPageAgent($)],
	update: {
		SearchedCustomers: ($, { query }) => $.evolve({ query }),
		ClickedRetry: ($) => $.run(ReloadDesk.make()),
	},
	view: (h, model) => {
		const result = AsyncResult.all({ customers: h.queries.customers, tickets: h.queries.tickets })
		const loaded = AsyncResult.isSuccess(result)
		const customers = AsyncResult.getOrElse(h.queries.customers, () => [])
		const orgs = new Map(AsyncResult.getOrElse(h.queries.orgs, () => []).map((o) => [o.id, o]))
		const tickets = AsyncResult.getOrElse(h.queries.tickets, () => [])
		const needle = model.query.trim().toLowerCase()
		const shown = customers
			.filter((c) => needle === "" || `${c.name} ${c.email} ${orgs.get(c.org ?? "")?.name ?? ""}`.toLowerCase().includes(needle))
			.map((c) => {
				const theirs = tickets.filter((t) => t.requester === c.id)
				return { c, open: theirs.filter((t) => isActive(t.status)).length, all: theirs.length, last: theirs.reduce<string | null>((a, t) => (a === null || t.createdAt > a ? t.createdAt : a), null) }
			})
			.sort((a, b) => (b.last ?? "").localeCompare(a.last ?? ""))
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Customers" }, { label: "People" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(directory.body)).children(
				h.div.attrs(sx(directory.head)).children(
					h.div.children(
						h.h1.attrs(sx(directory.title)).children("People"),
						h.p.attrs(sx(directory.sub)).children(loaded ? count(customers.length, "person", "people", localeOf(h, undefined) ?? "en-US") : AsyncResult.isFailure(result) ? "" : "Loading…"),
					),
					h.div.attrs(sx(directory.search)).children(Input(h, { style: frame.control }).attrs({ type: "search", "aria-label": "Search people", placeholder: "Search by name, email or org…", autocomplete: "off" })
						.value(model.query).on("input", ({ value }) => CustomersPageMessage.SearchedCustomers({ query: value }))),
				),
				QueryView(h, result, {
					label: "Loading people",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading people", shape: "rows", count: 8 }),
					isEmpty: (v) => v.customers.length === 0,
					empty: () => EmptyState(h, { headingLevel: 2, title: "No customers yet", hint: "People show here once they write in by email, chat or the web form." }),
					copy: { Unreachable: "Couldn’t load people." },
					retry: CustomersPageMessage.ClickedRetry(),
					ready: () => shown.length === 0
							? EmptyState(h, { headingLevel: 2, title: "No one matches", hint: `Nobody’s name, email or organization has “${model.query.trim()}”.` })
							: DirectoryTable(h, {
								label: "People",
								columns: [{ label: "Name" }, { label: "Organization", optional: true }, { label: "Open", end: true }, { label: "Tickets", end: true, optional: true }, { label: "Last wrote", end: true, optional: true }],
								rows: shown.map(({ c, open, all, last }) => ({
									key: c.id,
									cells: [
										h.a.attrs({ href: customerHref(c.id), ...sx(directory.link) }).children(
											Avatar(h, { id: c.id, name: c.name, size: "sm", decorative: true }),
											h.span.attrs(sx(directory.linkText)).children(h.span.attrs(sx(directory.ellipsis)).children(c.name), h.span.attrs(sx(directory.quiet, directory.ellipsis)).children(c.email)),
										),
										c.org === null || !orgs.has(c.org) ? "—" : h.a.attrs({ href: orgHref(c.org), ...sx(directory.link) }).children(h.span.attrs(sx(directory.ellipsis)).children(orgs.get(c.org)!.name)),
										String(open),
										String(all),
										last === null ? "—" : since(last, h.props.now, localeOf(h, undefined) ?? "en-US"),
									],
								})),
							}),
				}),
			)),
		)
	},
})

export const CustomersPage = CustomersPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListCustomers.layer, ListOrgs.layer, ListTickets.layer).pipe(Layer.provide(HelpdeskLive))))

