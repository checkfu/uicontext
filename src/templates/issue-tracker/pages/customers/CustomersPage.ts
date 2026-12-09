import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatMoney } from "../../../../domain/Format.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { customerSummary, emptyCustomers, tierLabel } from "../../domain/Customers.ts"
import { emptyWorkspace, personName } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListCustomers } from "../../queries/Customers.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { customerHref, IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"

// `/customers`: everyone the team builds for, biggest first: their plan, what they pay, who looks
// after them, and how many of the issues they asked for are still open.

export const CustomersPageMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 1080, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg }, boxSizing: "border-box" },
	table: { inlineSize: "100%", borderCollapse: "separate", borderSpacing: 0, fontSize: font.sm, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card },
	th: { textAlign: "start", fontWeight: weight.medium, color: color.muted, fontSize: font.xs, paddingBlock: space.sm, paddingInline: space.md, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	td: { paddingBlock: space.sm, paddingInline: space.md, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, whiteSpace: "nowrap" },
	num: { textAlign: "end", fontVariantNumeric: "tabular-nums" },
	wide: { display: { default: "table-cell", [narrow]: "none" } },
	name: { color: color.fg, fontWeight: weight.medium, textDecoration: "none", textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, textUnderlineOffset: 3 },
	themes: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg, textUnderlineOffset: 3 },
	domain: { display: "block", color: color.muted, fontSize: font.xs },
})

const usd = (n: number) => formatMoney(n, "USD", { maximumFractionDigits: 0 })

export const CustomersPageNoDeps = Html.component({
	name: "CustomersPage",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: CustomersPageMessage,
	queries: { customers: { query: ListCustomers, args: () => ({}) }, issues: { query: ListIssues, args: () => ({}) }, workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: { ClickedRetry: ($) => $.run(ReloadIssues.make()) },
	view: (h) => {
		const data = AsyncResult.getOrElse(h.queries.customers, () => emptyCustomers)
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const { states } = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const customers = [...data.customers].sort((a, b) => b.revenue - a.revenue)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Customers" }], actions: [h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Themes()), ...sx(styles.themes) }).children("Themes")] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				QueryView(h, AsyncResult.all({ customers: h.queries.customers, issues: h.queries.issues }), {
					label: "Loading customers",
					loading: () => SkeletonList(h, { label: "Loading customers", shape: "rows", count: 5 }),
					isEmpty: () => customers.length === 0,
					empty: () => EmptyState(h, { headingLevel: 2, title: "No customers yet", hint: "Customers come from your backend; requests tie them to issues." }),
					copy: { Unreachable: "Couldn’t load the customers." },
					retry: CustomersPageMessage.ClickedRetry(),
					ready: () => h.table.attrs(sx(styles.table)).children(
						h.thead.children(h.tr.children(
							h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Customer"),
							h.th.attrs({ scope: "col", ...sx(styles.th, styles.wide) }).children("Plan"),
							h.th.attrs({ scope: "col", ...sx(styles.th, styles.num) }).children("A year"),
							h.th.attrs({ scope: "col", ...sx(styles.th, styles.wide) }).children("Owner"),
							h.th.attrs({ scope: "col", ...sx(styles.th, styles.num) }).children("Requests"),
							h.th.attrs({ scope: "col", ...sx(styles.th, styles.num) }).children("Open"),
						)),
						h.tbody.children(...customers.map((c) => {
							const summary = customerSummary(c.id, data, issues, states)
							return h.tr.key(c.id).children(
								h.td.attrs(sx(styles.td)).children(h.a.attrs({ href: customerHref(c.id), ...sx(styles.name) }).children(c.name), h.span.attrs(sx(styles.domain)).children(c.domain)),
								h.td.attrs(sx(styles.td, styles.wide)).children(tierLabel[c.tier]),
								h.td.attrs(sx(styles.td, styles.num)).children(usd(c.revenue)),
								h.td.attrs(sx(styles.td, styles.wide)).children(personName(c.owner)),
								h.td.attrs(sx(styles.td, styles.num)).children(String(summary.requests.length)),
								h.td.attrs(sx(styles.td, styles.num)).children(String(summary.open)),
							)
						})),
					),
				}),
			)),
		)
	},
})

export const CustomersPage = CustomersPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListCustomers.layer, ListIssues.layer, GetWorkspace.layer).pipe(Layer.provide(IssuesLive))))
