import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { CommandMenu, type CommandItem } from "../../CommandMenu.ts"
import { EmptyState } from "../../States.ts"
import { sx } from "../../Sx.ts"
import { Toaster } from "../../Toast.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { AppFrame, frame, type FrameLink, PageBar } from "../../AppFrame.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { RestoreTickets, UnmergeTicket, undoOf, unmergeOf } from "./components/commands.ts"
import { inView, me, QueueView, queueViews, Status, statuses } from "./domain/Helpdesk.ts"
import { ArticlePage } from "./pages/articles/ArticlePage.ts"
import { ArticlesPage } from "./pages/articles/ArticlesPage.ts"
import { CustomerPage } from "./pages/customers/CustomerPage.ts"
import { CustomersPage } from "./pages/customers/CustomersPage.ts"
import { OrgPage } from "./pages/customers/OrgPage.ts"
import { OrgsPage } from "./pages/customers/OrgsPage.ts"
import { QueuePage } from "./pages/queue/QueuePage.ts"
import { ReportsPage } from "./pages/reports/ReportsPage.ts"
import { SettingsPage } from "./pages/settings/SettingsPage.ts"
import { TicketPage } from "./pages/ticket/TicketPage.ts"
import { ListArticles } from "./queries/ListArticles.ts"
import { ListCustomers } from "./queries/ListCustomers.ts"
import { ListTickets } from "./queries/ListTickets.ts"
import { HelpdeskRoute, SIDEBAR, ticketRoute, viewRoute } from "./routes.ts"
import { HelpdeskFixture, HelpdeskLive } from "./services/Helpdesk.ts"
import { only } from "../../Emit.ts"
import { localeSource } from "../../Locale.ts"

// The helpdesk's root: it holds the route and the clock, draws the app frame (the queue's views with
// live counts, then customers, the knowledge base, reports and settings) and picks the page. It owns
// the `Helpdesk` service's lifetime, so every page shares one desk; the toasts, so "Solved #4820 ·
// Undo" survives opening the next ticket; each ticket's unsent reply and note, so a draft is there
// when you come back; and Mod+K, which jumps to any view, ticket, customer or article.
// `HelpdeskApp` reads the route from the Router you provide (main.ts provides the browser's);
// `HelpdeskTemplate` brings its own in-memory Router, for mounting inside another app or a docs page.

const Screen = Schema.Literals(["queue", "customers", "orgs", "articles", "reports", "settings"])
const Draft = Schema.Struct({ ticket: Schema.String, kind: Schema.Literals(["reply", "note"]), text: Schema.String })

export const HelpdeskMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: HelpdeskRoute },
	Ticked: { now: Schema.String },
	FollowedLink: { href: Schema.String },
	/** a toast's Undo: each ticket goes back to the status and owner it had */
	UndidChange: { tickets: Schema.Array(Schema.Struct({ id: Schema.String, status: Status, assignee: Schema.NullOr(Schema.String) })) },
	/** a merge toast's Undo: the merged ticket comes back out */
	UndidMerge: { from: Schema.String },
	/** a ticket's composer changed: keep the draft for when it comes back */
	DraftedPost: Draft.fields,
	RequestedCommand: { id: Schema.String },
	/** an agent opens a ticket by its number */
	RequestedOpenTicket: { id: Schema.String },
	/** an agent opens a queue view */
	RequestedOpenView: { view: QueueView },
	/** an agent opens a screen by name */
	RequestedOpenScreen: { screen: Screen },
})
type HelpdeskMessage = typeof HelpdeskMessage.Type

const HelpdeskModel = Schema.Struct({ route: HelpdeskRoute, now: Schema.String, drafts: Schema.Array(Draft) })
type HelpdeskModel = typeof HelpdeskModel.Type

const FollowLinks = followLinks("Helpdesk/FollowLinks", HelpdeskRoute, (href) => HelpdeskMessage.FollowedLink({ href }))
const push = (route: HelpdeskRoute) => Router.push(HelpdeskRoute, route).pipe(Command.asNoop)

const screens = {
	queue: HelpdeskRoute.Queue(), customers: HelpdeskRoute.Customers(), orgs: HelpdeskRoute.Orgs(), articles: HelpdeskRoute.Articles(),
	reports: HelpdeskRoute.Reports(), settings: HelpdeskRoute.Settings(),
} as const

const HelpdeskAgent = Agent.contract({
	component: "Helpdesk",
	message: HelpdeskMessage,
	id: () => "helpdesk",
	label: () => "Helpdesk",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String }),
		from: (model: HelpdeskModel) => ({ page: model.route._tag, path: HelpdeskRoute.print(model.route) }),
	},
	actions: {
		RequestedOpenTicket: { description: "Open a ticket by its number, such as 4820" },
		RequestedOpenView: { description: "Open a queue view: unassigned, mine, open, breaching, pending or solved" },
		RequestedOpenScreen: { description: "Open a screen: queue, customers, orgs, articles, reports or settings" },
	},
})

/** The sidebar link that's current for a route. */
const currentOf = (route: HelpdeskRoute): string | undefined => {
	switch (route._tag) {
		case "Queue": return "view:unassigned"
		case "View": return `view:${route.params.view}`
		case "Ticket": return route.search.view === undefined ? undefined : `view:${route.search.view}`
		case "Customers": case "Customer": return "customers"
		case "Orgs": case "Org": return "orgs"
		case "Articles": case "Article": return "articles"
		case "Reports": return "reports"
		case "Settings": case "SettingsTab": return "settings"
		case "NotFound": return undefined
	}
}

const viewIcons = { unassigned: "inbox", mine: "person", open: "issues", breaching: "clock", pending: "pause", solved: "check" } as const

export const HelpdeskNoDeps = Html.component({
	name: "Helpdesk",
	props: Schema.Struct({
		route: Schema.optional(HelpdeskRoute),
		/** who is signed in, for the sidebar; the sample agent when left out */
		account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
		/** the sample to start from, for a preview: the stress case or an empty desk; read where the service is built */
		fixture: Schema.optional(Schema.Literals(["sample", "worst", "empty"])),
	}),
	model: HelpdeskModel,
	message: HelpdeskMessage,
	reads: { locale: localeSource },
	queries: {
		tickets: { query: ListTickets, args: () => ({}) },
		customers: { query: ListCustomers, args: () => ({}) },
		articles: { query: ListArticles, args: () => ({}) },
	},
}).make({
	init: ($) => ({ route: $.props.route ?? HelpdeskRoute.Queue(), now: sampleNow, drafts: [] }),
	subscriptions: ($) => [
		Router.subscription(HelpdeskRoute, $.model.route, (route) => HelpdeskMessage.ChangedRoute({ route })),
		clock((now) => HelpdeskMessage.Ticked({ now })),
		HelpdeskAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		Ticked: ($, { now }) => $.evolve({ now }),
		FollowedLink: ($, { href }) => Option.match(HelpdeskRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		UndidChange: ($, { tickets }) => $.run(RestoreTickets.make({ tickets }).pipe(Command.afterRefetch("3 seconds"))),
		UndidMerge: ($, { from }) => $.run(UnmergeTicket.make({ from }).pipe(Command.afterRefetch("3 seconds"))),
		DraftedPost: ($, draft) => $.evolve({
			drafts: (all) => [...all.filter((d) => !(d.ticket === draft.ticket && d.kind === draft.kind)), ...(draft.text.trim() === "" ? [] : [draft])].slice(-50),
		}),
		RequestedCommand: ($, { id }) => {
			const [kind, value] = id.split(":")
			if (value === undefined) return $.model
			switch (kind) {
				case "view": return Schema.is(QueueView)(value) ? $.run(push(viewRoute(value))) : $.model
				case "ticket": return $.run(push(ticketRoute(value)))
				case "customer": return $.run(push(HelpdeskRoute.Customer({ params: { id: value } })))
				case "article": return $.run(push(HelpdeskRoute.Article({ params: { id: value } })))
				case "screen": return Schema.is(Screen)(value) ? $.run(push(screens[value])) : $.model
				default: return $.model
			}
		},
		RequestedOpenTicket: ($, { id }) => $.run(push(ticketRoute(id.replace(/^#/u, "")))),
		RequestedOpenView: ($, { view }) => $.run(push(viewRoute(view))),
		RequestedOpenScreen: ($, { screen }) => $.run(push(screens[screen])),
	},
	view: (h, { route, now, drafts }) => {
		const tickets = AsyncResult.getOrElse(h.queries.tickets, () => [])
		const loaded = AsyncResult.isSuccess(h.queries.tickets)
		const home = HelpdeskRoute.print(HelpdeskRoute.Queue())
		const link = (id: string, label: string, target: HelpdeskRoute, icon: FrameLink["icon"], n?: number): FrameLink => ({ id, label, href: HelpdeskRoute.print(target), icon, count: n })
		const main = HelpdeskRoute.match(route, {
			// one instance for every view: the search and the order carry over
			Queue: () => QueuePage(h, { key: "queue", props: { view: "unassigned", now } }),
			View: (r) => Schema.is(QueueView)(r.params.view)
				? QueuePage(h, { key: "queue", props: { view: r.params.view, now } })
				: notFound(h, "This view doesn’t exist."),
			Ticket: (r) => TicketPage(h, {
				key: `ticket:${r.params.id}`,
				props: { id: r.params.id, view: r.search.view ?? null, now, drafts: drafts.filter((d) => d.ticket === r.params.id) },
				onEmit: { RequestedDraft: (draft) => HelpdeskMessage.DraftedPost(draft) },
			}),
			Customers: () => CustomersPage(h, { key: "customers", props: { now } }),
			Customer: (r) => CustomerPage(h, { key: HelpdeskRoute.printPath(r), props: { id: r.params.id, now } }),
			Orgs: () => OrgsPage(h, { key: "orgs", props: { now } }),
			Org: (r) => OrgPage(h, { key: HelpdeskRoute.printPath(r), props: { id: r.params.id, now } }),
			Articles: () => ArticlesPage(h, { key: "articles", props: { now } }),
			Article: (r) => ArticlePage(h, { key: HelpdeskRoute.printPath(r), props: { id: r.params.id, now } }),
			Reports: () => ReportsPage(h, { key: "reports", props: { now } }),
			Settings: () => SettingsPage(h, { key: "settings", props: { tab: "slas" } }),
			SettingsTab: (r) => SettingsPage(h, { key: "settings", props: { tab: r.params.tab } }),
			NotFound: () => notFound(h, "This link doesn’t match a ticket, customer or article."),
		})
		const statusOf = (status: string) => statuses.find((s) => s.value === status)
		const commands: ReadonlyArray<CommandItem> = [
			...queueViews.map((v) => ({ id: `view:${v.id}`, label: v.label, group: "Views", keywords: ["queue", "go to"] })),
			{ id: "screen:customers", label: "Customers", group: "Go to" },
			{ id: "screen:orgs", label: "Organizations", group: "Go to", keywords: ["companies", "accounts"] },
			{ id: "screen:articles", label: "Knowledge base", group: "Go to", keywords: ["articles", "help center", "docs"] },
			{ id: "screen:reports", label: "Reports", group: "Go to", keywords: ["sla", "csat", "metrics"] },
			{ id: "screen:settings", label: "Settings", group: "Go to", keywords: ["macros", "sla", "team", "channels"] },
			...[...tickets].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 200).map((t) => {
				const s = statusOf(t.status)!
				return { id: `ticket:${t.id}`, label: t.subject, group: "Tickets", hint: `#${t.id}`, keywords: [t.id, `#${t.id}`],
					glyph: { _tag: "Ring" as const, color: s.color, progress: s.progress, label: s.label, ...(t.status === "solved" ? { mark: "check" as const } : {}) } }
			}),
			...AsyncResult.getOrElse(h.queries.customers, () => []).map((c) => ({ id: `customer:${c.id}`, label: c.name, group: "Customers", hint: c.email, keywords: [c.email],
				glyph: { _tag: "Person" as const, id: c.id, name: c.name, agent: false } })),
			...AsyncResult.getOrElse(h.queries.articles, () => []).map((a) => ({ id: `article:${a.id}`, label: a.title || "Untitled article", group: "Articles", hint: a.section })),
		]
		return h.div.attrs(sx(frame.root)).onMount(FollowLinks()).children(Toaster(h, {
			style: frame.root,
			// a batch's toast offers Undo: its id carries each ticket and what it was
			action: (toast) => {
				const undo = undoOf(toast.id)
				if (undo !== undefined) return { label: "Undo", message: HelpdeskMessage.UndidChange({ tickets: undo }) }
				const merged = unmergeOf(toast.id)
				return merged === undefined ? undefined : { label: "Undo", message: HelpdeskMessage.UndidMerge({ from: merged }) }
			},
			children: [
				AppFrame(h, {
					sidebarId: SIDEBAR,
					app: { name: "Fernhill Support", mark: "F", href: home },
					agentId: "helpdesk-shell",
					account: h.props.account ?? { name: me.name, meta: "Support lead" },
					current: currentOf(route),
					sections: [
						{ label: "Queue", items: queueViews.map((v) => link(`view:${v.id}`, v.label, viewRoute(v.id), viewIcons[v.id], loaded ? tickets.filter((t) => inView(v.id, t, me.id, now)).length : undefined)) },
						{ label: "Customers", items: [
							link("customers", "People", HelpdeskRoute.Customers(), "people"),
							link("orgs", "Organizations", HelpdeskRoute.Orgs(), "building"),
						] },
						{ label: "Workspace", items: [
							link("articles", "Knowledge base", HelpdeskRoute.Articles(), "doc"),
							link("reports", "Reports", HelpdeskRoute.Reports(), "chart"),
							link("settings", "Settings", HelpdeskRoute.Settings(), "settings"),
						] },
					],
					main,
				}),
				CommandMenu(h, {
					key: "commands",
					props: { label: "Jump to", agentId: "helpdesk-commands", placeholder: "Jump to a ticket, view, customer or article…", commands },
					onEmit: only({ RequestedCommand: ({ id }) => HelpdeskMessage.RequestedCommand({ id }) }),
				}),
			],
		}))
	},
})

const notFound = <M>(h: Html.H<M>, hint: string) => h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Not found" }] }), EmptyState(h, {
	headingLevel: 2, title: "Page not found", hint,
	actions: [h.a.attrs({ href: HelpdeskRoute.print(HelpdeskRoute.Queue()) }).children("Go to the queue")],
}))

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const HelpdeskApp = HelpdeskNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListTickets.layer, ListCustomers.layer, ListArticles.layer, RestoreTickets.layer, UnmergeTicket.layer).pipe(Layer.provideMerge(HelpdeskLive)),
))

/** The whole app on its own in-memory Router, starting at `route` (the queue by default), from the `fixture` sample. */
export const HelpdeskTemplate = HelpdeskApp.pipe(Component.provide((props: { readonly route?: HelpdeskRoute | undefined; readonly fixture?: "sample" | "worst" | "empty" | undefined }) =>
	props.fixture === undefined
		? inMemory({ routes: HelpdeskRoute, url: HelpdeskRoute.print(props.route ?? HelpdeskRoute.Queue()) })
		: Layer.mergeAll(inMemory({ routes: HelpdeskRoute, url: HelpdeskRoute.print(props.route ?? HelpdeskRoute.Queue()) }), Layer.succeed(HelpdeskFixture, props.fixture))))

