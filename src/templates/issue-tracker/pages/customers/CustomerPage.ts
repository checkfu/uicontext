import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatMoney } from "../../../../domain/Format.ts"
import { GlyphView } from "../../../../Glyph.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { ago } from "../../components/ago.ts"
import { customerSummary, emptyCustomers, tierLabel } from "../../domain/Customers.ts"
import { statusGlyph } from "../../domain/Issue.ts"
import { emptyWorkspace, personName } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListCustomers } from "../../queries/Customers.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, issueHref, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { AiMenu } from "../../components/AiMenu.ts"

// `/customers/:id`: one customer: their plan, what they pay and who looks after them, then every
// request they made, newest first, each with the issue it's on and where that issue stands.

export const CustomerPageMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

const styles = stylex.create({
	body: { width: "100%", maxWidth: 760, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, boxSizing: "border-box", display: "grid", gap: space.lg },
	contents: { display: "contents" },
	name: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold },
	facts: { display: "grid", gridTemplateColumns: "max-content minmax(0, 1fr)", columnGap: space.xl, rowGap: space.xs, margin: 0, fontSize: font.sm },
	term: { color: color.muted },
	value: { margin: 0, color: color.fg },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	row: { display: "grid", gap: space.xs, paddingBlock: space.sm, paddingInline: space.md, borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	issue: { display: "flex", alignItems: "center", gap: space.sm, color: color.fg, fontSize: font.sm, fontWeight: weight.medium, textDecoration: "none", textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, textUnderlineOffset: 3, minWidth: 0 },
	key: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	said: { margin: 0, fontSize: font.sm, color: color.fg, overflowWrap: "anywhere" },
	meta: { margin: 0, color: color.muted, fontSize: font.xs },
})

const usd = (n: number) => formatMoney(n, "USD", { maximumFractionDigits: 0 })

export const CustomerPageNoDeps = Html.component({
	name: "CustomerPage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({}),
	message: CustomerPageMessage,
	queries: { customers: { query: ListCustomers, args: () => ({}) }, issues: { query: ListIssues, args: () => ({}) }, workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: { ClickedRetry: ($) => $.run(ReloadIssues.make()) },
	view: (h) => {
		const data = AsyncResult.getOrElse(h.queries.customers, () => emptyCustomers)
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const { states } = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const customer = data.customers.find((c) => c.id === h.props.id)
		const customersHref = IssueTrackerRoute.print(IssueTrackerRoute.Customers())
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, heading: false, trail: [{ label: "Customers", href: customersHref }, { label: customer?.name ?? "Customer" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				QueryView(h, AsyncResult.all({ customers: h.queries.customers, issues: h.queries.issues }), {
					label: "Loading the customer",
					loading: () => SkeletonList(h, { label: "Loading the customer", shape: "rows", count: 4 }),
					isEmpty: () => customer === undefined,
					empty: () => EmptyState(h, { headingLevel: 2, title: "Customer not found", hint: "They may have been removed.", actions: [h.a.attrs({ href: customersHref }).children("All customers")] }),
					copy: { Unreachable: "Couldn’t load the customer." },
					retry: CustomerPageMessage.ClickedRetry(),
					ready: () => {
						if (customer === undefined) return null
						const summary = customerSummary(customer.id, data, issues, states)
						const fact = (term: string, value: string) => [h.dt.attrs(sx(styles.term)).children(term), h.dd.attrs(sx(styles.value)).children(value)]
						return h.div.attrs(sx(styles.contents)).children(
							h.h1.attrs(sx(styles.name)).children(customer.name),
							h.dl.attrs(sx(styles.facts)).children(
								...fact("Plan", tierLabel[customer.tier]),
								...fact("A year", usd(customer.revenue)),
								...fact("Owner", personName(customer.owner)),
								...fact("Domain", customer.domain),
								...fact("Issues", `${summary.issues} asked for, ${summary.open} still open`),
							),
							AiMenu(h, { key: `ai:${customer.id}`, props: { entity: "customer", ref: customer.id, label: customer.name } }),
							h.h2.attrs(sx(styles.heading)).children("Requests"),
							summary.requests.length === 0
								? h.p.attrs(sx(styles.meta)).children("They haven’t asked for anything yet.")
								: h.ul.attrs({ "aria-label": "Requests", ...sx(styles.list) }).children(...summary.requests.map((r) => {
									const issue = issues.find((i) => i.id === r.issue)
									const glyph = statusGlyph(states, issue?.values["status"])
									return h.li.key(r.id).attrs(sx(styles.row)).children(
										h.a.attrs({ href: issueHref(r.issue), ...sx(styles.issue) }).children(
											glyph === undefined ? null : GlyphView(h, glyph),
											h.span.attrs(sx(styles.key)).children(r.issue),
											issue?.title ?? "",
										),
										h.p.attrs({ dir: "auto", ...sx(styles.said) }).children(r.body),
										h.p.attrs(sx(styles.meta)).children(`Logged by ${personName(r.author)} ${ago(r.at, h.props.now)}`),
									)
								})),
						)
					},
				}),
			)),
		)
	},
})

export const CustomerPage = CustomerPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListCustomers.layer, ListIssues.layer, GetWorkspace.layer).pipe(Layer.provide(IssuesLive))))
