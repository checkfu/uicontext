import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../Avatar.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { money, theirTime } from "../../components/format.ts"
import { Facts, profile, satisfactionOf, TicketSections } from "../../components/Profile.ts"
import { planLabels } from "../../domain/Helpdesk.ts"
import { GetCustomer } from "../../queries/GetCustomer.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { HelpdeskRoute, orgHref, SIDEBAR } from "../../routes.ts"
import { HelpdeskLive } from "../../services/Helpdesk.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/customers/:id`: one customer. Who they are and where (their local time, for when to expect an
// answer), their organization and plan, how satisfied they've been, and every ticket they've opened.

const CustomerPageMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

export const CustomerPageNoDeps = Html.component({
	name: "CustomerPage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({}),
	message: CustomerPageMessage,
	reads: { locale: localeSource },
	queries: { detail: { query: GetCustomer, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({}),
	update: { ClickedRetry: ($) => $.run(ReloadDesk.make()) },
	view: (h) => {
		const result = h.queries.detail
		const locale = localeOf(h, undefined) ?? "en-US"
		const name = AsyncResult.isSuccess(result) ? result.value.customer.name : "Customer"
		const back = HelpdeskRoute.print(HelpdeskRoute.Customers())
		const missing = AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "HelpdeskNotFound")
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "People", href: back }, { label: name }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(profile.body)).children(missing
				? [EmptyState(h, { headingLevel: 2, title: "This customer doesn’t exist", hint: "They may have been deleted, or the link is mistyped.", actions: [h.a.attrs({ href: back }).children("Back to people")] })]
				: QueryView(h, result, {
				label: "Loading customer",
				fill: true,
				loading: () => [SkeletonList(h, { label: "Loading customer", shape: "text", count: 6 })],
				copy: { Unreachable: "Couldn’t load this customer." },
				retry: CustomerPageMessage.ClickedRetry(),
				ready: ({ customer, org, tickets }) => [
					h.div.key("head").attrs(sx(profile.head)).children(
						Avatar(h, { id: customer.id, name: customer.name, size: "lg", decorative: true }),
						h.div.attrs(sx(profile.headText)).children(
							h.h1.attrs(sx(profile.title)).children(customer.name),
							h.p.attrs(sx(profile.sub)).children(customer.title, org !== null && " at ", org !== null && h.a.attrs({ href: orgHref(org.id), ...sx(profile.link) }).children(org.name)),
							h.p.attrs(sx(profile.sub)).children([customer.email, customer.phone].filter((x) => x !== null).join(" · ")),
						),
					),
					Facts(h, `About ${customer.name}`, [
						["Local time", `${theirTime(h.props.now, customer.timeZone, locale)} · ${customer.city}`],
						["Plan", org === null ? "None" : planLabels[org.plan]],
						["Lifetime value", org === null ? "—" : money(org.lifetimeValue, locale)],
						["Satisfaction", satisfactionOf(tickets)],
					]),
					...TicketSections(h, tickets, h.props.now, customer.name),
				],
			}))),
		)
	},
})

export const CustomerPage = CustomerPageNoDeps.pipe(Component.provide(GetCustomer.layer.pipe(Layer.provide(HelpdeskLive))))

