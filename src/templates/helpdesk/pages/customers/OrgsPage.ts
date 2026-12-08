import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Input } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { DirectoryTable, directory } from "../../components/Directory.ts"
import { count, money } from "../../components/format.ts"
import { isActive, planLabels } from "../../domain/Helpdesk.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ListOrgs } from "../../queries/ListOrgs.ts"
import { ListTickets } from "../../queries/ListTickets.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { orgHref, SIDEBAR } from "../../routes.ts"
import { HelpdeskLive } from "../../services/Helpdesk.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/orgs`: the businesses customers belong to, biggest accounts first: plan, seats, what they've
// paid, and how many of their tickets are open now.

const OrgsPageMessage = UiSchema.TaggedEnum({ SearchedOrgs: { query: Schema.String }, ClickedRetry: {} })

const OrgsPageAgent = Agent.contract({
	component: "OrgsPage", message: OrgsPageMessage, id: () => "helpdesk-orgs", label: () => "Organizations",
	snapshot: { schema: Schema.Struct({ search: Schema.String }), from: (model: { readonly query: string }) => ({ search: model.query }) },
	actions: { SearchedOrgs: { description: "Search organizations by name or domain" } },
})

export const OrgsPageNoDeps = Html.component({
	name: "OrgsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ query: Schema.String }),
	message: OrgsPageMessage,
	reads: { locale: localeSource },
	queries: {
		orgs: { query: ListOrgs, args: () => ({}) },
		customers: { query: ListCustomers, args: () => ({}) },
		tickets: { query: ListTickets, args: () => ({}) },
	},
}).make({
	init: () => ({ query: "" }),
	subscriptions: ($) => [OrgsPageAgent($)],
	update: {
		SearchedOrgs: ($, { query }) => $.evolve({ query }),
		ClickedRetry: ($) => $.run(ReloadDesk.make()),
	},
	view: (h, model) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const result = AsyncResult.all({ orgs: h.queries.orgs, tickets: h.queries.tickets })
		const loaded = AsyncResult.isSuccess(result)
		const orgs = AsyncResult.getOrElse(h.queries.orgs, () => [])
		const customers = AsyncResult.getOrElse(h.queries.customers, () => [])
		const tickets = AsyncResult.getOrElse(h.queries.tickets, () => [])
		const needle = model.query.trim().toLowerCase()
		const shown = orgs
			.filter((o) => needle === "" || `${o.name} ${o.domain}`.toLowerCase().includes(needle))
			.map((o) => {
				const people = customers.filter((c) => c.org === o.id).map((c) => c.id)
				return { o, people: people.length, open: tickets.filter((t) => people.includes(t.requester) && isActive(t.status)).length }
			})
			.sort((a, b) => b.o.lifetimeValue - a.o.lifetimeValue)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Customers" }, { label: "Organizations" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(directory.body)).children(
				h.div.attrs(sx(directory.head)).children(
					h.div.children(
						h.h1.attrs(sx(directory.title)).children("Organizations"),
						h.p.attrs(sx(directory.sub)).children(loaded ? count(orgs.length, "organization", "organizations", locale) : AsyncResult.isFailure(result) ? "" : "Loading…"),
					),
					h.div.attrs(sx(directory.search)).children(Input(h, { style: frame.control }).attrs({ type: "search", "aria-label": "Search organizations", placeholder: "Search by name or domain…", autocomplete: "off" })
						.value(model.query).on("input", ({ value }) => OrgsPageMessage.SearchedOrgs({ query: value }))),
				),
				QueryView(h, result, {
					label: "Loading organizations",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading organizations", shape: "rows", count: 8 }),
					isEmpty: (v) => v.orgs.length === 0,
					empty: () => EmptyState(h, { headingLevel: 2, title: "No organizations yet", hint: "Organizations show here once their people write in." }),
					copy: { Unreachable: "Couldn’t load organizations." },
					retry: OrgsPageMessage.ClickedRetry(),
					ready: () => shown.length === 0
							? EmptyState(h, { headingLevel: 2, title: "No organization matches", hint: `No name or domain has “${model.query.trim()}”.` })
							: DirectoryTable(h, {
								label: "Organizations",
								columns: [{ label: "Name" }, { label: "Plan", optional: true }, { label: "Seats", end: true, optional: true }, { label: "Lifetime value", end: true }, { label: "People", end: true, optional: true }, { label: "Open", end: true, optional: true }],
								rows: shown.map(({ o, people, open }) => ({
									key: o.id,
									cells: [
										h.a.attrs({ href: orgHref(o.id), ...sx(directory.link) }).children(h.span.attrs(sx(directory.linkText)).children(
											h.span.attrs(sx(directory.ellipsis)).children(o.name), h.span.attrs(sx(directory.quiet, directory.ellipsis)).children(o.domain))),
										planLabels[o.plan],
										String(o.seats),
										money(o.lifetimeValue, locale),
										String(people),
										String(open),
									],
								})),
							}),
				}),
			)),
		)
	},
})

export const OrgsPage = OrgsPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListOrgs.layer, ListCustomers.layer, ListTickets.layer).pipe(Layer.provide(HelpdeskLive))))
