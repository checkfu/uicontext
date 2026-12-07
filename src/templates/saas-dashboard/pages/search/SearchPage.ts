import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Avatar } from "../../../../Avatar.ts"
import { Input } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { tint } from "../../../../tints.stylex.ts"
import { color, corner, density, font, motion, space, weight } from "../../../../tokens.stylex.ts"
import { frame, FrameIcon, type FrameIconName } from "../../../../AppFrame.ts"
import { count, perMonth } from "../../components/format.ts"
import { type Customer, statusLabel } from "../../domain/Dashboard.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ReloadDashboard } from "../../queries/ReloadDashboard.ts"
import { customerHref, DashboardRoute, settingsHref } from "../../routes.ts"
import { DashboardLive } from "../../services/Dashboard.ts"
import { articles } from "../docs/DocsPage.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/search`: one field over every account (name, domain, contact) and every screen and help article.
// Each result is a link, so it opens in a tab like any other.

const SearchPageMessage = UiSchema.TaggedEnum({ UpdatedQuery: { query: Schema.String }, ClickedRetry: {} })

const SearchAgent = Agent.contract({
	component: "SearchPage",
	message: SearchPageMessage,
	id: () => "dashboard-search",
	label: () => "Search",
	snapshot: { schema: Schema.Struct({ query: Schema.String }), from: (model: { readonly query: string }) => ({ query: model.query }) },
	actions: { UpdatedQuery: { description: "Search accounts, screens and help articles" } },
})

interface PageHit {
	readonly id: string
	readonly label: string
	readonly hint: string
	readonly href: string
	readonly icon: FrameIconName
}

const pages: ReadonlyArray<PageHit> = [
	{ id: "overview", label: "Overview", hint: "Revenue, accounts and failed payments", href: DashboardRoute.print(DashboardRoute.Overview()), icon: "pulse" },
	{ id: "customers", label: "Customers", hint: "Every account in a grid", href: DashboardRoute.print(DashboardRoute.Customers()), icon: "building" },
	{ id: "billing", label: "Billing", hint: "Plans, cards and invoices", href: DashboardRoute.print(DashboardRoute.Billing()), icon: "chart" },
	{ id: "notifications", label: "Notifications", hint: "Mentions, payments and changes", href: DashboardRoute.print(DashboardRoute.Notifications()), icon: "bell" },
	{ id: "profile", label: "Profile settings", hint: "Your name, title and time zone", href: settingsHref("profile"), icon: "person" },
	{ id: "notify", label: "Notification settings", hint: "What reaches you, and where", href: settingsHref("notifications"), icon: "bell" },
	{ id: "team", label: "Team settings", hint: "Members, roles and invitations", href: settingsHref("team"), icon: "people" },
	...articles.map((a) => ({ id: `doc-${a.id}`, label: a.title, hint: "Help article", href: `${DashboardRoute.print(DashboardRoute.Docs())}#${a.id}`, icon: "doc" as const })),
]

const styles = stylex.create({
	body: { display: "grid", gap: space.xl, alignContent: "start", width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	field: { width: "100%", minBlockSize: `calc(${density.control} + 12px)`, fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" } },
	group: { display: "grid", gap: space.xs },
	heading: { margin: 0, color: color.muted, fontSize: font.xs, fontWeight: weight.medium, paddingInline: space.md },
	list: { display: "grid", gap: 2, margin: 0, padding: 0, listStyle: "none" },
	hit: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, minHeight: 44, paddingInline: space.md, borderRadius: corner.control, color: color.fg, textDecoration: "none",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut },
	icon: { display: "grid", placeItems: "center", flexShrink: 0, width: 24, height: 24, color: color.muted },
	text: { display: "grid", minWidth: 0 },
	label: { fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	hint: { color: color.muted, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	mark: { backgroundColor: tint.accentStrong, color: "inherit", borderRadius: `calc(${corner.tag} - 4px)` },
})

/** The text with each match of the query marked. */
const Highlight = <M>(h: Html.H<M>, text: string, query: string) => {
	const q = query.trim().toLowerCase()
	const at = q === "" ? -1 : text.toLowerCase().indexOf(q)
	return at === -1 ? text : [text.slice(0, at), h.mark.key("m").attrs(sx(styles.mark)).children(text.slice(at, at + q.length)), text.slice(at + q.length)]
}

export const SearchPageNoDeps = Html.component({
	name: "SearchPage",
	model: Schema.Struct({ query: Schema.String }),
	message: SearchPageMessage,
	reads: { locale: localeSource },
	queries: { customers: { query: ListCustomers, args: () => ({}) } },
}).make({
	init: () => ({ query: "" }),
	subscriptions: ($) => [SearchAgent($)],
	update: {
		UpdatedQuery: ($, { query }) => $.evolve({ query }),
		ClickedRetry: ($) => $.run(ReloadDashboard.make()),
	},
	view: (h, model) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const q = model.query.trim().toLowerCase()
		// pages still search when the accounts can't load; the accounts say why they're missing
		const unreachable = AsyncResult.isFailure(h.queries.customers)
		const all = AsyncResult.getOrElse(h.queries.customers, () => [] as ReadonlyArray<Customer>)
		const accounts = q === "" ? [] : all.filter((c) => [c.name, c.domain, c.contact.name, c.contact.email, c.owner].some((field) => field.toLowerCase().includes(q))).slice(0, 12)
		const screens = q === "" ? pages : pages.filter((p) => p.label.toLowerCase().includes(q) || p.hint.toLowerCase().includes(q))
		return h.div.attrs(sx(frame.page)).children(
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				Input(h, { style: styles.field }).attrs({ type: "search", autofocus: "", "aria-label": "Search accounts and pages", placeholder: "Search accounts, people and pages…", "aria-describedby": "search-count" })
					.value(model.query).on("input", ({ value }) => SearchPageMessage.UpdatedQuery({ query: value })),
				h.p.attrs({ id: "search-count", role: "status", ...sx(frame.hint) }).children(
					q === "" ? "Type a name, a domain or a contact’s email." : accounts.length + screens.length === 0 ? "" : `${count(accounts.length, "account", "accounts", locale)}, ${count(screens.length, "page", "pages", locale)}`,
				),
				unreachable && QueryView(h, h.queries.customers, {
					label: "Loading accounts",
					fill: true,
					copy: { Unreachable: "Couldn’t load accounts to search." },
					retry: SearchPageMessage.ClickedRetry(),
					ready: () => null,
				}),
				!unreachable && q !== "" && accounts.length === 0 && screens.length === 0
					? EmptyState(h, { title: `Nothing matches “${model.query.trim()}”`, hint: "Check the spelling, or search for a domain such as northwind-freight.example." })
					: null,
				accounts.length > 0 && h.section.attrs({ "aria-labelledby": "hits-accounts", ...sx(styles.group) }).children(
					h.h2.attrs({ id: "hits-accounts", ...sx(styles.heading) }).children("Accounts"),
					h.ul.attrs(sx(styles.list)).children(accounts.map((c) => h.li.key(c.id).children(
						h.a.attrs({ href: customerHref(c.id), ...sx(styles.hit) }).children(
							Avatar(h, { id: c.id, name: c.name, size: "sm", decorative: true }),
							h.span.attrs(sx(styles.text)).children(
								h.span.attrs(sx(styles.label)).children(Highlight(h, c.name, model.query)),
								h.span.attrs(sx(styles.hint)).children(`${c.plan} · ${c.status === "trial" ? statusLabel.trial : perMonth(c.mrr, locale)} · `, Highlight(h, c.contact.email, model.query)),
							),
						),
					))),
				),
				screens.length > 0 && h.section.attrs({ "aria-labelledby": "hits-pages", ...sx(styles.group) }).children(
					h.h2.attrs({ id: "hits-pages", ...sx(styles.heading) }).children(q === "" ? "Go to" : "Pages"),
					h.ul.attrs(sx(styles.list)).children(screens.map((p) => h.li.key(p.id).children(
						h.a.attrs({ href: p.href, ...sx(styles.hit) }).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(FrameIcon(h, p.icon, 16)),
							h.span.attrs(sx(styles.text)).children(h.span.attrs(sx(styles.label)).children(Highlight(h, p.label, model.query)), h.span.attrs(sx(styles.hint)).children(p.hint)),
						),
					))),
				),
			)),
		)
	},
})

export const SearchPage = SearchPageNoDeps.pipe(Component.provide(ListCustomers.layer.pipe(Layer.provide(DashboardLive))))
