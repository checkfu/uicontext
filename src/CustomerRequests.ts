import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { formatMoney, formatNumber } from "./domain/Format.ts"
import { type RequestProblem, requestLimit } from "./domain/CustomerRequests.ts"
import { FormField, Select, Textarea } from "./FormControls.ts"
import { countLabel, labels, localeOf } from "./Locale.ts"
import { customerRequestsLabels } from "./locale/en/customerRequests.ts"
import { liveRegion, sx } from "./Sx.ts"
import { color, corner, font, space, stroke, weight } from "./tokens.stylex.ts"

export {
	Customer, CustomerRequest, CustomerRequestBook, demandFor, demandOf, emptyRequestBook, rankByDemand, type RequestProblem, requestProblem, requestsBy, requestsOn,
} from "./domain/CustomerRequests.ts"

const { t } = labels(customerRequestsLabels)

// Customer Requests: who asked for a record and what they said, newest first, with how many
// customers want it and what they pay a year. With `onAdd`, a form logs another; with `onRemove`,
// each request can be taken back. The rules are in src/domain/CustomerRequests.ts; the app keeps
// the book, the open form and what each row shows.
//
//   CustomerRequests(h, { requests: rows, demand: demandFor(id, book), onAdd: Msg.ClickedAdd(), form, onRemove: (id) => Msg.Removed({ id }) })

export interface RequestRow {
	readonly id: string
	/** the customer's name */
	readonly customer: string
	/** their page, so the name opens it */
	readonly href?: string | undefined
	/** a short line after the name: the plan, who logged it, when */
	readonly meta?: string | undefined
	/** what they said, in their words */
	readonly body: string
}

export interface RequestForm<M> {
	/** who can be picked */
	readonly customers: ReadonlyArray<{ readonly id: string; readonly name: string; readonly plan?: string | undefined }>
	readonly customer: string | null
	readonly body: string
	/** the request is on its way */
	readonly busy?: boolean | undefined
	readonly onPick: (customer: string) => M
	readonly onEdit: (body: string) => M
	readonly onSubmit: M
	readonly onCancel: M
}

export interface CustomerRequestsOptions<M> {
	readonly requests: ReadonlyArray<RequestRow>
	/** how many customers want it and what they pay together, from `demandFor` */
	readonly demand?: { readonly customers: number; readonly revenue: number } | undefined
	/** "USD" by default */
	readonly currency?: string | undefined
	/** "Customer requests" by default */
	readonly heading?: string | undefined
	/** the heading's level, 2 by default */
	readonly headingLevel?: 2 | 3 | 4 | undefined
	/** shows Add request while no form is open */
	readonly onAdd?: M | undefined
	/** the open form, or null */
	readonly form?: RequestForm<M> | null | undefined
	readonly onRemove?: ((id: string) => M) | undefined
	/** why the last add failed: a `requestProblem` or the backend's words */
	readonly problem?: RequestProblem | string | null | undefined
}

const styles = stylex.create({
	section: { display: "grid", gap: space.sm, minWidth: 0 },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: 28 },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	demand: { margin: 0, color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	row: { display: "grid", gap: space.xs, minWidth: 0, paddingBlock: space.sm, paddingInline: space.md, borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	who: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	customer: {
		flexShrink: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
		color: color.fg, fontWeight: weight.medium, fontSize: font.sm, textUnderlineOffset: 3,
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
	},
	meta: { flexShrink: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.muted, fontSize: font.xs },
	end: { flexShrink: 0, marginInlineStart: "auto" },
	body: { margin: 0, fontSize: font.sm, color: color.fg, overflowWrap: "anywhere", whiteSpace: "pre-line" },
	empty: { margin: 0, color: color.muted, fontSize: font.sm },
	form: { display: "grid", gap: space.sm, padding: space.md, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	actions: { display: "flex", justifyContent: "flex-end", gap: space.sm },
	problem: { margin: 0, color: color.danger, fontSize: font.sm },
})

const problems: ReadonlySet<string> = new Set<RequestProblem>(["noCustomer", "noBody", "tooLong"])

/** A problem's words in the reader's language; the backend's own words pass through. */
const problemText = (h: object, problem: string) =>
	!problems.has(problem) ? problem
		: problem === "noCustomer" ? t(h, "customerRequests.problem.noCustomer")
		: problem === "noBody" ? t(h, "customerRequests.problem.noBody")
		: t(h, "customerRequests.problem.tooLong", { limit: formatNumber(requestLimit, localeOf(h, undefined)) })

export const CustomerRequests = <M>(h: Html.H<M>, options: CustomerRequestsOptions<M>) => {
	const headingId = h.id("customer-requests")
	const tag = options.headingLevel === 3 ? h.h3 : options.headingLevel === 4 ? h.h4 : h.h2
	const form = options.form ?? null
	const demand = options.demand
	const money = (n: number) => formatMoney(n, options.currency ?? "USD", { maximumFractionDigits: 0 }, localeOf(h, undefined))
	return h.section.attrs({ "aria-labelledby": headingId, ...sx(styles.section) }).children(
		h.div.attrs(sx(styles.head)).children(
			tag.attrs({ id: headingId, ...sx(styles.title) }).children(options.heading ?? t(h, "customerRequests.heading")),
			form === null && options.onAdd !== undefined && Button(h, { size: "sm", emphasis: "ghost" }).attr("type", "button").on("click", options.onAdd).children(t(h, "customerRequests.add")),
		),
		demand !== undefined && demand.customers > 0 && h.p.attrs(sx(styles.demand)).children(
			t(h, "customerRequests.demand", { customers: countLabel(h, demand.customers, "customer"), revenue: money(demand.revenue) }),
		),
		form !== null && h.form.attrs({ "aria-label": t(h, "customerRequests.form"), novalidate: "", ...sx(styles.form) })
			.on("submit", form.onSubmit, { preventDefault: true })
			.on("keydown", ({ key }) => (key === "Escape" ? form.onCancel : undefined))
			.children(
				FormField(h, { id: h.id("customer-requests-customer"), label: t(h, "customerRequests.customer") }, (attrs) => Select(h).attrs({ ...attrs, autofocus: "" }).value(form.customer ?? "")
					.on("change", ({ value }) => form.onPick(value))
					.children(
						h.option.attrs({ value: "" }).children(t(h, "customerRequests.pickCustomer")),
						...form.customers.map((c) => h.option.key(c.id).attrs({ value: c.id }).children(c.plan === undefined || c.plan === "" ? c.name : `${c.name} · ${c.plan}`)),
					)),
				FormField(h, { id: h.id("customer-requests-body"), label: t(h, "customerRequests.body") }, (attrs) => Textarea(h).attrs({ ...attrs, rows: "3", maxlength: String(requestLimit), placeholder: t(h, "customerRequests.bodyPlaceholder") })
					.value(form.body).on("input", ({ value }) => form.onEdit(value))),
				h.div.attrs(sx(styles.actions)).children(
					Button(h, { size: "sm" }).attr("type", "button").on("click", form.onCancel).children(t(h, "customerRequests.cancel")),
					Button(h, { size: "sm", tone: "primary" }).attrs({ type: "submit", "aria-busy": form.busy === true ? "true" : undefined })
						.children(form.busy === true ? t(h, "customerRequests.adding") : t(h, "customerRequests.add")),
				),
			),
		h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.problem) }).children(options.problem === undefined || options.problem === null ? null : problemText(h, options.problem)),
		options.requests.length === 0
			? form === null && h.p.attrs(sx(styles.empty)).children(t(h, "customerRequests.empty"))
			: h.ul.attrs({ "aria-labelledby": headingId, ...sx(styles.list) }).children(...options.requests.map((request) =>
				h.li.key(request.id).attrs(sx(styles.row)).children(
					h.div.attrs(sx(styles.who)).children(
						request.href === undefined
							? h.span.attrs({ dir: "auto", ...sx(styles.customer) }).children(request.customer)
							: h.a.attrs({ href: request.href, dir: "auto", ...sx(styles.customer) }).children(request.customer),
						request.meta !== undefined && h.span.attrs(sx(styles.meta)).children(request.meta),
						options.onRemove !== undefined && h.span.attrs(sx(styles.end)).children(
							Button(h, { size: "sm", emphasis: "ghost" }).attrs({ type: "button", "aria-label": t(h, "customerRequests.removeFrom", { name: request.customer }) })
								.on("click", options.onRemove(request.id)).children(t(h, "customerRequests.remove")),
						),
					),
					h.p.attrs({ dir: "auto", ...sx(styles.body) }).children(request.body),
				))),
	)
}
