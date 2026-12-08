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
import { count, money, monthYear } from "../../components/format.ts"
import { Facts, profile, satisfactionOf, TicketSections } from "../../components/Profile.ts"
import { DirectoryTable, directory } from "../../components/Directory.ts"
import { planLabels } from "../../domain/Helpdesk.ts"
import { GetOrg } from "../../queries/GetOrg.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { customerHref, HelpdeskRoute, SIDEBAR } from "../../routes.ts"
import { HelpdeskLive } from "../../services/Helpdesk.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/orgs/:id`: one organization. Its plan, seats and what it has paid, the team's notes about it, its
// people, and every ticket they've opened: what the account looks like from support.

const OrgPageMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

export const OrgPageNoDeps = Html.component({
	name: "OrgPage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({}),
	message: OrgPageMessage,
	reads: { locale: localeSource },
	queries: { detail: { query: GetOrg, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({}),
	update: { ClickedRetry: ($) => $.run(ReloadDesk.make()) },
	view: (h) => {
		const result = h.queries.detail
		const locale = localeOf(h, undefined) ?? "en-US"
		const name = AsyncResult.isSuccess(result) ? result.value.org.name : "Organization"
		const back = HelpdeskRoute.print(HelpdeskRoute.Orgs())
		const missing = AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "HelpdeskNotFound")
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Organizations", href: back }, { label: name }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(profile.body)).children(missing
				? [EmptyState(h, { headingLevel: 2, title: "This organization doesn’t exist", hint: "It may have been deleted, or the link is mistyped.", actions: [h.a.attrs({ href: back }).children("Back to organizations")] })]
				: QueryView(h, result, {
				label: "Loading organization",
				fill: true,
				loading: () => [SkeletonList(h, { label: "Loading organization", shape: "text", count: 6 })],
				copy: { Unreachable: "Couldn’t load this organization." },
				retry: OrgPageMessage.ClickedRetry(),
				ready: ({ org, people, tickets }) => [
					h.div.key("head").attrs(sx(profile.head)).children(h.div.attrs(sx(profile.headText)).children(
						h.h1.attrs(sx(profile.title)).children(org.name),
						h.p.attrs(sx(profile.sub)).children(`${org.domain} · Customer since ${monthYear(org.since, locale)}`),
					)),
					Facts(h, `About ${org.name}`, [
						["Plan", `${planLabels[org.plan]} · ${count(org.seats, "seat", "seats", locale)}`],
						["Lifetime value", money(org.lifetimeValue, locale)],
						["Tickets", String(tickets.length)],
						["Satisfaction", satisfactionOf(tickets)],
					]),
					org.notes !== "" && h.p.key("notes").attrs(sx(profile.notes)).children(org.notes),
					h.section.key("people").attrs({ "aria-labelledby": "org-people", ...sx(profile.section) }).children(
						h.h2.attrs({ id: "org-people", ...sx(profile.sectionTitle) }).children(`People · ${people.length}`),
						people.length === 0
							? h.p.attrs(sx(profile.sub)).children("No one from here has written in yet.")
							: DirectoryTable(h, {
								label: `People at ${org.name}`,
								columns: [{ label: "Name" }, { label: "Role", optional: true }, { label: "Tickets", end: true }],
								rows: people.map((p) => ({ key: p.id, cells: [
									h.a.attrs({ href: customerHref(p.id), ...sx(directory.link) }).children(
										Avatar(h, { id: p.id, name: p.name, size: "sm", decorative: true }),
										h.span.attrs(sx(directory.linkText)).children(h.span.attrs(sx(directory.ellipsis)).children(p.name), h.span.attrs(sx(directory.quiet, directory.ellipsis)).children(p.email)),
									),
									p.title,
									String(tickets.filter((t) => t.requester === p.id).length),
								] })),
							}),
					),
					...TicketSections(h, tickets, h.props.now, org.name),
				],
			}))),
		)
	},
})

export const OrgPage = OrgPageNoDeps.pipe(Component.provide(GetOrg.layer.pipe(Layer.provide(HelpdeskLive))))
